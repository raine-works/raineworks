/**
 * The contact form's messages (`/admin/messages`): newest first, a tab per state (`?status=`, every state without one)
 * with how many each has, and more on request. Each opens on a page of its own.
 *
 * @module routes/messages
 */

import { Page } from '@raineworks/ui/blocks/page';
import { QueryState } from '@raineworks/ui/blocks/query-state';
import { Button } from '@raineworks/ui/components/button';
import { cn } from '@raineworks/ui/lib/utils';
import { StatusBadge } from '@raineworks/web-admin/components/status-badge';
import { TimeAgo } from '@raineworks/web-admin/components/time-ago';
import {
	MESSAGE_STATUS_LABELS,
	MESSAGE_STATUSES,
	messagesQuery,
	type MessageStatus,
} from '@raineworks/web-admin/lib/admin';
import { useInfiniteQuery } from '@tanstack/react-query';
import { getRouteApi, Link } from '@tanstack/react-router';
import '@raineworks/tools/prototypes';

const route = getRouteApi('/messages');

/** The tabs: every state, then each, with its count. */
function StatusTabs({ status, counts }: { status: MessageStatus | undefined; counts?: Record<MessageStatus, number> }) {
	const tabs: { value: MessageStatus | undefined; label: string; count?: number }[] = [
		{ value: undefined, label: 'All', count: counts ? counts.new + counts.read + counts.archived : undefined },
		...MESSAGE_STATUSES.map((value) => ({ value, label: MESSAGE_STATUS_LABELS[value], count: counts?.[value] })),
	];
	return (
		<nav aria-label="Messages by state" className="-mx-4 overflow-x-auto overscroll-x-contain px-4 sm:mx-0 sm:px-0">
			<ul className="inline-flex min-w-max gap-1 rounded-lg bg-muted p-1">
				{tabs.map((tab) => {
					const current = tab.value === status;
					return (
						<li key={tab.label}>
							<Link
								to="/messages"
								search={tab.value ? { status: tab.value } : {}}
								aria-current={current ? 'page' : undefined}
								className={cn(
									'inline-flex min-h-9 items-center gap-1.5 rounded-md px-3 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring',
									current ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
								)}
							>
								{tab.label}
								{tab.count !== undefined && (
									<span className="text-xs text-muted-foreground tabular-nums">{tab.count}</span>
								)}
							</Link>
						</li>
					);
				})}
			</ul>
		</nav>
	);
}

export function MessagesPage() {
	const { status } = route.useSearch();
	const query = useInfiniteQuery(messagesQuery(status));
	const counts = query.data?.pages[0]?.counts;
	return (
		<Page title="Messages" description="What people sent through the contact form, on the site and over SSH.">
			<StatusTabs status={status} counts={counts} />
			<QueryState
				query={{ ...query, data: query.data?.pages.flatMap((page) => page.messages) }}
				isEmpty={(messages) => messages.isEmpty()}
				empty={<p className="py-6 text-muted-foreground">No messages here.</p>}
			>
				{(messages) => (
					<div className="flex flex-col gap-4">
						<ul className="flex flex-col gap-3">
							{messages.map((message) => (
								<li key={message.id}>
									<Link
										to="/messages/$id"
										params={{ id: message.id }}
										className="flex min-w-0 flex-col gap-1.5 rounded-xl border bg-card px-4 py-3.5 transition-[border-color,box-shadow] outline-none hover:border-foreground/20 hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring sm:px-5"
									>
										<span className="flex min-w-0 items-center gap-2">
											<span className={cn('min-w-0 truncate', message.status === 'new' && 'font-semibold')}>
												{message.name}
											</span>
											<span className="hidden min-w-0 truncate text-sm text-muted-foreground sm:inline">
												{message.email}
											</span>
											<span className="ml-auto flex shrink-0 items-center gap-2">
												<StatusBadge status={message.status} />
												<TimeAgo iso={message.createdAt} className="text-xs text-muted-foreground" />
											</span>
										</span>
										<span className="line-clamp-2 text-sm text-pretty break-words text-muted-foreground">
											{message.message}
										</span>
									</Link>
								</li>
							))}
						</ul>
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
