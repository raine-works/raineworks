/**
 * How a project page lays out its screenshots (`routes/project`), by their shapes: the first leads, full width, when
 * it's wide; the rest share a row whose items grow by their aspect ratios, so they all stand the same height with
 * nothing left empty. A row of tall shots alone would grow as tall as the row is wide (a phone's shot, by itself,
 * twice the screen's height), so the row's width is capped where its height reaches {@link ROW_MAX_HEIGHT_REM}. Where
 * the page is too narrow for them all at a readable height, the row wraps into lines (`routes/project`).
 *
 * @module components/screenshot-layout
 */

import type { Screenshot } from '@raineworks/web-marketing/content/projects';
import '@raineworks/tools/prototypes';

/** A shot at least this much wider than tall leads, full width; a narrower one would stand taller than the screen. */
export const HERO_MIN_RATIO = 1.2;

/** The tallest the row stands, in rem: about a laptop screen's height, less the header. */
export const ROW_MAX_HEIGHT_REM = 28;

/** The gap between the row's shots, in rem (`gap-3`). */
export const ROW_GAP_REM = 0.75;

/** The page's screenshots, placed. */
export interface ScreenshotLayout {
	/** The shot that leads, full width, or `null` when the first isn't wide enough to. */
	hero: Screenshot | null;
	/** The shots in the row, in order; empty when there's only the hero. */
	row: Screenshot[];
	/** Where the row's index in `row` starts in the project's list: 1 after a hero, else 0. */
	rowOffset: number;
	/**
	 * The row's widest, as a CSS length: its shots' ratios summed, times the tallest it may stand, plus the gaps
	 * between them. At that width every shot is {@link ROW_MAX_HEIGHT_REM} tall; narrower, they're shorter.
	 * `null` with no row.
	 */
	rowMaxWidth: string | null;
}

/** Where each of `shots` goes (see the module). */
export function screenshotLayout(shots: readonly Screenshot[]): ScreenshotLayout {
	const [first] = shots;
	const hero = first && first.width / first.height >= HERO_MIN_RATIO ? first : null;
	const row = shots.slice(hero ? 1 : 0);
	if (row.isEmpty()) return { hero, row, rowOffset: hero ? 1 : 0, rowMaxWidth: null };
	const ratios = row.reduce((sum, shot) => sum + shot.width / shot.height, 0);
	const width = ratios * ROW_MAX_HEIGHT_REM + (row.length - 1) * ROW_GAP_REM;
	return { hero, row, rowOffset: hero ? 1 : 0, rowMaxWidth: `${Number(width.toFixed(3))}rem` };
}
