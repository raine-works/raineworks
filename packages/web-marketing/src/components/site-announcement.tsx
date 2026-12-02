/**
 * The site's announcement (`GET /api/announcement`, set in admin), a banner across the page under the header until
 * it's dismissed. It loads in the browser, never prerendered, so it slides open when it arrives. Dismissing remembers its id on this device (`lib/browser-storage`): a new announcement, or
 * this one changed, shows again.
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

/** The announcement, from the server (which keeps it half a minute). */
export const announcementQuery = () =>
	queryOptions({
		queryKey: ['announcement'],
		queryFn: async () => (await unwrap(api.api.announcement.$get())).announcement,
		staleTime: 60_000,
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
