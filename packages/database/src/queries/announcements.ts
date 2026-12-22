/**
 * `announcements`: the notices admin writes for every page of the site, and when each shows. Their times are
 * wall-clock ones, read and written as text (`2027-01-04T09:00`), never as a `Date`, which would be a moment.
 *
 * @module queries/announcements
 */

import type { AnnouncementInput, StoredAnnouncement } from '@raineworks/database/contracts/site';
import { type BunSql, first } from '@raineworks/database/queries/common';

const COLUMNS = (sql: BunSql) => sql`
	id, created_at AS "createdAt", updated_at AS "updatedAt", updated_by::text AS "updatedBy", text, tone, href,
	link_text AS "linkText", to_char(starts_at, 'YYYY-MM-DD"T"HH24:MI') AS "startsAt",
	to_char(ends_at, 'YYYY-MM-DD"T"HH24:MI') AS "endsAt", repeat, to_jsonb(repeat_days) AS "repeatDays",
	to_char(repeat_until, 'YYYY-MM-DD') AS "repeatUntil", time_zone AS "timeZone"
`;

/** Days as PostgreSQL reads an array: `{1,3}`. */
const daysText = (days: readonly number[]): string => `{${days.join(',')}}`;

/** The announcements' queries, bound to `sql`. */
export function createAnnouncementQueries(sql: BunSql) {
	return {
		/** Every announcement, newest first: showing, to come and over. */
		async list(): Promise<StoredAnnouncement[]> {
			return sql<StoredAnnouncement[]>`SELECT ${COLUMNS(sql)} FROM announcements ORDER BY id DESC`;
		},

		/** Stores an announcement, written by `updatedBy`; resolves to it. */
		async create(input: AnnouncementInput, updatedBy: string): Promise<StoredAnnouncement> {
			const [row] = await sql<StoredAnnouncement[]>`
				INSERT INTO announcements (
					updated_by, text, tone, href, link_text, starts_at, ends_at, repeat, repeat_days, repeat_until, time_zone
				) VALUES (
					${updatedBy}, ${input.text}, ${input.tone}::announcement_tone, ${input.href}, ${input.linkText},
					${input.startsAt}::text::timestamp, ${input.endsAt}::text::timestamp, ${input.repeat}::announcement_repeat,
					${daysText(input.repeatDays)}::text::smallint[], ${input.repeatUntil}::text::date, ${input.timeZone}
				)
				RETURNING ${COLUMNS(sql)}
			`;
			if (!row) throw new Error('The announcement wasn’t stored.');
			return row;
		},

		/** Replaces what an announcement says and when it shows; resolves to it, or `null` when it's gone. */
		async update(id: string, input: AnnouncementInput, updatedBy: string): Promise<StoredAnnouncement | null> {
			return first(
				await sql<StoredAnnouncement[]>`
					UPDATE announcements SET
						updated_by = ${updatedBy}, text = ${input.text}, tone = ${input.tone}::announcement_tone,
						href = ${input.href}, link_text = ${input.linkText}, starts_at = ${input.startsAt}::text::timestamp,
						ends_at = ${input.endsAt}::text::timestamp, repeat = ${input.repeat}::announcement_repeat,
						repeat_days = ${daysText(input.repeatDays)}::text::smallint[],
						repeat_until = ${input.repeatUntil}::text::date, time_zone = ${input.timeZone}
					WHERE id = ${id}::uuid
					RETURNING ${COLUMNS(sql)}
				`,
			);
		},

		/** Deletes an announcement; resolves to it, or `null` when it was already gone. */
		async remove(id: string): Promise<StoredAnnouncement | null> {
			return first(
				await sql<StoredAnnouncement[]>`
					DELETE FROM announcements WHERE id = ${id}::uuid RETURNING ${COLUMNS(sql)}
				`,
			);
		},
	};
}
