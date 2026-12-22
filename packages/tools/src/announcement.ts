/**
 * The site's announcements: short notices admin writes, shown one at a time on every page of the site
 * (`web-marketing`'s banner): at once or from a set time, until a set time or until they're taken off, once or
 * repeating. Their rules, shared by the server (`/api/admin/announcements`, `GET /api/announcement`) and admin's form,
 * so the two never disagree on what's valid. When a schedule shows is worked out by `announcement-schedule`.
 *
 * @module announcement
 */

import { tryCatch } from '@raineworks/tools/prototypes';
import { safeRedirectPath } from '@raineworks/tools/zones';
import { z } from 'zod';

/** What an announcement is about, which sets how it looks: news, good news, or a heads-up. Never the brand colour. */
export const ANNOUNCEMENT_TONES = ['info', 'success', 'warning'] as const;

/** One of {@link ANNOUNCEMENT_TONES}. */
export type AnnouncementTone = (typeof ANNOUNCEMENT_TONES)[number];

/** The most each part takes: a line or two on a phone, and a button's worth of link text. */
export const ANNOUNCEMENT_LIMITS = { text: 200, linkText: 40, href: 500 } as const;

/** Where an announcement may link: a page of this site (`/projects/ha-slate`), or anywhere over `https:`. */
export function isAnnouncementHref(href: string): boolean {
	if (href.startsWith('/')) return safeRedirectPath(href) === href;
	return URL.canParse(href) && new URL(href).protocol === 'https:';
}

/** What an announcement says. */
export const announcementSchema = z
	.object({
		text: z
			.string()
			.trim()
			.min(1, 'Write the announcement.')
			.max(ANNOUNCEMENT_LIMITS.text, `Keep it to ${ANNOUNCEMENT_LIMITS.text} characters.`)
			.refine((text) => !/\p{Cc}/u.test(text), 'Keep it to one line.')
			.meta({ description: 'What it says: a line or two.', examples: ['HA Slate’s first release is out.'] }),
		tone: z
			.enum(ANNOUNCEMENT_TONES)
			.default('info')
			.meta({ description: 'What it’s about, which sets how it looks.', examples: ['info'] }),
		href: z
			.string()
			.trim()
			.max(ANNOUNCEMENT_LIMITS.href, 'That link is too long.')
			.refine(isAnnouncementHref, 'Link to a page of the site (starting with /) or an https:// address.')
			.nullable()
			.default(null)
			.meta({ description: 'Where its link goes, if it has one.', examples: ['/projects/ha-slate'] }),
		linkText: z
			.string()
			.trim()
			.max(ANNOUNCEMENT_LIMITS.linkText, `Keep the link’s text to ${ANNOUNCEMENT_LIMITS.linkText} characters.`)
			.nullable()
			.default(null)
			.meta({ description: 'Its link’s text; “Read more” when it has a link and no text.', examples: ['See it'] }),
	})
	.meta({ description: 'An announcement for every page of the site.' });

/** What an announcement says, valid. */
export type Announcement = z.infer<typeof announcementSchema>;

/** How often a repeating announcement shows again. */
export const ANNOUNCEMENT_REPEATS = ['daily', 'weekly', 'monthly', 'yearly'] as const;

/** One of {@link ANNOUNCEMENT_REPEATS}. */
export type AnnouncementRepeat = (typeof ANNOUNCEMENT_REPEATS)[number];

const DAY_MS = 24 * 3_600_000;

/** A wall-clock time as if it were UTC, in milliseconds: only for comparing two in the same time zone. */
const wallMs = (local: string): number => Date.parse(`${local}:00Z`);

/** Whether `date` (`YYYY-MM-DD`) is on the calendar: not the 31st of February. */
function isCalendarDate(date: string): boolean {
	const ms = Date.parse(`${date}T00:00:00Z`);
	return !Number.isNaN(ms) && new Date(ms).toISOString().startsWith(date);
}

/** The day of the week of a date or a wall-clock time, 1 (Monday) to 7 (Sunday). */
export const weekdayOf = (local: string): number => new Date(`${local.slice(0, 10)}T00:00:00Z`).getUTCDay() || 7;

/** Whether `timeZone` is one this runtime knows (`America/Denver`). */
export const isTimeZone = (timeZone: string): boolean =>
	tryCatch(() => new Intl.DateTimeFormat('en', { timeZone })).error === null;

