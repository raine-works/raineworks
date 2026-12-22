/**
 * `GET /api/announcement`: the notice on every page of the site now, or `null` (`lib/announcements`). Shared caches may
 * keep it as long as the server keeps the announcements, but never past when it comes off.
 *
 * @module routers/announcement
 */

import { ANNOUNCEMENT_TTL_MS, readAnnouncement } from '@raineworks/server/lib/announcements';
import { internalError, jsonResponse } from '@raineworks/server/lib/openapi';
import type { AppEnv } from '@raineworks/server/types';
import { announcementSchema } from '@raineworks/tools/announcement';
import { Hono } from 'hono';
import { describeRoute } from 'hono-openapi';
import { z } from 'zod';

/** What `GET /api/announcement` answers. */
export const announcementResponseSchema = z
	.object({
		announcement: announcementSchema
			.extend({
				id: z.string().meta({
					description: 'Changes with what it says and each time it shows: dismissing remembers it.',
				}),
				endsAt: z.iso.datetime().nullable().meta({ description: 'When it comes off by itself, if it does.' }),
			})
			.nullable(),
	})
	.meta({ description: 'The announcement on now, or `null` when there’s none.' });

/** Mounted at `/api/announcement`. */
export const announcementRouter = new Hono<AppEnv>().get(
	'/',
	describeRoute({
		operationId: 'getAnnouncement',
		summary: 'The announcement',
		description: `The notice on every page of the site now, or \`null\`. Kept for at most ${ANNOUNCEMENT_TTL_MS / 1000} seconds.`,
		responses: { 200: jsonResponse('The announcement.', announcementResponseSchema), 500: internalError },
	}),
	async (c) => {
		const announcement = await readAnnouncement();
		const left = announcement?.endsAt ? Date.parse(announcement.endsAt) - Date.now() : ANNOUNCEMENT_TTL_MS;
		const maxAge = Math.max(0, Math.floor(Math.min(left, ANNOUNCEMENT_TTL_MS) / 1000));
		c.header('Cache-Control', `public, max-age=${maxAge}`);
		return c.json({ announcement }, 200);
	},
);
