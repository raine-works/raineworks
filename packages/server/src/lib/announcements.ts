/**
 * The site's announcements: which one is on now, and moving the one the site had before they had schedules. One shows
 * at a time: of those on now, the one that came on last, so a scheduled one takes over from a standing one, which
 * comes back when it's done.
 *
 * Every page asks, so they're kept in memory for {@link ANNOUNCEMENT_TTL_MS}; which is on is worked out each time, so
 * one comes on and off on time.
 *
 * @module lib/announcements
 */

import type { StoredAnnouncement } from '@raineworks/database';
import { database } from '@raineworks/server/lib/db';
import { type Announcement, scheduledAnnouncementSchema } from '@raineworks/tools/announcement';
import { type Showing, showingAt } from '@raineworks/tools/announcement-schedule';
import '@raineworks/tools/prototypes';

/** How long they're kept before the database is asked again. */
export const ANNOUNCEMENT_TTL_MS = 30_000;

/** The setting the site's one announcement was, before there could be several. */
const LEGACY_KEY = 'announcement';

/**
 * The announcement as the site shows it: when it comes off by itself (`null` when it doesn't), and an `id` that changes
 * with what it says and with each showing (what dismissing remembers), but not when only its end moves.
 */
export type PublicAnnouncement = Announcement & { id: string; endsAt: string | null };

/** An announcement that's on, and since when. */
interface OnNow {
	announcement: StoredAnnouncement;
	showing: Showing;
}

/** When it came on: when it was due, or when it was written if that's later. */
const onSince = ({ announcement, showing }: OnNow): number =>
	Math.max(announcement.createdAt.getTime(), showing.startsAt?.getTime() ?? 0);

/** The one the site shows at `now`, of `announcements` (newest first), or `null`. */
export function currentAnnouncement(announcements: readonly StoredAnnouncement[], now: Date): OnNow | null {
	let current: OnNow | null = null;
	for (const announcement of announcements) {
		const showing = showingAt(announcement, now);
		if (showing && (!current || onSince({ announcement, showing }) > onSince(current))) {
			current = { announcement, showing };
		}
	}
	return current;
}

let kept: { value: Promise<StoredAnnouncement[]>; until: number } | null = null;

/** Forgets the announcements kept in memory: after a change, so this server shows it at once. */
export function forgetAnnouncements(): void {
	kept = null;
}

/** Every announcement, from memory when they were read in the last {@link ANNOUNCEMENT_TTL_MS}. */
function keptAnnouncements(): Promise<StoredAnnouncement[]> {
	if (kept && Date.now() < kept.until) return kept.value;
	const value = database().announcements.list();
	kept = { value, until: Date.now() + ANNOUNCEMENT_TTL_MS };
	// A failure isn't kept: the next request asks again.
	void value.tryCatch().then(({ error }) => {
		if (error) forgetAnnouncements();
	});
	return value;
}

/** The announcement the site shows now, or `null`. */
export async function readAnnouncement(): Promise<PublicAnnouncement | null> {
	const current = currentAnnouncement(await keptAnnouncements(), new Date());
	if (!current) return null;
	const { id: row, text, tone, href, linkText } = current.announcement;
	const { startsAt, endsAt } = current.showing;
	const id = new Bun.CryptoHasher('sha256')
		.update(JSON.stringify([row, startsAt?.toISOString() ?? null, text, tone, href, linkText]))
		.digest('base64url')
		.slice(0, 16);
	return { id, text, tone, href, linkText, endsAt: endsAt?.toISOString() ?? null };
}

/**
 * Moves the site's one announcement from before (a setting) in with the rest, to stay until it's deleted, as it did.
 * Run as the server starts; does nothing once it's moved. Removing the setting is what claims it, in the same
 * transaction, so servers starting together move it once.
 */
export async function adoptLegacyAnnouncement(): Promise<void> {
	await database().transaction(async (tx) => {
		const setting = await tx.settings.get(LEGACY_KEY);
		if (!setting || !(await tx.settings.remove(LEGACY_KEY))) return;
		const parsed = scheduledAnnouncementSchema.safeParse(setting.value);
		if (parsed.success) await tx.announcements.create(parsed.data, setting.updatedBy);
	});
}