/** A wall-clock time to the minute, with no offset: the schedule's time zone says which one. */
const localDateTime = z
	.string()
	.regex(/^20\d{2}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/, 'Pick a date and a time.')
	.refine((value) => isCalendarDate(value.slice(0, 10)), 'There’s no such date.');

/** The fewest days from one showing's start to the next's. */
function shortestGapDays(repeat: AnnouncementRepeat, days: readonly number[]): number {
	if (repeat === 'daily') return 1;
	if (repeat === 'monthly') return 28;
	if (repeat === 'yearly') return 365;
	// Days out of order are refused on their own: this is only about the length.
	const inOrder = days.unique().sort((a, b) => a - b);
	return Math.min(...inOrder.map((day, index) => (inOrder[index + 1] ?? (inOrder[0] ?? day) + 7) - day));
}

/** An announcement as admin writes it: what it says, and when it shows. */
export const scheduledAnnouncementSchema = announcementSchema
	.extend({
		startsAt: localDateTime
			.nullable()
			.default(null)
			.meta({
				description: 'When it first shows, by the clock in `timeZone`; `null` shows it at once.',
				examples: ['2027-01-04T09:00'],
			}),
		endsAt: localDateTime
			.nullable()
			.default(null)
			.meta({
				description:
					'When it comes off by itself, by the clock in `timeZone` (the first showing’s end, when it repeats); `null` keeps it until it’s deleted.',
				examples: ['2027-01-04T17:00'],
			}),
		repeat: z
			.enum(ANNOUNCEMENT_REPEATS)
			.nullable()
			.default(null)
			.meta({
				description: 'How often it shows again, for as long as the first time; `null` shows it once.',
				examples: ['weekly'],
			}),
		repeatDays: z
			.array(z.number().int().min(1).max(7))
			.max(7)
			.refine((days) => days.every((day, index) => index === 0 || day > (days[index - 1] ?? 0)), {
				message: 'List each day once, in order.',
			})
			.default([])
			.meta({
				description: 'The days a weekly one shows on, 1 (Monday) to 7 (Sunday), in order.',
				examples: [[1, 3]],
			}),
		repeatUntil: z
			.string()
			.regex(/^20\d{2}-\d{2}-\d{2}$/, 'Pick a date.')
			.refine(isCalendarDate, 'There’s no such date.')
			.nullable()
			.default(null)
			.meta({ description: 'The last day a showing may start; `null` repeats for good.', examples: ['2027-06-30'] }),
		timeZone: z
			.string()
			.max(64)
			.refine(isTimeZone, 'That isn’t a time zone.')
			.default('UTC')
			.meta({ description: 'The time zone its times are in (IANA).', examples: ['America/Denver'] }),
	})
	.superRefine((value, context) => {
		const { startsAt, endsAt, repeat, repeatDays, repeatUntil } = value;
		const problem = (path: keyof typeof value, message: string) =>
			context.addIssue({ code: 'custom', path: [path], message });
		if (startsAt && endsAt && wallMs(endsAt) <= wallMs(startsAt)) problem('endsAt', 'It has to end after it starts.');
		if (repeat !== 'weekly' && !repeatDays.isEmpty()) problem('repeatDays', 'Only a weekly one has days.');
		if (!repeat) {
			if (repeatUntil) problem('repeatUntil', 'Only a repeating one stops repeating.');
			return;
		}
		if (!startsAt) problem('startsAt', 'Say when it first shows, so it can repeat.');
		if (!endsAt) problem('endsAt', 'Say when each showing ends, so it can repeat.');
		if (repeat === 'weekly' && repeatDays.isEmpty()) return problem('repeatDays', 'Pick at least one day.');
		if (startsAt && repeatUntil && repeatUntil < startsAt.slice(0, 10)) {
			problem('repeatUntil', 'It has to stop after it first shows.');
		}
		if (startsAt && endsAt && wallMs(endsAt) - wallMs(startsAt) > shortestGapDays(repeat, repeatDays) * DAY_MS) {
			problem('endsAt', 'Each showing has to end before the next one starts.');
		}
	})
	.meta({ description: 'An announcement, and when it shows.' });

/** An announcement and when it shows, valid. */
export type ScheduledAnnouncement = z.infer<typeof scheduledAnnouncementSchema>;

/** When an announcement shows, on its own. */
export type AnnouncementSchedule = Pick<
	ScheduledAnnouncement,
	'startsAt' | 'endsAt' | 'repeat' | 'repeatDays' | 'repeatUntil' | 'timeZone'
>;
