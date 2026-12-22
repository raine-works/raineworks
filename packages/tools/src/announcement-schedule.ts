/**
 * When an announcement shows (`announcement`'s schedule): its showings, each from one moment to another, worked out
 * from wall-clock times in its own time zone, so "9:00 every Monday" stays 9:00 when the clocks change.
 *
 * Uses `Temporal`, which a browser may not have yet: a page checks for it first, or asks the server.
 *
 * @module announcement-schedule
 */

import type { AnnouncementSchedule } from '@raineworks/tools/announcement';

/** One stretch an announcement shows for. No start is "since it was written"; no end, "until it's deleted". */
export interface Showing {
	startsAt: Date | null;
	endsAt: Date | null;
}

const toDate = (time: Temporal.PlainDateTime, timeZone: string): Date =>
	new Date(time.toZonedDateTime(timeZone).epochMilliseconds);

/**
 * The start of a repeating schedule's `index`th step from its first (`first`): a day later each time for daily and
 * weekly (whose other days are skipped), a month or a year for the rest. Always counted from the first, so one on the
 * 31st shows on February's last day and goes back to the 31st in March.
 */
function step(first: Temporal.PlainDateTime, repeat: AnnouncementSchedule['repeat'], index: number) {
	if (repeat === 'monthly') return first.add({ months: index });
	if (repeat === 'yearly') return first.add({ years: index });
	return first.add({ days: index });
}

/** The showings that end after `from`, soonest first: the one on now, if there is one, and those to come. */
export function* showings(schedule: AnnouncementSchedule, from: Date): Generator<Showing, void> {
	const { repeat, repeatDays, repeatUntil, timeZone } = schedule;
	const first = schedule.startsAt ? Temporal.PlainDateTime.from(schedule.startsAt) : null;
	const firstEnd = schedule.endsAt ? Temporal.PlainDateTime.from(schedule.endsAt) : null;
	if (!repeat || !first || !firstEnd) {
		const endsAt = firstEnd && toDate(firstEnd, timeZone);
		if (!endsAt || endsAt > from) yield { startsAt: first && toDate(first, timeZone), endsAt };
		return;
	}
	const length = first.until(firstEnd, { largestUnit: 'day' });
	const lastDay = repeatUntil ? Temporal.PlainDate.from(repeatUntil) : null;
	const now = Temporal.Instant.fromEpochMilliseconds(from.getTime()).toZonedDateTimeISO(timeZone).toPlainDateTime();
	// Straight to the steps around now, however long ago it started: back by a showing's length and a step or two.
	const elapsed = first.until(now, {
		largestUnit: repeat === 'yearly' ? 'year' : repeat === 'monthly' ? 'month' : 'day',
	});
	const passed = repeat === 'yearly' ? elapsed.years : repeat === 'monthly' ? elapsed.months : elapsed.days;
	for (let index = Math.max(0, passed - length.days - 2); ; index++) {
		const start = step(first, repeat, index);
		if (lastDay && Temporal.PlainDate.compare(start.toPlainDate(), lastDay) > 0) return;
		// The rules allow no dates past 2099, and one that repeats for good is only ever asked for its next few.
		if (repeat === 'weekly' && !repeatDays.includes(start.dayOfWeek)) continue;
		const startsAt = toDate(start, timeZone);
		const endsAt = toDate(start.add(length), timeZone);
		// A showing inside the hour a clock change skips is no time at all.
		if (endsAt > startsAt && endsAt > from) yield { startsAt, endsAt };
	}
}

/** The showing on at `now`, or `null`. */
export function showingAt(schedule: AnnouncementSchedule, now: Date): Showing | null {
	const [soonest] = showings(schedule, now).take(1);
	return soonest && (!soonest.startsAt || soonest.startsAt <= now) ? soonest : null;
}

/** The next `count` showings to start after `now`, soonest first; fewer when it has fewer. */
export function upcomingShowings(schedule: AnnouncementSchedule, now: Date, count: number): Showing[] {
	return showings(schedule, now)
		.filter((showing) => showing.startsAt !== null && showing.startsAt > now)
		.take(count)
		.toArray();
}
