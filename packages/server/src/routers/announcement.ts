/**
 * `GET /api/announcement`: the notice admin set for every page of the site, or `null`. Every page asks, so it's kept
 * in memory for {@link ANNOUNCEMENT_TTL_MS} (and shared caches may keep it as long): a change shows within a minute,
 * at once on the server it was made on. A setting that no longer holds (the rules changed) is no announcement.
 *
 * @module routers/announcement
 */

import { database } from '@raineworks/server/lib/db';
import { internalError, jsonResponse } from '@raineworks/server/lib/openapi';
import type { AppEnv } from '@raineworks/server/types';
import { type Announcement, announcementSchema } from '@raineworks/tools/announcement';
import '@raineworks/tools/prototypes';
import { Hono } from 'hono';
import { describeRoute } from 'hono-openapi';
import { z } from 'zod';

/** The setting it's stored under (`site_settings`). */
export const ANNOUNCEMENT_KEY = 'announcement';

/** How long it's kept before the database is asked again. */
export const ANNOUNCEMENT_TTL_MS = 30_000;

/** The announcement as the site shows it, with an `id` that changes whenever it does (what dismissing remembers). */
export type PublicAnnouncement = Announcement & { id: string };

/** What `GET /api/announcement` answers. */
export const announcementResponseSchema = z
	.object({
		announcement: announcementSchema
			.extend({
				id: z.string().meta({ description: 'Changes whenever the announcement does: dismissing remembers it.' }),
			})
			.nullable(),
	})
	.meta({ description: 'The announcement, or `null` when there’s none.' });

let kept: { value: Promise<PublicAnnouncement | null>; until: number } | null = null;

/** Forgets the announcement kept in memory: after a change, so this server shows it at once. */
export function forgetAnnouncement(): void {
	kept = null;
}

/** The announcement, from memory when it was read in the last {@link ANNOUNCEMENT_TTL_MS}. */
export function readAnnouncement(): Promise<PublicAnnouncement | null> {
	if (kept && Date.now() < kept.until) return kept.value;
	const value = database()
		.settings.get(ANNOUNCEMENT_KEY)
		.then((setting) => {
			const parsed = setting ? announcementSchema.safeParse(setting.value) : null;
			if (!setting || !parsed?.success) return null;
			const id = new Bun.CryptoHasher('sha256')
				.update(`${setting.updatedAt.toISOString()}\n${JSON.stringify(parsed.data)}`)
				.digest('base64url')
				.slice(0, 16);
			return { ...parsed.data, id };
		});
	kept = { value, until: Date.now() + ANNOUNCEMENT_TTL_MS };
	// A failure isn't kept: the next request asks again.
	void value.tryCatch().then(({ error }) => {
		if (error) forgetAnnouncement();
	});
	return value;
}

/** Mounted at `/api/announcement`. */
export const announcementRouter = new Hono<AppEnv>().get(
	'/',
	describeRoute({
		operationId: 'getAnnouncement',
		summary: 'The announcement',
		description: `The notice for every page of the site, or \`null\`. Kept for ${ANNOUNCEMENT_TTL_MS / 1000} seconds.`,
		responses: { 200: jsonResponse('The announcement.', announcementResponseSchema), 500: internalError },
	}),
	async (c) => {
		c.header('Cache-Control', `public, max-age=${ANNOUNCEMENT_TTL_MS / 1000}`);
		return c.json({ announcement: await readAnnouncement() }, 200);
	},
);
