/**
 * What's running (`/admin/status`): each zone's build, the server, the database, what's set up, and the caches, each
 * of which can be cleared so the next request asks GitHub or X again.
 *
 * @module routes/status
 */

import { Page } from '@raineworks/ui/blocks/page';
import { QueryState } from '@raineworks/ui/blocks/query-state';
import { Button } from '@raineworks/ui/components/button';
import { Card, CardContent, CardHeader, CardTitle } from '@raineworks/ui/components/card';
import { api, errorMessage, queryClient } from '@raineworks/ui/lib/api';
import { cn } from '@raineworks/ui/lib/utils';
import { TimeAgo } from '@raineworks/web-admin/components/time-ago';
import { call, statusQuery } from '@raineworks/web-admin/lib/admin';
import { useMutation, useQuery } from '@tanstack/react-query';
import { CheckCircle2Icon, CircleMinusIcon, XCircleIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';

/** A line of a card: what, and how it stands. */
function Row({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5 first:pt-0 last:pb-0">
			<dt className="text-sm text-muted-foreground">{label}</dt>
			<dd className="min-w-0 text-sm break-all">{children}</dd>
		</div>
	);
}

/** Whether something is on: a status, so its colour and an icon and words, never colour alone. */
function State({
	on,
	onLabel,
	offLabel,
	bad = false,
}: {
	on: boolean;
	onLabel: string;
	offLabel: string;
	bad?: boolean;
}) {
	const Icon = on ? CheckCircle2Icon : bad ? XCircleIcon : CircleMinusIcon;
	return (
		<span
			className={cn(
				'inline-flex items-center gap-1.5',
				on ? 'text-success' : bad ? 'text-destructive' : 'text-muted-foreground',
			)}
		>
			<Icon aria-hidden="true" className="size-4" />
			{on ? onLabel : offLabel}
		</span>
	);
}

function ClearCache({ name }: { name: 'projects' | 'docs' | 'articles' }) {
	const clear = useMutation({
		mutationFn: () => call(api.api.admin.caches[':cache'].clear.$post({ param: { cache: name } })),
		onSuccess: () => {
			toast.success(`Cleared the ${name} cache.`);
			void queryClient.invalidateQueries({ queryKey: ['admin', 'activity'] });
		},
		onError: (error) => toast.error(errorMessage(error)),
	});
	return (
		<Button variant="outline" size="sm" onClick={() => clear.mutate()} disabled={clear.isPending}>
			Clear
		</Button>
	);
}

export function StatusPage() {
	const query = useQuery(statusQuery());
	return (
		<Page title="Status" description="What’s running, and what it’s set up with.">
			<QueryState query={query} loading="detail">
				{(status) => (
					<div className="grid items-start gap-4 lg:grid-cols-2">
						<Card>
							<CardHeader>
								<CardTitle>
									<h2>Running</h2>
								</CardTitle>
							</CardHeader>
							<CardContent>
								<dl className="flex flex-col divide-y">
									{status.zones.map((zone) => (
										<Row key={zone.zone} label={`The ${zone.zone} zone`}>
											<span className="font-mono">
												{zone.version ?? 'development'}
												{zone.commit && ` · ${zone.commit.slice(0, 7)}`}
											</span>
										</Row>
									))}
									<Row label="Server">
										{status.server.environment}, up since <TimeAgo iso={status.server.startedAt} />
									</Row>
									<Row label="Database">
										<State
											on={status.database.ok}
											onLabel={`Answering in ${status.database.latencyMs ?? 0} ms`}
											offLabel="Not answering"
											bad
										/>
									</Row>
								</dl>
							</CardContent>
						</Card>
						<Card>
							<CardHeader>
								<CardTitle>
									<h2>Set up</h2>
								</CardTitle>
							</CardHeader>
							<CardContent>
								<dl className="flex flex-col divide-y">
									<Row label="Signing in with SAML">
										<State on={status.integrations.saml} onLabel="Set up" offLabel="Not set up" />
									</Row>
									<Row label="Development sign-in">
										<State on={!status.integrations.devSignIn} onLabel="Off" offLabel="On" bad />
									</Row>
									<Row label="Articles from X">
										<State on={status.integrations.articles} onLabel="On" offLabel="Off (no X token)" />
									</Row>
								</dl>
							</CardContent>
						</Card>
						<Card className="lg:col-span-2">
							<CardHeader>
								<CardTitle>
									<h2>Caches</h2>
								</CardTitle>
							</CardHeader>
							<CardContent>
								<ul className="flex flex-col divide-y">
									{status.caches.map((cache) => (
										<li
											key={cache.name}
											className="flex items-center justify-between gap-4 py-2.5 first:pt-0 last:pb-0"
										>
											<span className="min-w-0 text-sm">
												<span className="font-medium capitalize">{cache.name}</span>
												<span className="block text-muted-foreground">{cache.description}</span>
											</span>
											<ClearCache name={cache.name} />
										</li>
									))}
								</ul>
							</CardContent>
						</Card>
					</div>
				)}
			</QueryState>
		</Page>
	);
}
