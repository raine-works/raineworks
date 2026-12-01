/**
 * The site's announcement as a bar (`@raineworks/tools/announcement`): its text, its link, a way to dismiss it, and an
 * edge in its tone's colour (a status: never the brand's). The site floats it over the bottom of the page
 * (`floating`), so it never moves what's already there when it arrives; admin shows it in place, as a preview.
 *
 * @module blocks/announcement
 */

import type { Announcement, AnnouncementTone } from '@raineworks/tools/announcement';
import { cn } from '@raineworks/ui/lib/utils';
import { ArrowRightIcon, XIcon } from 'lucide-react';

const TONE_EDGES: Record<AnnouncementTone, string> = {
	info: 'border-l-info',
	success: 'border-l-success',
	warning: 'border-l-warning',
};

/** Whether `href` leaves the site (opened in a new tab, saying so). */
const isExternal = (href: string) => !href.startsWith('/');

export function AnnouncementBar({
	announcement,
	floating = false,
	onDismiss,
	className,
}: {
	announcement: Announcement;
	/** Over the bottom of the page, clear of a phone's home indicator. */
	floating?: boolean;
	/** Shows the dismiss button. */
	onDismiss?: () => void;
	className?: string;
}) {
	const { text, tone, href, linkText } = announcement;
	const bar = (
		<div
			className={cn(
				'pointer-events-auto flex w-full max-w-xl items-start gap-3 rounded-xl border border-l-4 bg-card px-4 py-3 text-sm text-card-foreground shadow-lg',
				TONE_EDGES[tone],
				!floating && className,
			)}
		>
			<div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-3">
				<p className="min-w-0 text-pretty break-words">{text}</p>
				{href && (
					<a
						href={href}
						{...(isExternal(href) ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
						className="inline-flex shrink-0 items-center gap-1 self-start font-medium underline-offset-4 hover:underline"
					>
						{linkText || 'Read more'}
						<ArrowRightIcon aria-hidden="true" className="size-3.5" />
						{isExternal(href) && <span className="sr-only"> (opens in a new tab)</span>}
					</a>
				)}
			</div>
			{onDismiss && (
				<button
					type="button"
					onClick={onDismiss}
					aria-label="Dismiss the announcement"
					className="-m-1.5 inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
				>
					<XIcon className="size-4" />
				</button>
			)}
		</div>
	);
	if (!floating) return bar;
	return (
		<aside
			aria-label="Announcement"
			className={cn(
				'pointer-events-none fixed inset-x-0 bottom-0 z-50 flex justify-center px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]',
				className,
			)}
		>
			{bar}
		</aside>
	);
}
