/**
 * The way into admin, shown on the sign-in page (`routes/sign-in`) and to anyone not signed in on any other page
 * (`components/admin-shell`): the mark large in the accent over a soft glow of it, what admin is, why the last try
 * didn't work (if it didn't), the one button that signs in, and who may.
 *
 * @module components/sign-in-panel
 */

import { zoneHref } from '@raineworks/tools/zones';
import { AppMark } from '@raineworks/ui/blocks/brand';
import { Button } from '@raineworks/ui/components/button';
import { ArrowLeftIcon, LogInIcon, ShieldCheckIcon } from 'lucide-react';
import type { ReactNode } from 'react';

export function SignInPanel({
	message,
	action,
}: {
	/** Why signing in didn't work, or `null`. */
	message?: string | null;
	/** What the panel offers: signing in, or the dashboard for someone already signed in. */
	action: ReactNode;
}) {
	return (
		<div className="relative isolate flex min-h-[calc(100dvh-12rem)] items-center justify-center py-6">
			{/* A faint grid fading out from the middle, and the accent's glow behind the card. */}
			<div
				aria-hidden="true"
				className="absolute inset-x-[-1rem] inset-y-0 -z-10 bg-[linear-gradient(to_right,var(--border)_1px,transparent_1px),linear-gradient(to_bottom,var(--border)_1px,transparent_1px)] [mask-image:radial-gradient(closest-side,#000,transparent)] bg-size-[2.5rem_2.5rem] opacity-60 md:inset-x-[-2rem]"
			/>
			<div
				aria-hidden="true"
				className="absolute top-1/2 left-1/2 -z-10 size-80 -translate-1/2 gradient-glow opacity-50"
			/>

			<div className="gradient-border relative w-full max-w-sm rounded-2xl border border-transparent bg-card/85 px-6 pt-8 pb-6 shadow-xl backdrop-blur-sm [--gradient-border-rest:70%] sm:px-8">
				<div className="relative flex flex-col items-center gap-6 text-center">
					<div className="relative">
						<div aria-hidden="true" className="absolute inset-0 scale-150 gradient-glow opacity-70" />
						<div className="relative flex size-16 items-center justify-center rounded-2xl border bg-background shadow-sm">
							<AppMark gradient strokeWidth={3} className="size-9" />
						</div>
					</div>

					<div className="flex flex-col gap-2">
						<p className="text-gradient font-mono text-[11px] tracking-[0.25em] uppercase">raineworks admin</p>
						<h1 className="text-2xl font-semibold tracking-tight text-balance">Welcome back</h1>
						<p className="text-sm text-pretty text-muted-foreground">
							Messages, the announcement and the site’s status, for the raineworks team.
						</p>
					</div>

					{message && (
						<p
							role="alert"
							className="w-full rounded-lg border border-l-4 border-l-destructive bg-destructive/5 px-3 py-2 text-left text-sm text-pretty"
						>
							{message}
						</p>
					)}

					<div className="w-full">{action}</div>

					<div className="flex w-full flex-col items-center gap-3 border-t pt-5 text-xs text-muted-foreground">
						<p className="inline-flex items-center gap-1.5">
							<ShieldCheckIcon aria-hidden="true" className="size-3.5" />
							The raineworks team’s accounts only, through single sign-on
						</p>
						<a
							href={zoneHref('marketing')}
							className="inline-flex items-center gap-1 rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
						>
							<ArrowLeftIcon aria-hidden="true" className="size-3.5" />
							Back to the site
						</a>
					</div>
				</div>
			</div>
		</div>
	);
}

/** The button that signs in with Google Workspace, at `href` (`signInHref`, which says where to come back to). */
export function SignInButton({ href }: { href: string }) {
	return (
		<Button asChild size="lg" className="w-full">
			<a href={href}>
				<LogInIcon />
				Sign in with Google Workspace
			</a>
		</Button>
	);
}
