/**
 * `/api/admin/announcements`: the site's announcements and when each shows. Part of the back office's router
 * (`routers/admin`), which puts it behind `requireAdmin`; never mounted anywhere else. Every change writes its activity
 * entry in the same transaction.
 *
 * - `GET /`: every announcement: showing, to come and over.
 * - `POST /`, `PUT|DELETE /:id`: writes one, replaces one, deletes one.
 *
 * @module routers/admin-announcements
 */

import type { StoredAnnouncement } from '@raineworks/database';
import { recordActivity } from '@raineworks/server/lib/activity';
import { currentAnnouncement, forgetAnnouncements } from '@raineworks/server/lib/announcements';
import { database } from '@raineworks/server/lib/db';
import { errorResponse, internalError, invalidRequest, jsonResponse } from '@raineworks/server/lib/openapi';
import { validate } from '@raineworks/server/lib/validate';
import { forbidden, unauthorized } from '@raineworks/server/middleware/admin';
import type { AdminEnv } from '@raineworks/server/types';
import { type ScheduledAnnouncement, scheduledAnnouncementSchema } from '@raineworks/tools/announcement';
import { type Showing, showingAt, upcomingShowings } from '@raineworks/tools/announcement-schedule';
import { Hono } from 'hono';
import { describeRoute } from 'hono-openapi';
import { z } from 'zod';

/** Where an announcement is: on the site, on but behind one that came on later, still to show, or over for good. */
export const ANNOUNCEMENT_STATES = ['showing', 'behind', 'scheduled', 'over'] as const;

const showingSchema = z.object({ startsAt: z.iso.datetime().nullable(), endsAt: z.iso.datetime().nullable() });

const announcementSchema = scheduledAnnouncementSchema
	.safeExtend({
		id: z.uuid(),
		updatedAt: z.iso.datetime(),
		updatedBy: z.string().meta({ description: 'Who wrote or last changed it: an admin’s address.' }),
		state: z.enum(ANNOUNCEMENT_STATES).meta({
			description:
				'`showing` on the site; `behind` one that came on later, until that’s done; `scheduled` to show; or `over`.',
		}),
		current: showingSchema.nullable().meta({ description: 'The showing it’s in now, if it’s in one.' }),
		next: showingSchema.nullable().meta({ description: 'Its next showing, if it has one.' }),
	})
	.meta({ description: 'An announcement, when it shows, and where it is now.' });

const oneSchema = z.object({ announcement: announcementSchema });

const notFound = errorResponse('There’s no such announcement.', 'not_found');

const idParam = validate('param', z.object({ id: z.uuid().meta({ description: 'The announcement’s id.' }) }));

const toShowing = (showing: Showing | null | undefined) =>
	showing ? { startsAt: showing.startsAt?.toISOString() ?? null, endsAt: showing.endsAt?.toISOString() ?? null } : null;

/** An announcement as admin's pages show it at `now`; `onSite` is the id of the one the site shows. */
function toAnnouncement(announcement: StoredAnnouncement, now: Date, onSite: string | null) {
	const current = showingAt(announcement, now);
	const [next] = upcomingShowings(announcement, now, 1);
	let state: (typeof ANNOUNCEMENT_STATES)[number] = next ? 'scheduled' : 'over';
	if (current) state = announcement.id === onSite ? 'showing' : 'behind';
	return {
		id: announcement.id,
		text: announcement.text,
		tone: announcement.tone,
		href: announcement.href,
		linkText: announcement.linkText,
		startsAt: announcement.startsAt,
		endsAt: announcement.endsAt,
		repeat: announcement.repeat,
		repeatDays: announcement.repeatDays,
		repeatUntil: announcement.repeatUntil,
		timeZone: announcement.timeZone,
		updatedAt: announcement.updatedAt.toISOString(),
		updatedBy: announcement.updatedBy,
		state,
		current: toShowing(current),
		next: toShowing(next),
	};
}

/** Every announcement as admin's pages show them, newest first: read fresh, never from the site's half a minute. */
export async function listAnnouncements() {
	const announcements = await database().announcements.list();
	const now = new Date();
	const onSite = currentAnnouncement(announcements, now)?.announcement.id ?? null;
	return announcements.map((announcement) => toAnnouncement(announcement, now, onSite));
}

