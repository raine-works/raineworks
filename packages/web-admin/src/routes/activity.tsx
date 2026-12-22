/**
 * What admin did (`/admin/activity`): the activity log, newest first, more on request. It's append-only: nothing here
 * changes it.
 *
 * @module routes/activity
 */

import { Page } from '@raineworks/ui/blocks/page';
import { QueryState } from '@raineworks/ui/blocks/query-state';
import { Button } from '@raineworks/ui/components/button';
import { Card, CardContent } from '@raineworks/ui/components/card';
import { ActivityItem } from '@raineworks/web-admin/components/activity-item';
import { activityQuery } from '@raineworks/web-admin/lib/admin';
import { useInfiniteQuery } from '@tanstack/react-query';
import '@raineworks/tools/prototypes';

export function ActivityPage() {
	const query = useInfiniteQuery(activityQuery());
	return (
		<Page title="Activity" description="Everything done in admin, by whom and when. It can’t be changed or deleted.">
			<QueryState
				query={{ ...query, data: query.data?.pages.flatMap((page) => page.activity) }}
				isEmpty={(entries) => entries.isEmpty()}
				empty={<p className="py-6 text-muted-foreground">Nothing’s been done in admin yet.</p>}
			>
				{(entries) => (
					<div className="flex flex-col gap-4">
						<Card>
							<CardContent>
								<ul className="flex flex-col divide-y">
									{entries.map((entry) => (
										<li key={entry.id} className="py-3 first:pt-0 last:pb-0">
											<ActivityItem entry={entry} />
										</li>
									))}
								</ul>
							</CardContent>
						</Card>
						{query.hasNextPage && (
							<Button
								variant="outline"
								className="self-center"
								onClick={() => void query.fetchNextPage()}
								disabled={query.isFetchingNextPage}
							>
								{query.isFetchingNextPage ? 'Loading…' : 'Load more'}
							</Button>
						)}
					</div>
				)}
			</QueryState>
		</Page>
	);
}
