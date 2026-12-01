/**
 * How long ago something was ("5 minutes ago"), the full date and time on hover, kept current each minute. The clock
 * is read through `useSyncExternalStore`, never during render: before the page is running there's no "now" (`0`), and
 * the full date shows instead.
 *
 * @module components/time-ago
 */

import { fullDateTime, timeAgo } from '@raineworks/web-admin/lib/admin';
import { useSyncExternalStore } from 'react';

/** Calls `onChange` each minute. */
function subscribeMinutes(onChange: () => void): () => void {
	const timer = setInterval(onChange, 60_000);
	return () => clearInterval(timer);
}

/** The current minute (so the snapshot is stable within one), in the browser; `0` before the page is running. */
const nowToTheMinute = () => Math.floor(Date.now() / 60_000) * 60_000;

/** The time now, to the minute, kept current; `0` before the page is running. */
export function useNow(): number {
	return useSyncExternalStore(subscribeMinutes, nowToTheMinute, () => 0);
}

/** `iso` as how long ago it was, its full date and time on hover. */
export function TimeAgo({ iso, className }: { iso: string; className?: string }) {
	const now = useNow();
	return (
		<time dateTime={iso} title={fullDateTime(iso)} className={className}>
			{now === 0 ? fullDateTime(iso) : timeAgo(iso, now)}
		</time>
	);
}
