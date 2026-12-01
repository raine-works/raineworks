/**
 * `/api/admin`: the back office (`web-admin`). Every route is behind `requireAdmin` (a signed-in admin; the site's own
 * origin for a change), answers `no-store`, and every change writes its activity entry in the same transaction
 * (`lib/activity`). Responses are shaped field by field, never a row as it came: a column added later isn't sent until
 * a serializer here names it.
 *
 * - `GET /overview`: the dashboard's numbers, the announcement and the latest activity.
 * - `GET /messages`, `GET|PATCH|DELETE /messages/:id`: the contact form's messages; read, archived, deleted.
 * - `GET /activity`: what admin did, newest first.
 * - `GET /status`: what's running: its version, the database, what's set up.
 * - `POST /caches/:cache/clear`: forget what's cached from GitHub or X, so the next request asks again.
 * - `GET|PUT|DELETE /announcement`: the notice on every page of the site.
 *
 * @module routers/admin
 */

import type { ActivityEntry, ContactMessage, MessageStatus } from '@raineworks/database';
import { MESSAGE_STATUSES } from '@raineworks/database';
import { recordActivity } from '@raineworks/server/lib/activity';
import { database } from '@raineworks/server/lib/db';
import { resetDocs } from '@raineworks/server/lib/docs';
import { env } from '@raineworks/server/lib/env';
import { resetProjects } from '@raineworks/server/lib/github';
import { errorResponse, internalError, invalidRequest, jsonResponse } from '@raineworks/server/lib/openapi';
import { samlSettings } from '@raineworks/server/lib/saml';
import { zoneBuild } from '@raineworks/server/lib/spa';
import { validate } from '@raineworks/server/lib/validate';
import { articlesEnabled, resetArticles } from '@raineworks/server/lib/x';
import { forbidden, requireAdmin, unauthorized } from '@raineworks/server/middleware/admin';
import {
	ANNOUNCEMENT_KEY,
	announcementResponseSchema,
	forgetAnnouncement,
	readAnnouncement,
} from '@raineworks/server/routers/announcement';
import type { AdminEnv } from '@raineworks/server/types';
import { announcementSchema } from '@raineworks/tools/announcement';
import { ZONE_IDS } from '@raineworks/tools/zones';
import { Hono } from 'hono';
import { describeRoute } from 'hono-openapi';
import { z } from 'zod';

/** When the process started, for the status page's uptime. */
const STARTED_AT = new Date();

/** The caches admin can clear, what each holds, and how. */
export const CACHES = {
	projects: { description: 'The projects and their stars, from GitHub', reset: resetProjects },
	docs: { description: 'The projects’ documentation pages, from GitHub', reset: resetDocs },
	articles: { description: 'The articles, from X', reset: resetArticles },
} as const;

/** A key of {@link CACHES}. */
export type CacheName = keyof typeof CACHES;

const CACHE_NAMES = Object.keys(CACHES) as [CacheName, ...CacheName[]];

/** What moving a message to each state is called in the activity log. */
const MESSAGE_ACTIONS: Record<MessageStatus, string> = {
	new: 'message.unread',
	read: 'message.read',
	archived: 'message.archive',
};

const notFound = errorResponse('There’s no such message.', 'not_found');

const messageSchema = z
	.object({
		id: z.uuid(),
		createdAt: z.iso.datetime(),
		name: z.string(),
		email: z.string(),
		message: z.string(),
		status: z.enum(MESSAGE_STATUSES),
		ipAddress: z.string().nullable(),
		userAgent: z.string().nullable(),
	})
	.meta({ description: 'A message from the contact form.' });

const activitySchema = z
	.object({
		id: z.uuid(),
		createdAt: z.iso.datetime(),
		actor: z.string().meta({ description: 'Who: an admin’s address.' }),
		action: z.string().meta({ description: 'What, dotted.', examples: ['message.archive'] }),
		targetType: z.string().nullable(),
		targetId: z.string().nullable(),
		metadata: z.record(z.string(), z.unknown()),
		requestId: z.string().nullable(),
		ipAddress: z.string().nullable(),
	})
	.meta({ description: 'Something admin did.' });

