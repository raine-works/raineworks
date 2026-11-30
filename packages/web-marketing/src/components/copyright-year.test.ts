import { afterEach, describe, expect, setSystemTime, test } from 'bun:test';

import { builtYear, clientYear, serverYear } from '@raineworks/web-marketing/components/copyright-year';

afterEach(() => setSystemTime());

describe('the footer’s copyright year', () => {
	test('is the year a calendar version was released in', () => {
		expect(builtYear('2026.11.1')).toBe(2026);
		expect(builtYear('2027.1.12')).toBe(2027);
	});

	test('is no year for a version that isn’t a calendar one, so the current year is used', () => {
		for (const version of ['dev', 'v2026.11.1', '2026', '']) expect(builtYear(version)).toBeNull();
		setSystemTime(new Date('2031-06-01T00:00:00Z'));
		expect(serverYear('dev')).toBe(2031);
	});

	test('is the build’s while hydrating and the current one after, so a page from last year says this year', () => {
		setSystemTime(new Date('2027-01-02T00:00:00Z'));
		// The two renders hydration compares: the prerendered page's, then the browser's first.
		expect(serverYear('2026.12.4')).toBe(2026);
		expect(clientYear()).toBe(2027);
	});
});
