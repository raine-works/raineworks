/**
 * The site's announcement as a banner (`@raineworks/tools/announcement`): a strip the full width of the page, attached
 * under the header, tinted in its tone's colour (a status: never the brand's), with its icon, its text, its link and a
 * way to dismiss it. Its content lines up with the page's (`max-w-5xl`, the same gutters). Admin shows the same banner,
 * framed, as its preview.
 *
 * @module blocks/announcement
 */

import type { Announcement, AnnouncementTone } from '@raineworks/tools/announcement';
import { cn } from '@raineworks/ui/lib/utils';
import { ArrowRightIcon, CircleCheckIcon, InfoIcon, type LucideIcon, TriangleAlertIcon, XIcon } from 'lucide-react';

/** Each tone's tint, its edges and its icon's colour. */
const TONE_STYLES: Record<AnnouncementTone, string> = {
	info: 'bg-info/10 border-info/30 [--tone:var(--info)]',
	success: 'bg-success/10 border-success/30 [--tone:var(--success)]',
	warning: 'bg-warning/10 border-warning/30 [--tone:var(--warning)]',
};

const TONE_ICONS: Record<AnnouncementTone, LucideIcon> = {
	info: InfoIcon,
	success: CircleCheckIcon,
	warning: TriangleAlertIcon,
};

/** Whether `href` leaves the site (opened in a new tab, saying so). */
const isExternal = (href: string) => !href.startsWith('/');

export function AnnouncementBar({
	announcement,
	onDismiss,
	className,
}: {
	announcement: Announcement;
	/** Shows the dismiss button. */
	onDismiss?: () => void;
	className?: string;
}) {
	const { text, tone, href, linkText } = announcement;
	const Icon = TONE_ICONS[tone];
	return (
		<aside
			aria-label="Announcement"
			className={cn('relative w-full border-b text-sm text-foreground', TONE_STYLES[tone], className)}
		>
			{/* A line of the tone along its top, so it reads as part of the header it hangs from. */}
			<div aria-hidden="true" className="absolute inset-x-0 top-0 h-0.5 bg-(--tone) opacity-70" />
			<div className="mx-auto flex w-full max-w-5xl items-start gap-3 px-4 py-2.5 md:items-center md:px-8">
				<Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-(--tone) md:mt-0" />
				<div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:flex-wrap sm:items-baseline sm:gap-x-3">
					<p className="min-w-0 font-medium text-pretty break-words">{text}</p>
					{href && (
						<a
							href={href}
							{...(isExternal(href) ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
							className="group inline-flex shrink-0 items-center gap-1 self-start rounded-sm text-muted-foreground underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
						>
							{linkText || 'Read more'}
							<ArrowRightIcon
								aria-hidden="true"
								className="size-3.5 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
							/>
							{isExternal(href) && <span className="sr-only"> (opens in a new tab)</span>}
						</a>
					)}
				</div>
				{onDismiss && (
					<button
						type="button"
						onClick={onDismiss}
						aria-label="Dismiss the announcement"
						className="-my-2.5 -mr-2.5 inline-flex size-10 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-foreground/5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring md:-my-1.5 md:-mr-1.5 md:size-8"
					>
						<XIcon className="size-4" />
					</button>
				)}
			</div>
		</aside>
	);
}
