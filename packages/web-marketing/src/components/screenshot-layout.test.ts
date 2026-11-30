import { describe, expect, test } from 'bun:test';

import {
	ROW_GAP_REM,
	ROW_MAX_HEIGHT_REM,
	screenshotLayout,
} from '@raineworks/web-marketing/components/screenshot-layout';
import type { Screenshot } from '@raineworks/web-marketing/content/projects';
import { projects } from '@raineworks/web-marketing/content/projects';

const shot = (name: string, width: number, height: number): Screenshot => ({ path: name, alt: name, width, height });
const desktop = shot('desktop', 1440, 900);
const phone = shot('phone', 540, 1100);
const tv = shot('tv', 1920, 1080);

/** How tall the row stands at its widest: its width less the gaps, over its ratios. */
const rowHeightRem = (row: Screenshot[], maxWidth: string) =>
	(Number.parseFloat(maxWidth) - (row.length - 1) * ROW_GAP_REM) /
	row.reduce((sum, item) => sum + item.width / item.height, 0);

describe('the screenshots’ layout', () => {
	test('a wide first shot leads, and the rest share the row', () => {
		const layout = screenshotLayout([desktop, phone, tv]);
		expect(layout.hero).toBe(desktop);
		expect(layout.row).toEqual([phone, tv]);
		expect(layout.rowOffset).toBe(1);
	});

	test('a tall first shot doesn’t lead: it would stand taller than the screen', () => {
		const layout = screenshotLayout([phone, desktop]);
		expect(layout.hero).toBeNull();
		expect(layout.row).toEqual([phone, desktop]);
		expect(layout.rowOffset).toBe(0);
	});

	test('one wide shot is the hero alone, with no row', () => {
		expect(screenshotLayout([desktop])).toEqual({ hero: desktop, row: [], rowOffset: 1, rowMaxWidth: null });
		expect(screenshotLayout([])).toEqual({ hero: null, row: [], rowOffset: 0, rowMaxWidth: null });
	});

	test('a row of tall shots stops growing at the tallest it may stand, however wide the page', () => {
		// A phone's shot alone after a hero would otherwise grow to the row's full width: twice that tall.
		for (const row of [[phone], [phone, phone], [phone, phone, phone]]) {
			const { rowMaxWidth } = screenshotLayout([desktop, ...row]);
			if (rowMaxWidth === null) throw new Error('no row');
			expect(rowHeightRem(row, rowMaxWidth)).toBeCloseTo(ROW_MAX_HEIGHT_REM, 2);
		}
		expect(screenshotLayout([desktop, phone]).rowMaxWidth).toBe(`${Number(((540 / 1100) * 28).toFixed(3))}rem`);
	});

	test('the projects’ own screenshots never stand taller than that', () => {
		for (const { slug, screenshots = [] } of projects) {
			const { row, rowMaxWidth } = screenshotLayout(screenshots);
			if (rowMaxWidth === null) continue;
			expect({ slug, height: rowHeightRem(row, rowMaxWidth) }).toEqual({
				slug,
				height: expect.closeTo(ROW_MAX_HEIGHT_REM, 2),
			});
		}
	});
});
