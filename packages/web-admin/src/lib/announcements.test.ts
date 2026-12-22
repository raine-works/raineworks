import { describe, expect, test } from 'bun:test';

import {
	describeSchedule,
	momentIn,
	problems,
	toDraft,
	toggleDay,
	toRequest,
	withRepeat,
	withStart,
} from '@raineworks/web-admin/lib/announcements';

const draft = { ...toDraft(null), text: 'Hi', timeZone: 'America/Denver' };
const mornings = { ...draft, startsAt: '2027-01-04T09:00', endsAt: '2027-01-04T17:00' };
const describeDraft = (from: typeof draft, viewer = 'America/Denver') => describeSchedule(toRequest(from), viewer);

describe('the announcement form', () => {
	test('sends blank fields as none, and only what its repeat uses', () => {
		expect(toRequest(draft)).toMatchObject({ href: null, linkText: null, startsAt: null, endsAt: null });
		const left = { ...mornings, repeatDays: [1], repeatUntil: '2027-02-01' };
		expect(toRequest(left)).toMatchObject({ repeat: null, repeatDays: [], repeatUntil: null });
		expect(toRequest({ ...left, repeat: 'monthly' })).toMatchObject({ repeatDays: [], repeatUntil: '2027-02-01' });
	});

	test('comes back from what was saved as it was', () => {
		const saved = toRequest({ ...mornings, repeat: 'weekly', repeatDays: [1, 3] });
		expect(toRequest(toDraft(saved))).toEqual(saved);
	});

	test('says what’s wrong by field', () => {
		expect(problems(mornings)).toEqual({});
		expect(Object.keys(problems({ ...draft, repeat: 'daily' })).sort()).toEqual(['endsAt', 'startsAt']);
		expect(problems({ ...mornings, endsAt: '2027-01-04T08:00' }).endsAt).toContain('after it starts');
	});

	test('repeats weekly on the day it starts, or today, keeping days already picked', () => {
		expect(withRepeat(mornings, 'weekly', '2027-01-10').repeatDays).toEqual([1]);
		expect(withRepeat(draft, 'weekly', '2027-01-10').repeatDays).toEqual([7]);
		expect(withRepeat({ ...mornings, repeatDays: [2, 4] }, 'weekly', '2027-01-10').repeatDays).toEqual([2, 4]);
		const weekly = withRepeat(draft, 'weekly', '2027-01-10');
		expect(withStart(weekly, '2027-01-04T09:00', '2027-01-10').repeatDays).toEqual([1]);
		const picked = { ...weekly, repeatDays: [2, 4] };
		expect(withStart(picked, '2027-01-04T09:00', '2027-01-10').repeatDays).toEqual([2, 4]);
		expect(toggleDay([1, 5], 3)).toEqual([1, 3, 5]);
		expect(toggleDay([1, 3, 5], 3)).toEqual([1, 5]);
	});
});

describe('when an announcement shows, in words', () => {
	test('once', () => {
		expect(describeDraft(draft)).toBe('Until it’s deleted');
		expect(describeDraft({ ...draft, endsAt: '2027-01-04T17:00' })).toBe('Until 4 Jan 2027, 17:00');
		expect(describeDraft({ ...draft, startsAt: '2027-01-04T09:00' })).toBe(
			'From 4 Jan 2027, 09:00, until it’s deleted',
		);
		expect(describeDraft(mornings)).toBe('4 Jan 2027, 09:00 to 4 Jan 2027, 17:00');
	});

	test('repeating, with its days, its times and when it stops', () => {
		expect(describeDraft({ ...mornings, repeat: 'weekly', repeatDays: [1, 3, 5], repeatUntil: '2027-06-30' })).toBe(
			'Every Monday, Wednesday and Friday, 09:00 to 17:00, from 4 Jan 2027 until 30 Jun 2027',
		);
		expect(describeDraft({ ...mornings, endsAt: '2027-01-05T02:00', repeat: 'daily' })).toBe(
			'Every day, 09:00 to 02:00 the next day, from 4 Jan 2027',
		);
		expect(
			describeDraft({ ...draft, startsAt: '2027-01-31T09:00', endsAt: '2027-02-02T09:00', repeat: 'monthly' }),
		).toBe('Every month on the 31st (or its last day), 09:00 to 09:00 2 days later, from 31 Jan 2027');
		expect(describeDraft({ ...mornings, repeat: 'yearly' })).toStartWith('Every year on 4 January, ');
	});

	test('names its time zone to someone in another', () => {
		expect(describeDraft(mornings, 'Europe/London')).toEndWith('17:00 (America/Denver time)');
		expect(describeDraft(draft, 'Europe/London')).toBe('Until it’s deleted');
		expect(momentIn('2027-01-04T16:00:00Z', 'America/Denver')).toBe('Mon, 4 Jan 2027, 09:00');
	});
});
