import { describe, expect, test } from 'bun:test';

import { announcementSchema, isAnnouncementHref, scheduledAnnouncementSchema } from '@raineworks/tools/announcement';

describe('the announcement’s rules', () => {
	test('trim it, and fill in what’s left out', () => {
		expect(announcementSchema.parse({ text: '  HA Slate is out.  ' })).toEqual({
			text: 'HA Slate is out.',
			tone: 'info',
			href: null,
			linkText: null,
		});
	});

	test('link only to a page of the site or over https', () => {
		for (const href of ['/projects/ha-slate', '/admin?x=1#y', 'https://github.com/raine-works']) {
			expect({ href, ok: isAnnouncementHref(href) }).toEqual({ href, ok: true });
		}
		for (const href of [
			'javascript:alert(1)',
			'JaVaScRiPt:alert(1)',
			'http://example.com',
			'//evil.example',
			'/\\evil.example',
			'/\tevil',
			'data:text/html,x',
			'mailto:x@example.com',
			'relative/path',
		]) {
			expect({ href, ok: isAnnouncementHref(href) }).toEqual({ href, ok: false });
		}
	});

	test('keep it to a line or two, in a tone that isn’t the brand’s', () => {
		expect(announcementSchema.safeParse({ text: 'x'.repeat(201) }).success).toBe(false);
		expect(announcementSchema.safeParse({ text: 'One\nTwo' }).success).toBe(false);
		expect(announcementSchema.safeParse({ text: 'x', tone: 'brand' }).success).toBe(false);
		expect(announcementSchema.safeParse({ text: 'x', linkText: 'y'.repeat(41) }).success).toBe(false);
	});
});

describe('when an announcement shows', () => {
	const base = { text: 'x', timeZone: 'America/Denver' };
	const mornings = { ...base, startsAt: '2027-01-04T09:00', endsAt: '2027-01-04T17:00' };
	/** The fields refused, once each. */
	const refused = (value: unknown) =>
		new Set(scheduledAnnouncementSchema.safeParse(value).error?.issues.map(({ path }) => String(path[0])) ?? []);

	test('is at once and until it’s deleted, unless it says', () => {
		expect(scheduledAnnouncementSchema.parse({ text: 'x' })).toMatchObject({
			startsAt: null,
			endsAt: null,
			repeat: null,
			repeatDays: [],
			repeatUntil: null,
			timeZone: 'UTC',
		});
	});

	test('is a date and time there is, in a time zone there is', () => {
		for (const startsAt of ['2027-02-30T09:00', '2027-01-04', '2027-01-04T25:00', '2027-01-04T09:00Z', 'soon']) {
			expect({ startsAt, refused: refused({ ...base, startsAt }) }).toEqual({
				startsAt,
				refused: new Set(['startsAt']),
			});
		}
		expect(refused({ ...base, timeZone: 'Mars/Olympus' })).toEqual(new Set(['timeZone']));
	});

	test('ends after it starts', () => {
		expect(refused(mornings)).toEqual(new Set());
		expect(refused({ ...mornings, endsAt: mornings.startsAt })).toEqual(new Set(['endsAt']));
	});

	test('repeats only from a first showing with a start and an end, over before the next', () => {
		expect(refused({ ...base, repeat: 'daily' })).toEqual(new Set(['startsAt', 'endsAt']));
		expect(refused({ ...mornings, repeat: 'daily', endsAt: '2027-01-05T09:00' })).toEqual(new Set());
		expect(refused({ ...mornings, repeat: 'daily', endsAt: '2027-01-05T09:01' })).toEqual(new Set(['endsAt']));
		const twoDays = { ...mornings, endsAt: '2027-01-06T09:00', repeat: 'weekly' };
		expect(refused({ ...twoDays, repeatDays: [1, 3, 6] })).toEqual(new Set());
		// Sunday to Monday is a day, across the week's end.
		expect(refused({ ...twoDays, repeatDays: [1, 7] })).toEqual(new Set(['endsAt']));
	});

	test('has days only when weekly, each once and in order, and at least one', () => {
		expect(refused({ ...mornings, repeat: 'weekly' })).toEqual(new Set(['repeatDays']));
		expect(refused({ ...mornings, repeat: 'daily', repeatDays: [1] })).toEqual(new Set(['repeatDays']));
		for (const repeatDays of [[3, 1], [1, 1], [0], [8], [1.5]]) {
			expect({ repeatDays, refused: refused({ ...mornings, repeat: 'weekly', repeatDays }) }).toEqual({
				repeatDays,
				refused: new Set(['repeatDays']),
			});
		}
	});

	test('stops repeating only if it repeats, no sooner than it starts', () => {
		expect(refused({ ...mornings, repeatUntil: '2027-02-01' })).toEqual(new Set(['repeatUntil']));
		expect(refused({ ...mornings, repeat: 'daily', repeatUntil: '2027-01-03' })).toEqual(new Set(['repeatUntil']));
		expect(refused({ ...mornings, repeat: 'daily', repeatUntil: '2027-01-04' })).toEqual(new Set());
	});
});
