/**
 * The site's announcement (`GET /api/announcement`, set in admin), a banner across the page under the header until
 * it's dismissed. It loads in the browser, never prerendered, so it slides open when it arrives. One that comes off at a set time does so on a page left open too: the page asks again then.
 * Dismissing remembers its id on this device (`lib/browser-storage`): a new announcement, this one changed, or its next
 * showing when it repeats, shows again.
 *
 * @module components/site-announcement
 */

import { AnnouncementBar } from '@raineworks/ui/blocks/announcement';
import { api, unwrap } from '@raineworks/ui/lib/api';
import { readStored, writeStored } from '@raineworks/ui/lib/browser-storage';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';

/** Where the dismissed announcement's id is remembered. */
const DISMISSED_KEY = 'raineworks.announcement.dismissed';

/** The longest wait before asking again: a timer can't be set for longer than some 24 days. */
const MAX_WAIT_MS = 3_600_000;

/** How long until the page asks again: when the announcement comes off (just after), or not at all if it stays. */
function untilItEnds(endsAt: string | null | undefined): number | false {
	if (!endsAt) return false;
	const left = Date.parse(endsAt) - Date.now();
	// Past its end by this device's clock, which may be wrong: the server says whether it's off, each minute.
	return left > 0 ? Math.min(left + 1_000, MAX_WAIT_MS) : 60_000;
}

/** The announcement, from the server (which keeps it half a minute). */
export const announcementQuery = () =>
	queryOptions({
		queryKey: ['announcement'],
		queryFn: async () => (await unwrap(api.api.announcement.$get())).announcement,
		staleTime: 60_000,
		refetchInterval: (query) => untilItEnds(query.state.data?.endsAt),
	});

const listeners = new Set<() => void>();

/** Hears when the dismissed id changes on this page. */
function subscribe(onChange: () => void): () => void {
	listeners.add(onChange);
	return () => listeners.delete(onChange);
}

/** The dismissed id as this page reads it. */
const readDismissed = (): string | null => readStored(DISMISSED_KEY);

/** None before the page is running: the server knows nothing of this device. */
const noneDismissed = (): string | null => null;

/** The id of the announcement dismissed on this device; `null` before the page is running. */
function useDismissed(): string | null {
	return useSyncExternalStore(subscribe, readDismissed, noneDismissed);
}

/** Remembers `id` as dismissed, and tells the page. */
function dismiss(id: string): void {
	writeStored(DISMISSED_KEY, id);
	for (const listener of listeners) listener();
}

export function SiteAnnouncement() {
	const { data: announcement } = useQuery(announcementQuery());
	const dismissed = useDismissed();
	if (!announcement || announcement.id === dismissed) return null;
	return (
		<AnnouncementBar
			announcement={announcement}
			onDismiss={() => dismiss(announcement.id)}
			className="animate-in duration-300 fade-in slide-in-from-top-2 motion-reduce:animate-none"
		/>
	);
}