const countsSchema = z.object({ new: z.number().int(), read: z.number().int(), archived: z.number().int() });

/** A message as admin's pages show it. */
export const toMessage = (message: ContactMessage) => ({
	id: message.id,
	createdAt: message.createdAt.toISOString(),
	name: message.name,
	email: message.email,
	message: message.message,
	status: message.status,
	ipAddress: message.ipAddress,
	userAgent: message.userAgent,
});

/** An activity entry as admin's pages show it (not the browser it came from: the log keeps it, the page needn't). */
export const toActivity = (entry: ActivityEntry) => ({
	id: entry.id,
	createdAt: entry.createdAt.toISOString(),
	actor: entry.actor,
	action: entry.action,
	targetType: entry.targetType,
	targetId: entry.targetId,
	metadata: entry.metadata,
	requestId: entry.requestId,
	ipAddress: entry.ipAddress,
});

const pageQuery = {
	before: z
		.uuid()
		.optional()
		.meta({ description: 'The id of the last one on the page before: the next page starts after it.' }),
	limit: z.coerce
		.number()
		.int()
		.min(1)
		.max(100)
		.optional()
		.meta({ description: 'How many (default 50, at most 100).' }),
};

const idParam = validate('param', z.object({ id: z.uuid().meta({ description: 'The message’s id.' }) }));

