/**
 * One entry of the activity log, as a line: who did what, and when; what to, linked where it still exists.
 *
 * @module components/activity-item
 */

import { TimeAgo } from '@raineworks/web-admin/components/time-ago';
import { describeActivity } from '@raineworks/web-admin/lib/admin';

/** An entry, as `GET /api/admin/activity` gives it. */
export interface ActivityEntryView {
	id: string;
	createdAt: string;
	actor: string;
	action: string;
	targetType: string | null;
	targetId: string | null;
}

export function ActivityItem({ entry }: { entry: ActivityEntryView }) {
	return (
		<div className="flex min-w-0 flex-col gap-0.5 text-sm sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
			<p className="min-w-0 text-pretty">
				<span className="font-medium break-all">{entry.actor}</span> {describeActivity(entry)}
			</p>
			<TimeAgo iso={entry.createdAt} className="shrink-0 text-xs text-muted-foreground" />
		</div>
	);
}
