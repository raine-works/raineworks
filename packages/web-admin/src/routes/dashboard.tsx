/**
 * Admin's home (`/admin`): what needs looking at. How many messages are new and came in this week, the announcement
 * on the site, and what admin did last.
 *
 * @module routes/dashboard
 */

import { Page } from '@raineworks/ui/blocks/page';
import { QueryState } from '@raineworks/ui/blocks/query-state';
import { Button } from '@raineworks/ui/components/button';
import { Card, CardContent, CardHeader, CardTitle } from '@raineworks/ui/components/card';
import { ActivityItem } from '@raineworks/web-admin/components/activity-item';
import { overviewQuery } from '@raineworks/web-admin/lib/admin';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowRightIcon } from 'lucide-react';

/** One number, what it counts, and where to see them. */
function Stat({
	label,
	value,
	to,
	search,
}: {
	label: string;
	value: number;
	to: '/messages';
	search?: { status?: 'new' | 'archived' };
}) {
	return (
		<Link
			to={to}
			search={search ?? {}}
			className="flex flex-col gap-1 rounded-xl border bg-card px-5 py-4 transition-[border-color,box-shadow] outline-none hover:border-foreground/20 hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring"
		>
			<span className="text-sm text-muted-foreground">{label}</span>
			<span className="text-3xl font-semibold tracking-tight tabular-nums">{value.toLocaleString('en')}</span>
		</Link>
	);
}

export function DashboardPage() {
	const overview = useQuery(overviewQuery());
	return (
		<Page title="Dashboard" description="What needs looking at on raineworks.com.">
			<QueryState query={overview} loading="detail">
				{(data) => (
					<div className="flex flex-col gap-6">
						<ul className="grid gap-4 sm:grid-cols-3">
							<li>
								<Stat label="New messages" value={data.messages.new} to="/messages" search={{ status: 'new' }} />
							</li>
							<li>
								<Stat label="This week" value={data.messages.thisWeek} to="/messages" />
							</li>
							<li>
								<Stat label="Archived" value={data.messages.archived} to="/messages" search={{ status: 'archived' }} />
							</li>
						</ul>
						<div className="grid items-start gap-4 lg:grid-cols-2">
							<Card>
								<CardHeader className="flex items-center justify-between gap-3">
									<CardTitle>
										<h2>Announcement</h2>
									</CardTitle>
									<Button asChild variant="outline" size="sm">
										<Link to="/announcement">{data.announcement ? 'Change' : 'Set one'}</Link>
									</Button>
								</CardHeader>
								<CardContent>
									{data.announcement ? (
										<p className="text-pretty">{data.announcement.text}</p>
									) : (
										<p className="text-muted-foreground">None: the site shows no notice.</p>
									)}
								</CardContent>
							</Card>
							<Card>
								<CardHeader className="flex items-center justify-between gap-3">
									<CardTitle>
										<h2>Latest activity</h2>
									</CardTitle>
									<Link
										to="/activity"
										className="inline-flex items-center gap-1 item-link text-sm text-muted-foreground"
									>
										All
										<ArrowRightIcon className="size-3.5" />
									</Link>
								</CardHeader>
								<CardContent>
									{data.activity.isEmpty() ? (
										<p className="text-muted-foreground">Nothing yet.</p>
									) : (
										<ul className="flex flex-col divide-y">
											{data.activity.map((entry) => (
												<li key={entry.id} className="py-2.5 first:pt-0 last:pb-0">
													<ActivityItem entry={entry} />
												</li>
											))}
										</ul>
									)}
								</CardContent>
							</Card>
						</div>
					</div>
				)}
			</QueryState>
		</Page>
	);
}
