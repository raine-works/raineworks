/**
 * What the announcements' page and form work out: the form's draft and what's wrong with it (by the server's own
 * rules, `@raineworks/tools/announcement`), and when an announcement shows, in words. Dates read as admin's others do,
 * "4 Jan 2027, 09:00".
 *
 * @module lib/announcements
 */

import {
	type AnnouncementRepeat,
	type AnnouncementSchedule,
	type AnnouncementTone,
	type ScheduledAnnouncement,
	scheduledAnnouncementSchema,
	weekdayOf,
} from '@raineworks/tools/announcement';
import { z } from 'zod';
import '@raineworks/tools/prototypes';

/** The days of the week, Monday first; a day's number is its place, from 1. */
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

/** What's in the form: every text field as text, blank for none. */
export interface Draft {
	text: string;
	tone: AnnouncementTone;
	href: string;
	linkText: string;
	startsAt: string;
	endsAt: string;
	repeat: AnnouncementRepeat | null;
	repeatDays: number[];
	repeatUntil: string;
	timeZone: string;
}

/** The time zone of whoever is looking. */
export const localTimeZone = (): string => new Intl.DateTimeFormat().resolvedOptions().timeZone;

/** A form to start from: `announcement`'s fields, or a new one's, in the writer's own time zone. */
export const toDraft = (announcement: ScheduledAnnouncement | null): Draft => ({
	text: announcement?.text ?? '',
	tone: announcement?.tone ?? 'info',
	href: announcement?.href ?? '',
	linkText: announcement?.linkText ?? '',
	startsAt: announcement?.startsAt ?? '',
	endsAt: announcement?.endsAt ?? '',
	repeat: announcement?.repeat ?? null,
	repeatDays: announcement?.repeatDays ?? [],
	repeatUntil: announcement?.repeatUntil ?? '',
	timeZone: announcement?.timeZone ?? localTimeZone(),
});

/** The draft as the server takes it: blank optional fields are none, and only what its repeat uses is sent. */
export const toRequest = (draft: Draft): ScheduledAnnouncement => ({
	text: draft.text,
	tone: draft.tone,
	href: draft.href.trim() || null,
	linkText: draft.linkText.trim() || null,
	startsAt: draft.startsAt || null,
	endsAt: draft.endsAt || null,
	repeat: draft.repeat,
	repeatDays: draft.repeat === 'weekly' ? draft.repeatDays : [],
	repeatUntil: draft.repeat ? draft.repeatUntil || null : null,
	timeZone: draft.timeZone,
});

/** Every field's first problem, by field; none when it's valid. */
export function problems(draft: Draft): Partial<Record<keyof Draft, string>> {
	const result = scheduledAnnouncementSchema.safeParse(toRequest(draft));
	if (result.success) return {};
	const fields = z.flattenError(result.error).fieldErrors as Partial<Record<keyof Draft, string[]>>;
	return Object.fromEntries(Object.entries(fields).map(([field, messages]) => [field, messages?.[0]]));
}

/** The draft repeating as `repeat` says; weekly starts with the day it first shows on, or `today` (a wall-clock date). */
export const withRepeat = (draft: Draft, repeat: AnnouncementRepeat | null, today: string): Draft => ({
	...draft,
	repeat,
	repeatDays:
		repeat === 'weekly' && draft.repeatDays.isEmpty() ? [weekdayOf(draft.startsAt || today)] : draft.repeatDays,
});

/**
 * The draft first showing at `startsAt`. The day a weekly one was given for its start (or `today`) moves with it; days
 * picked by hand stay.
 */
export function withStart(draft: Draft, startsAt: string, today: string): Draft {
	const given = weekdayOf(draft.startsAt || today);
	const follows = draft.repeatDays.length === 1 && draft.repeatDays[0] === given;
	return { ...draft, startsAt, repeatDays: follows ? [weekdayOf(startsAt || today)] : draft.repeatDays };
}

/** `days` with `day` added, or taken out if it was there, in the week's order. */
export const toggleDay = (days: readonly number[], day: number): number[] =>
	days.includes(day) ? days.filter((other) => other !== day) : [...days, day].sort((a, b) => a - b);

/** A wall-clock date or time in words, the same wherever it's read. */
const wall = (local: string, options: Intl.DateTimeFormatOptions): string =>
	new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(
		new Date(local.length === 10 ? `${local}T00:00:00Z` : `${local}:00Z`),
	);
const wallDateTime = (local: string) => wall(local, { dateStyle: 'medium', timeStyle: 'short' });
const wallDate = (local: string) => wall(local, { dateStyle: 'medium' });

/** A moment in words, by the clock in `timeZone`: "Mon, 4 Jan 2027, 09:00". */
export const momentIn = (iso: string, timeZone: string): string =>
	new Intl.DateTimeFormat('en-GB', {
		weekday: 'short',
		day: 'numeric',
		month: 'short',
		year: 'numeric',
		hour: '2-digit',
		minute: '2-digit',
		timeZone,
	}).format(new Date(iso));

const list = new Intl.ListFormat('en-GB', { type: 'conjunction' });
const ordinals = new Intl.PluralRules('en', { type: 'ordinal' });
const SUFFIXES: Record<string, string> = { one: 'st', two: 'nd', few: 'rd', other: 'th' };
const ordinal = (n: number) => `${n}${SUFFIXES[ordinals.select(n)] ?? 'th'}`;

/** What a repeating schedule's showings fall on: "every Monday and Friday", "every month on the 31st". */
function repeats(repeat: AnnouncementRepeat, startsAt: string, days: readonly number[]): string {
	if (repeat === 'daily') return 'Every day';
	if (repeat === 'yearly') return `Every year on ${wall(startsAt, { day: 'numeric', month: 'long' })}`;
	if (repeat === 'monthly') {
		const day = Number(startsAt.slice(8, 10));
		return `Every month on the ${ordinal(day)}${day > 28 ? ' (or its last day)' : ''}`;
	}
	return days.length === 7 ? 'Every day' : `Every ${list.format(days.map((day) => WEEKDAYS[day - 1] ?? ''))}`;
}

/**
 * When an announcement shows, in words: "Every Monday, 09:00 to 17:00, from 4 Jan 2027 until 30 Jun 2027". Its time
 * zone is named when it isn't `viewerZone`, whoever's reading's.
 */
export function describeSchedule(schedule: AnnouncementSchedule, viewerZone: string): string {
	const { startsAt, endsAt, repeat, repeatDays, repeatUntil, timeZone } = schedule;
	const zone = timeZone === viewerZone || (!startsAt && !endsAt) ? '' : ` (${timeZone} time)`;
	if (repeat && startsAt && endsAt) {
		const days = Math.round((Date.parse(endsAt.slice(0, 10)) - Date.parse(startsAt.slice(0, 10))) / (24 * 3_600_000));
		const later = days === 0 ? '' : days === 1 ? ' the next day' : ` ${days} days later`;
		const until = repeatUntil ? ` until ${wallDate(repeatUntil)}` : '';
		return `${repeats(repeat, startsAt, repeatDays)}, ${startsAt.slice(11)} to ${endsAt.slice(11)}${later}, from ${wallDate(startsAt)}${until}${zone}`;
	}
	if (startsAt && endsAt) return `${wallDateTime(startsAt)} to ${wallDateTime(endsAt)}${zone}`;
	if (startsAt) return `From ${wallDateTime(startsAt)}, until it’s deleted${zone}`;
	if (endsAt) return `Until ${wallDateTime(endsAt)}${zone}`;
	return 'Until it’s deleted';
}