/** The one with `id`, as {@link listAnnouncements} has it: after a change, where that put it. */
async function findAnnouncement(id: string) {
	return (await listAnnouncements()).find((announcement) => announcement.id === id) ?? null;
}

/** What the activity log keeps of an announcement (public, so its text is too). */
const toMetadata = ({ text, tone, href, startsAt, endsAt, repeat, timeZone }: ScheduledAnnouncement) => ({
	text,
	tone,
	href,
	startsAt,
	endsAt,
	repeat,
	timeZone,
});

const GONE = { error: { code: 'not_found', message: 'There’s no such announcement: it may have been deleted.' } };

/** Mounted at `/announcements` in `routers/admin`. */
export const adminAnnouncementsRouter = new Hono<AdminEnv>()
	.get(
		'/',
		describeRoute({
			operationId: 'listAnnouncements',
			summary: 'The announcements',
			description: 'Every announcement, newest first, with when each shows, where it is now, and who changed it last.',
			responses: {
				200: jsonResponse('The announcements.', z.object({ announcements: z.array(announcementSchema) })),
				401: unauthorized,
				500: internalError,
			},
		}),
		async (c) => c.json({ announcements: await listAnnouncements() }, 200),
	)
	.post(
		'/',
		describeRoute({
			operationId: 'createAnnouncement',
			summary: 'Write an announcement',
			description:
				'Adds a notice for every page of the site: at once or from a set time, until a set time or until it’s deleted, once or repeating. One shows at a time: the one that came on last.',
			responses: {
				201: jsonResponse('Added.', oneSchema),
				400: invalidRequest,
				401: unauthorized,
				403: forbidden,
				500: internalError,
			},
		}),
		validate('json', scheduledAnnouncementSchema),
		async (c) => {
			const input = c.req.valid('json');
			const { id } = await database().transaction(async (tx) => {
				const created = await tx.announcements.create(input, c.var.admin.email);
				await recordActivity(tx, c, {
					action: 'announcement.create',
					targetType: 'announcement',
					targetId: created.id,
					metadata: toMetadata(input),
				});
				return created;
			});
			forgetAnnouncements();
			const announcement = await findAnnouncement(id);
			if (!announcement) throw new Error('The announcement was deleted as it was added.');
			return c.json({ announcement }, 201);
		},
	)
	.put(
		'/:id',
		describeRoute({
			operationId: 'updateAnnouncement',
			summary: 'Change an announcement',
			description: 'Replaces what an announcement says and when it shows.',
			responses: {
				200: jsonResponse('Changed.', oneSchema),
				400: invalidRequest,
				401: unauthorized,
				403: forbidden,
				404: notFound,
				500: internalError,
			},
		}),
		idParam,
		validate('json', scheduledAnnouncementSchema),
		async (c) => {
			const { id } = c.req.valid('param');
			const input = c.req.valid('json');
			await database().transaction(async (tx) => {
				const updated = await tx.announcements.update(id, input, c.var.admin.email);
				if (!updated) return;
				await recordActivity(tx, c, {
					action: 'announcement.update',
					targetType: 'announcement',
					targetId: id,
					metadata: toMetadata(input),
				});
			});
			forgetAnnouncements();
			const announcement = await findAnnouncement(id);
			return announcement ? c.json({ announcement }, 200) : c.json(GONE, 404);
		},
	)
	.delete(
		'/:id',
		describeRoute({
			operationId: 'deleteAnnouncement',
			summary: 'Delete an announcement',
			description: 'Takes an announcement off the site, if it’s on, and forgets it and its schedule.',
			responses: {
				200: jsonResponse('Deleted.', z.object({ deleted: z.uuid() })),
				400: invalidRequest,
				401: unauthorized,
				403: forbidden,
				404: notFound,
				500: internalError,
			},
		}),
		idParam,
		async (c) => {
			const { id } = c.req.valid('param');
			const removed = await database().transaction(async (tx) => {
				const announcement = await tx.announcements.remove(id);
				if (announcement) {
					await recordActivity(tx, c, {
						action: 'announcement.delete',
						targetType: 'announcement',
						targetId: id,
						metadata: toMetadata(announcement),
					});
				}
				return announcement;
			});
			forgetAnnouncements();
			return removed ? c.json({ deleted: id }, 200) : c.json(GONE, 404);
		},
	);
