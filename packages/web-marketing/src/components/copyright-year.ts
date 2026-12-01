/**
 * The footer's copyright year, as `useSyncExternalStore` reads it (`components/site-shell`): the year the page was
 * built in while it's prerendered and hydrated (so the two renders match), then the year it's read in.
 * `suppressHydrationWarning` wouldn't do: React keeps the server's text, so the year would change only with a release.
 *
 * @module components/copyright-year
 */

import { APP_VERSION } from '@raineworks/ui/lib/version';

/** The year a calendar version (`2026.11.1`) was released in, or `null` for one that isn't (`dev`). */
export function builtYear(version: string): number | null {
	const match = /^(\d{4})\.\d{1,2}\.\d+$/.exec(version);
	return match ? Number(match[1]) : null;
}

/** What the prerendered page says, and what hydration reads: the build's year (in development, the current one). */
export const serverYear = (version: string = APP_VERSION): number => builtYear(version) ?? new Date().getFullYear();

/** What the page says once it's running: the year it's read in. */
export const clientYear = (): number => new Date().getFullYear();

/** Nothing to listen to: the year is read again whenever the page renders. */
export const subscribeNever = (): (() => void) => () => {};
