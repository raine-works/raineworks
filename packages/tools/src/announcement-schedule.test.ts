import { describe, expect, test } from 'bun:test';

import type { AnnouncementSchedule } from '@raineworks/tools/announcement';
import { type Showing, showingAt, upcomingShowings } from '@raineworks/tools/announcement-schedule';

const schedule = (overrides: Partial<AnnouncementSchedule> = {}): AnnouncementSchedule => ({
	startsAt: null,
	endsAt: null,
	repeat: null,
	repeatDays: [],
	repeatUntil: null,
	timeZone: 'UTC',
	...overrides,
});

const at = (iso: string) => new Date(iso);
const isoOf = (showing: Showing | null) =>
	showing && [showing.startsAt?.toISOString() ?? null, showing.endsAt?.toISOString() ?? null];
const startsOf = (list: Showing[]) => list.map(({ startsAt }) => startsAt?.toISOString());

describe('an announcement that shows once', () => {
	test('with no times is always on', () => {
		expect(isoOf(showingAt(schedule(), at('2027-01-01T00:00:00Z')))).toEqual([null, null]);
		expect(upcomingShowings(schedule(), at('2027-01-01T00:00:00Z'), 3)).toEqual([]);
	});

	test('comes off by itself at the moment it’s shown until, by its own clock', () => {
		const until = schedule({ endsAt: '2027-01-04T17:00', timeZone: 'America/Denver' });
		expect(isoOf(showingAt(until, at('2027-01-04T23:59:59Z')))).toEqual([null, '2027-01-05T00:00:00.000Z']);
		expect(showingAt(until, at('2027-01-05T00:00:00Z'))).toBeNull();
	});

	test('waits for its start, then stays', () => {
		const from = schedule({ startsAt: '2027-01-04T09:00' });
		expect(showingAt(from, at('2027-01-04T08:59:59Z'))).toBeNull();
		expect(startsOf(upcomingShowings(from, at('2027-01-04T08:59:59Z'), 3))).toEqual(['2027-01-04T09:00:00.000Z']);
		expect(isoOf(showingAt(from, at('2027-01-04T09:00:00Z')))).toEqual(['2027-01-04T09:00:00.000Z', null]);
		expect(upcomingShowings(from, at('2027-01-04T09:00:00Z'), 3)).toEqual([]);
	});
});

describe('one that repeats', () => {
	const mornings = { startsAt: '2027-01-04T09:00', endsAt: '2027-01-04T17:00' };

	test('daily, is on between its times each day, years later too', () => {
		const daily = schedule({ ...mornings, repeat: 'daily' });
		expect(showingAt(daily, at('2027-01-03T10:00:00Z'))).toBeNull();
		expect(isoOf(showingAt(daily, at('2031-07-09T16:59:00Z')))).toEqual([
			'2031-07-09T09:00:00.000Z',
			'2031-07-09T17:00:00.000Z',
		]);
		expect(showingAt(daily, at('2031-07-09T17:00:00Z'))).toBeNull();
	});

	test('weekly, shows on its days only, from its start: which needn’t be one of them', () => {
		const weekly = schedule({ ...mornings, repeat: 'weekly', repeatDays: [3, 5] });
		expect(showingAt(weekly, at('2027-01-04T10:00:00Z'))).toBeNull();
		expect(startsOf(upcomingShowings(weekly, at('2027-01-04T10:00:00Z'), 3))).toEqual([
			'2027-01-06T09:00:00.000Z',
			'2027-01-08T09:00:00.000Z',
			'2027-01-13T09:00:00.000Z',
		]);
	});

	test('across midnight, is still on the day after it started', () => {
		const nights = schedule({
			startsAt: '2027-01-08T22:00',
			endsAt: '2027-01-11T06:00',
			repeat: 'weekly',
			repeatDays: [5],
		});
		expect(isoOf(showingAt(nights, at('2027-03-08T05:59:00Z')))).toEqual([
			'2027-03-05T22:00:00.000Z',
			'2027-03-08T06:00:00.000Z',
		]);
	});

	test('monthly on the 31st, shows on a shorter month’s last day, and on the 31st again after', () => {
		const monthly = schedule({ startsAt: '2027-01-31T09:00', endsAt: '2027-01-31T10:00', repeat: 'monthly' });
		expect(startsOf(upcomingShowings(monthly, at('2027-02-01T00:00:00Z'), 3))).toEqual([
			'2027-02-28T09:00:00.000Z',
			'2027-03-31T09:00:00.000Z',
			'2027-04-30T09:00:00.000Z',
		]);
	});

	test('monthly for weeks, is found from its last days', () => {
		const monthly = schedule({ startsAt: '2027-01-20T09:00', endsAt: '2027-02-17T09:00', repeat: 'monthly' });
		expect(isoOf(showingAt(monthly, at('2027-06-16T00:00:00Z')))?.[0]).toBe('2027-05-20T09:00:00.000Z');
	});

	test('yearly on 29 February, shows on the 28th in other years', () => {
		const yearly = schedule({ startsAt: '2028-02-29T00:00', endsAt: '2028-03-01T00:00', repeat: 'yearly' });
		expect(startsOf(upcomingShowings(yearly, at('2031-06-01T00:00:00Z'), 2))).toEqual([
			'2032-02-29T00:00:00.000Z',
			'2033-02-28T00:00:00.000Z',
		]);
	});

	test('stops after its last day, whose showing runs to its end', () => {
		const stopping = schedule({
			startsAt: '2027-01-04T22:00',
			endsAt: '2027-01-05T02:00',
			repeat: 'daily',
			repeatUntil: '2027-01-06',
		});
		expect(isoOf(showingAt(stopping, at('2027-01-07T01:00:00Z')))?.[0]).toBe('2027-01-06T22:00:00.000Z');
		expect(upcomingShowings(stopping, at('2027-01-07T01:00:00Z'), 3)).toEqual([]);
		expect(showingAt(stopping, at('2027-01-07T23:00:00Z'))).toBeNull();
	});

	test('keeps its time on the clock when the clocks change', () => {
		const daily = schedule({
			startsAt: '2027-03-12T09:00',
			endsAt: '2027-03-12T17:00',
			repeat: 'daily',
			timeZone: 'America/Denver',
		});
		expect(startsOf(upcomingShowings(daily, at('2027-03-13T00:00:00Z'), 2))).toEqual([
			'2027-03-13T16:00:00.000Z',
			'2027-03-14T15:00:00.000Z',
		]);
	});
});
