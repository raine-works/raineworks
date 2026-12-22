import { describe, expect, test } from 'bun:test';

import { activeHoliday, previewHoliday } from '@raineworks/web-marketing/components/holidays';

/** The holiday on a day, by its date on the visitor's calendar. */
const on = (year: number, month: number, day: number, hour = 12) => activeHoliday(new Date(year, month - 1, day, hour));

describe('the holiday beside the logo', () => {
	test('is nothing on an ordinary day', () => {
		for (const [month, day] of [
			[1, 2],
			[4, 20],
			[8, 15],
			[10, 16],
			[12, 9],
			[12, 26],
			[12, 29],
		] as const) {
			expect({ month, day, holiday: on(2026, month, day) }).toEqual({ month, day, holiday: null });
		}
	});

	test('greets on its own day, from midnight to midnight', () => {
		const days = [
			[2027, 1, 1, 'new-year'],
			[2027, 2, 14, 'valentines'],
			[2027, 3, 17, 'st-patricks'],
			[2027, 3, 28, 'easter'],
			[2028, 4, 16, 'easter'],
			[2027, 5, 9, 'mothers-day'],
			[2027, 6, 20, 'fathers-day'],
			[2027, 7, 4, 'independence-day'],
			[2027, 10, 31, 'halloween'],
			[2027, 11, 25, 'thanksgiving'],
			[2027, 12, 25, 'christmas'],
		] as const;
		for (const [year, month, day, id] of days) {
			for (const hour of [0, 23]) {
				const active = on(year, month, day, hour);
				expect(active?.id).toBe(id);
				expect(active?.lines[0]).toMatch(/^(Happy|Merry) /);
			}
		}
	});

	test('counts down the days before', () => {
		expect(on(2026, 12, 10)?.lines[0]).toBe('Christmas is in 15 days 🎄');
		expect(on(2026, 12, 22)).toMatchObject({ id: 'christmas', label: 'Christmas is coming' });
		expect(on(2026, 10, 30)?.lines[0]).toBe('Halloween is tomorrow! 🎃');
		// Across the night the clocks go forward.
		expect(on(2027, 3, 10)?.lines[0]).toBe('St. Patrick’s Day is in 7 days ☘️');
	});

	test('has the eves too, New Year’s in the year before', () => {
		expect(on(2026, 12, 24)?.lines[0]).toBe('Merry Christmas Eve! 🎄');
		expect(on(2026, 12, 30)?.lines[0]).toBe('New Year is in 2 days 🎉');
		expect(on(2026, 12, 31)?.lines[0]).toBe('Happy New Year’s Eve! 🥂');
	});

	test('is the one whose day it is, inside another’s week', () => {
		// Easter 2008 was 23 March, so its week had begun.
		expect(on(2008, 3, 17)?.id).toBe('st-patricks');
		expect(on(2008, 3, 18)?.id).toBe('easter');
	});

	test('can be previewed by name, and only a holiday’s', () => {
		expect(previewHoliday('halloween')?.lines[0]).toBe('Happy Halloween! 🎃');
		expect(previewHoliday('nope')).toBeNull();
	});
});
