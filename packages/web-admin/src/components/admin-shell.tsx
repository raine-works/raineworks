/**
 * Admin's frame: the header (the mark, who's signed in, the theme, signing out), its navigation, and the page. Who's
 * signed in is asked of the server in the browser (`GET /api/auth/session`), never prerendered: until it answers every
 * page is the frame with a placeholder, the same on the server and at hydration. Someone not signed in gets the way to
 * sign in, back to the page they asked for. The sign-in page is the frame alone.
 *
 * Used on phones too: the navigation is a row that scrolls sideways on its own, never the page.
 *
 * @module components/admin-shell
 */

import { zoneHref } from '@raineworks/tools/zones';
import { AppMark } from '@raineworks/ui/blocks/brand';
import { LoadingState } from '@raineworks/ui/blocks/query-state';
import { ThemeToggle } from '@raineworks/ui/blocks/theme-toggle';
import { Button } from '@raineworks/ui/components/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@raineworks/ui/components/card';
import { api, ApiError, errorMessage, queryClient } from '@raineworks/ui/lib/api';
import { cn } from '@raineworks/ui/lib/utils';
import { call, overviewQuery, sessionQuery, signInHref } from '@raineworks/web-admin/lib/admin';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useRouter, useRouterState } from '@tanstack/react-router';
import { ExternalLinkIcon, LogInIcon, LogOutIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';

/** Admin's pages, in the navigation's order. */
const NAV = [
	{ to: '/', label: 'Dashboard', exact: true },
	{ to: '/messages', label: 'Messages', exact: false },
	{ to: '/announcement', label: 'Announcement', exact: false },
	{ to: '/activity', label: 'Activity', exact: false },
	{ to: '/status', label: 'Status', exact: false },
] as const;

/** The navigation: a row of links, the current one marked; the messages' with how many are new. */
function AdminNav() {
	const overview = useQuery(overviewQuery());
	const fresh = overview.data?.messages.new ?? 0;
	return (
		<nav aria-label="Admin" className="-mx-4 overflow-x-auto overscroll-x-contain px-4 md:mx-0 md:px-0">
			<ul className="flex min-w-max items-center gap-1">
				{NAV.map((item) => (
					<li key={item.to}>
						<Link
							to={item.to}
							activeOptions={{ exact: item.exact, includeSearch: false }}
							activeProps={{ className: 'bg-accent text-foreground', 'aria-current': 'page' }}
							inactiveProps={{ className: 'text-muted-foreground' }}
							className="inline-flex min-h-10 items-center gap-2 rounded-md px-3 text-sm font-medium transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring md:min-h-9"
						>
							{item.label}
							{item.to === '/messages' && fresh > 0 && (
								<span className="rounded-full bg-foreground px-1.5 text-[11px] leading-5 font-semibold text-background tabular-nums">
									<span className="sr-only">, </span>
									{fresh}
									<span className="sr-only"> new</span>
								</span>
							)}
						</Link>
					</li>
				))}
			</ul>
		</nav>
	);
}

/** Who's signed in, and signing out. */
function SignedIn({ email }: { email: string }) {
	const signOut = useMutation({
		mutationFn: () => call(api.api.auth['sign-out'].$post()),
		onSuccess: () => {
			// Nothing of admin's is kept for whoever uses this browser next.
			queryClient.removeQueries({ queryKey: ['admin'] });
			void queryClient.invalidateQueries({ queryKey: ['admin', 'session'] });
		},
		onError: (error) => toast.error(errorMessage(error)),
	});
	return (
		<div className="flex min-w-0 items-center gap-2">
			<span className="hidden truncate text-sm text-muted-foreground sm:inline" title={email}>
				{email}
			</span>
			<Button variant="ghost" size="sm" onClick={() => signOut.mutate()} disabled={signOut.isPending}>
				<LogOutIcon />
				Sign out
			</Button>
		</div>
	);
}

/** For someone not signed in: what admin is, and the way in, back to the page they asked for. */
function SignInPrompt() {
	const router = useRouter();
	const { pathname, search } = router.history.location;
	return (
		<div className="mx-auto flex max-w-md flex-col py-10">
			<Card>
				<CardHeader>
					<CardTitle>
						<h1 className="text-xl">Sign in to admin</h1>
					</CardTitle>
					<CardDescription>Messages, the announcement and the site’s status, for the raineworks team.</CardDescription>
				</CardHeader>
				<CardContent>
					<Button asChild className="w-full">
						<a href={signInHref(`${pathname}${search}`)}>
							<LogInIcon />
							Sign in with Google Workspace
						</a>
					</Button>
				</CardContent>
			</Card>
		</div>
	);
}

/** The frame around every admin page; see the module. */
export function AdminShell({ children }: { children: ReactNode }) {
	const session = useQuery(sessionQuery());
	const onSignInPage = useRouterState({ select: (state) => state.matches.at(-1)?.routeId === '/sign-in' });
	const signedOut = session.error instanceof ApiError && session.error.status === 401;
	let main: ReactNode;
	if (onSignInPage) main = children;
	else if (session.data) main = children;
	else if (signedOut) main = <SignInPrompt />;
	else if (session.error) main = <p className="py-10 text-muted-foreground">{errorMessage(session.error)}</p>;
	else main = <LoadingState kind="detail" />;
	return (
		<div className="flex min-h-screen flex-col">
			<header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur-md">
				<div className="mx-auto flex w-full max-w-5xl flex-col gap-2 px-4 pt-3 md:flex-row md:items-center md:gap-6 md:px-8 md:py-3">
					<div className="flex items-center gap-3">
						<Link
							to="/"
							aria-label="raineworks admin, dashboard"
							className="-mx-1 flex items-center gap-2 rounded-md px-1 py-1 outline-none focus-visible:ring-2 focus-visible:ring-ring"
						>
							<AppMark gradient strokeWidth={4} className="size-6" />
							<span className="font-mono text-xs tracking-widest text-muted-foreground uppercase">Admin</span>
						</Link>
						<div className="ml-auto flex items-center gap-1 md:hidden">
							{session.data && <SignedIn email={session.data.email} />}
							<ThemeToggle />
						</div>
					</div>
					<div className={cn('pb-2 md:pb-0', !session.data && 'hidden')}>{session.data && <AdminNav />}</div>
					<div className="ml-auto hidden items-center gap-1 md:flex">
						{session.data && <SignedIn email={session.data.email} />}
						<a
							href={zoneHref('marketing')}
							className="inline-flex h-9 items-center gap-1.5 rounded-md px-2 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
						>
							Site
							<ExternalLinkIcon className="size-3.5" />
						</a>
						<ThemeToggle />
					</div>
				</div>
			</header>
			<main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-8 pb-16 md:px-8 md:pt-10">{main}</main>
		</div>
	);
}