/** Mounted at `/api/admin`. */
export const adminRouter = new Hono<AdminEnv>()
	.use('*', requireAdmin)
	.get(
		'/overview',
		describeRoute({
			operationId: 'getAdminOverview',
			summary: 'The dashboard',
			description:
				'How many messages there are in each state and came in this week, the announcement, and the latest activity.',
			responses: {
				200: jsonResponse(
					'The dashboard.',
					z.object({
						messages: countsSchema.extend({ thisWeek: z.number().int() }),
						announcement: announcementResponseSchema.shape.announcement,
						activity: z.array(activitySchema),
					}),
				),
				401: unauthorized,
				500: internalError,
			},
		}),
		async (c) => {
			const db = database();
			const [counts, thisWeek, announcement, activity] = await Promise.all([
				db.messages.counts(),
				db.messages.countSince(new Date(Date.now() - 7 * 24 * 3_600_000)),
				readAnnouncement(),
				db.activity.list({ limit: 5 }),
			]);
			return c.json({ messages: { ...counts, thisWeek }, announcement, activity: activity.map(toActivity) }, 200);
		},
	)
	.get(
		'/messages',
		describeRoute({
			operationId: 'listMessages',
			summary: 'The contact form’s messages',
			description:
				'Newest first, a page at a time: in one state, or every state. `next` is the `before` of the next page.',
			responses: {
				200: jsonResponse(
					'A page of messages.',
					z.object({ messages: z.array(messageSchema), counts: countsSchema, next: z.uuid().nullable() }),
				),
				400: invalidRequest,
				401: unauthorized,
				500: internalError,
			},
		}),
		validate(
			'query',
			z.object({
				status: z
					.enum(MESSAGE_STATUSES)
					.optional()
					.meta({ description: 'Only those in this state; unset, every state.' }),
				...pageQuery,
			}),
		),
		async (c) => {
			const { status, before, limit = 50 } = c.req.valid('query');
			const db = database();
			const [messages, counts] = await Promise.all([db.messages.list({ status, before, limit }), db.messages.counts()]);
			const next = messages.length === limit ? (messages.at(-1)?.id ?? null) : null;
			return c.json({ messages: messages.map(toMessage), counts, next }, 200);
		},
	)
	.get(
		'/messages/:id',
		describeRoute({
			operationId: 'getMessage',
			summary: 'A message',
			description: 'One message. Reading it doesn’t mark it read: `PATCH` does.',
			responses: {
				200: jsonResponse('The message.', z.object({ message: messageSchema })),
				400: invalidRequest,
				401: unauthorized,
				404: notFound,
				500: internalError,
			},
		}),
		idParam,
		async (c) => {
			const message = await database().messages.find(c.req.valid('param').id);
			if (!message) return c.json({ error: { code: 'not_found', message: 'There’s no such message.' } } as const, 404);
			return c.json({ message: toMessage(message) }, 200);
		},
	)
	.patch(
		'/messages/:id',
		describeRoute({
			operationId: 'updateMessage',
			summary: 'Mark a message read, new or archived',
			description: 'Moves a message to `status`, recorded in the activity log (unless it was in that state already).',
			responses: {
				200: jsonResponse('The message, moved.', z.object({ message: messageSchema })),
				400: invalidRequest,
				401: unauthorized,
				403: forbidden,
				404: notFound,
				500: internalError,
			},
		}),
		idParam,
		validate('json', z.object({ status: z.enum(MESSAGE_STATUSES).meta({ description: 'Its new state.' }) })),
		async (c) => {
			const { id } = c.req.valid('param');
			const { status } = c.req.valid('json');
			const moved = await database().transaction(async (tx) => {
				const result = await tx.messages.setStatus(id, status);
				if (result && result.previous !== status) {
					await recordActivity(tx, c, {
						action: MESSAGE_ACTIONS[status],
						targetType: 'message',
						targetId: id,
						metadata: { from: result.previous, to: status },
					});
				}
				return result;
			});
			if (!moved) return c.json({ error: { code: 'not_found', message: 'There’s no such message.' } } as const, 404);
			return c.json({ message: toMessage(moved.message) }, 200);
		},
	)
	.delete(
		'/messages/:id',
		describeRoute({
			operationId: 'deleteMessage',
			summary: 'Delete a message',
			description: 'Deletes a message for good, recorded in the activity log (who it was from; never what it said).',
			responses: {
				200: jsonResponse('Deleted.', z.object({ deleted: z.literal(true) })),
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
				const message = await tx.messages.remove(id);
				if (message) {
					await recordActivity(tx, c, {
						action: 'message.delete',
						targetType: 'message',
						targetId: id,
						metadata: { from: message.email, sentAt: message.createdAt.toISOString() },
					});
				}
				return message;
			});
			if (!removed) return c.json({ error: { code: 'not_found', message: 'There’s no such message.' } } as const, 404);
			return c.json({ deleted: true } as const, 200);
		},
	)
	.get(
		'/activity',
		describeRoute({
			operationId: 'listActivity',
			summary: 'What admin did',
			description: 'The activity log, newest first, a page at a time. `next` is the `before` of the next page.',
			responses: {
				200: jsonResponse(
					'A page of the log.',
					z.object({ activity: z.array(activitySchema), next: z.uuid().nullable() }),
				),
				400: invalidRequest,
				401: unauthorized,
				500: internalError,
			},
		}),
		validate('query', z.object(pageQuery)),
		async (c) => {
			const { before, limit = 50 } = c.req.valid('query');
			const activity = await database().activity.list({ before, limit });
			const next = activity.length === limit ? (activity.at(-1)?.id ?? null) : null;
			return c.json({ activity: activity.map(toActivity), next }, 200);
		},
	)
	.get(
		'/status',
		describeRoute({
			operationId: 'getStatus',
			summary: 'What’s running',
			description: 'Each zone’s build, how long the server has been up, the database, and what’s set up.',
			responses: {
				200: jsonResponse(
					'The status.',
					z.object({
						zones: z.array(
							z.object({
								zone: z.string(),
								version: z.string().nullable(),
								commit: z.string().nullable(),
								build: z.string().nullable(),
							}),
						),
						server: z.object({ startedAt: z.iso.datetime(), environment: z.string() }),
						database: z.object({ ok: z.boolean(), latencyMs: z.number().nullable() }),
						integrations: z.object({ saml: z.boolean(), articles: z.boolean(), devSignIn: z.boolean() }),
						caches: z.array(z.object({ name: z.enum(CACHE_NAMES), description: z.string() })),
					}),
				),
				401: unauthorized,
				500: internalError,
			},
		}),
		async (c) => {
			const started = performance.now();
			const ping = await database()
				.ping()
				.then(
					() => true,
					() => false,
				);
			const zones = await Promise.all(ZONE_IDS.map(async (zone) => ({ zone, ...(await zoneBuild(zone)) })));
			return c.json(
				{
					zones,
					server: { startedAt: STARTED_AT.toISOString(), environment: env.NODE_ENV },
					database: { ok: ping, latencyMs: ping ? Math.round(performance.now() - started) : null },
					integrations: {
						saml: samlSettings() !== null,
						articles: articlesEnabled(),
						devSignIn: samlSettings() === null && env.ADMIN_DEV_EMAIL !== undefined,
					},
					caches: CACHE_NAMES.map((name) => ({ name, description: CACHES[name].description })),
				},
				200,
			);
		},
	)
	.post(
		'/caches/:cache/clear',
		describeRoute({
			operationId: 'clearCache',
			summary: 'Clear a cache',
			description:
				'Forgets what’s cached from GitHub or X, so the next request asks again: a change there shows at once, not when the cache would have expired. On this server only.',
			responses: {
				200: jsonResponse('Cleared.', z.object({ cleared: z.enum(CACHE_NAMES) })),
				400: invalidRequest,
				401: unauthorized,
				403: forbidden,
				500: internalError,
			},
		}),
		validate('param', z.object({ cache: z.enum(CACHE_NAMES).meta({ description: 'Which cache.' }) })),
		async (c) => {
			const { cache } = c.req.valid('param');
			await database().transaction((tx) =>
				recordActivity(tx, c, { action: 'cache.clear', targetType: 'cache', targetId: cache }),
			);
			CACHES[cache].reset();
			return c.json({ cleared: cache }, 200);
		},
	)
	.get(
		'/announcement',
		describeRoute({
			operationId: 'getAdminAnnouncement',
			summary: 'The announcement',
			description: 'The notice on every page of the site, with who set it when; `null` when there’s none.',
			responses: {
				200: jsonResponse(
					'The announcement.',
					z.object({
						announcement: announcementSchema.extend({ updatedAt: z.iso.datetime(), updatedBy: z.string() }).nullable(),
					}),
				),
				401: unauthorized,
				500: internalError,
			},
		}),
		async (c) => {
			const setting = await database().settings.get(ANNOUNCEMENT_KEY);
			const parsed = setting ? announcementSchema.safeParse(setting.value) : null;
			const announcement =
				setting && parsed?.success
					? { ...parsed.data, updatedAt: setting.updatedAt.toISOString(), updatedBy: setting.updatedBy }
					: null;
			return c.json({ announcement }, 200);
		},
	)
	.put(
		'/announcement',
		describeRoute({
			operationId: 'setAnnouncement',
			summary: 'Set the announcement',
			description: 'Shows a notice on every page of the site (within a minute), replacing any there was.',
			responses: {
				200: jsonResponse('Set.', z.object({ announcement: announcementSchema })),
				400: invalidRequest,
				401: unauthorized,
				403: forbidden,
				500: internalError,
			},
		}),
		validate('json', announcementSchema),
		async (c) => {
			const announcement = c.req.valid('json');
			await database().transaction(async (tx) => {
				await tx.settings.set(ANNOUNCEMENT_KEY, announcement, c.var.admin.email);
				await recordActivity(tx, c, {
					action: 'announcement.set',
					targetType: 'setting',
					targetId: ANNOUNCEMENT_KEY,
					metadata: { text: announcement.text, tone: announcement.tone, href: announcement.href },
				});
			});
			forgetAnnouncement();
			return c.json({ announcement }, 200);
		},
	)
	.delete(
		'/announcement',
		describeRoute({
			operationId: 'clearAnnouncement',
			summary: 'Clear the announcement',
			description: 'Takes the notice off every page of the site (within a minute).',
			responses: {
				200: jsonResponse('Cleared, or there was none.', z.object({ cleared: z.boolean() })),
				401: unauthorized,
				403: forbidden,
				500: internalError,
			},
		}),
		async (c) => {
			const cleared = await database().transaction(async (tx) => {
				const removed = await tx.settings.remove(ANNOUNCEMENT_KEY);
				if (removed) {
					await recordActivity(tx, c, {
						action: 'announcement.clear',
						targetType: 'setting',
						targetId: ANNOUNCEMENT_KEY,
					});
				}
				return removed;
			});
			forgetAnnouncement();
			return c.json({ cleared }, 200);
		},
	);
