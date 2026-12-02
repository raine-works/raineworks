/**
 * A project's page, `/projects/<slug>`: what it is in detail (`content/project-pages`), its highlights, getting started
 * and how it works, beside what GitHub says about it now (its stars and what it's built with, live from
 * `GET /api/projects`, never prerendered), and on to the next project. Only projects in `content/projects` have one;
 * the router sends any other slug to the 404.
 *
 * @module routes/project
 */

import { isDocsProject } from '@raineworks/tools/docs';
import { Page } from '@raineworks/ui/blocks/page';
import { Badge } from '@raineworks/ui/components/badge';
import { Button } from '@raineworks/ui/components/button';
import { Card, CardContent, CardHeader, CardTitle } from '@raineworks/ui/components/card';
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from '@raineworks/ui/components/dialog';
import { Skeleton } from '@raineworks/ui/components/skeleton';
import { cn } from '@raineworks/ui/lib/utils';
import { GitHubIcon, HomeAssistantIcon } from '@raineworks/web-marketing/components/brand-icons';
import { projectsQuery, StarCount } from '@raineworks/web-marketing/components/project-card';
import { screenshotLayout } from '@raineworks/web-marketing/components/screenshot-layout';
import { profile } from '@raineworks/web-marketing/content/profile';
import { projectPages, type ProjectSection } from '@raineworks/web-marketing/content/project-pages';
import {
	marketplaceUrl,
	type ProjectEntry,
	projects,
	repoFileUrl,
	type Screenshot,
} from '@raineworks/web-marketing/content/projects';
import { useQuery } from '@tanstack/react-query';
import { getRouteApi, Link } from '@tanstack/react-router';
import {
	ArrowLeftIcon,
	ArrowRightIcon,
	ArrowUpRightIcon,
	BookOpenIcon,
	ChevronLeftIcon,
	ChevronRightIcon,
	ShieldIcon,
} from 'lucide-react';
import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from 'react';
import '@raineworks/tools/prototypes';

const route = getRouteApi('/projects/$slug');

/** Whose repositories: the GitHub profile's last segment. */
const GITHUB_OWNER = new URL(profile.contact.github).pathname.slice(1);

/** A heading for one of the page's parts, the same size throughout. */
function SectionTitle({ id, children }: { id: string; children: string }) {
	return (
		<h2 id={id} className="text-xl font-semibold tracking-tight">
			{children}
		</h2>
	);
}

/** One of the page's sections: its paragraphs, then its points, each marked with a dot of the accent. */
function Section({ section, index }: { section: ProjectSection; index: number }) {
	const id = `section-${index}`;
	return (
		<section aria-labelledby={id} className="flex flex-col gap-3">
			<SectionTitle id={id}>{section.heading}</SectionTitle>
			{section.body.map((paragraph) => (
				<p key={paragraph} className="leading-relaxed text-pretty text-muted-foreground">
					{paragraph}
				</p>
			))}
			{section.points && (
				<ul className="flex flex-col gap-2.5 pt-1">
					{section.points.map((point) => (
						<li key={point} className="flex gap-3 leading-relaxed text-pretty">
							<span aria-hidden="true" className="mt-[0.6rem] size-1.5 shrink-0 rounded-full gradient-fill" />
							<span className="min-w-0">{point}</span>
						</li>
					))}
				</ul>
			)}
		</section>
	);
}

/** What GitHub says about it now: the repository, its stars and what it's built with. Live, so placeholders first. */
function AtAGlance({ project }: { project: ProjectEntry }) {
	const { data } = useQuery(projectsQuery());
	const live = data?.find((entry) => entry.name === project.repo);
	const href = live?.href ?? `${profile.contact.github}/${project.repo}`;
	return (
		<Card className="gap-4 lg:sticky lg:top-24">
			<CardHeader className="flex items-center justify-between gap-3">
				<CardTitle className="text-sm font-medium text-muted-foreground">On GitHub</CardTitle>
				{live ? <StarCount count={live.stars} /> : <Skeleton className="h-5 w-12" />}
			</CardHeader>
			<CardContent className="flex flex-col gap-4">
				<a
					href={href}
					target="_blank"
					rel="noopener noreferrer"
					className="inline-flex min-w-0 items-center gap-2 item-link font-mono text-sm"
				>
					<GitHubIcon className="size-4 shrink-0 text-muted-foreground" />
					<span className="truncate">
						{GITHUB_OWNER}/{project.repo}
					</span>
					<ArrowUpRightIcon aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
				</a>
				<div className="flex flex-col gap-2">
					<p className="font-mono text-[11px] tracking-widest text-muted-foreground uppercase">Built with</p>
					{live ? (
						<ul className="flex flex-wrap gap-1.5" aria-label="Built with">
							{live.stack.map((tech) => (
								<li key={tech}>
									<Badge variant="outline" className="font-mono text-[11px] font-normal text-muted-foreground">
										{tech}
									</Badge>
								</li>
							))}
						</ul>
					) : (
						<div className="flex flex-wrap gap-1.5" aria-hidden="true">
							<Skeleton className="h-5 w-14" />
							<Skeleton className="h-5 w-20" />
							<Skeleton className="h-5 w-16" />
						</div>
					)}
				</div>
				{project.homeAssistant && (
					<Button asChild variant="outline" className="w-full">
						<a href={marketplaceUrl(project)} target="_blank" rel="noopener noreferrer">
							<HomeAssistantIcon />
							Add to Home Assistant
						</a>
					</Button>
				)}
				{isDocsProject(project.slug) && (
					<Button asChild variant="outline" className="w-full">
						<Link to="/projects/$slug/docs" params={{ slug: project.slug }}>
							<BookOpenIcon />
							Read the documentation
						</Link>
					</Button>
				)}
				<Button asChild className="w-full">
					<a href={href} target="_blank" rel="noopener noreferrer">
						<GitHubIcon />
						View the source
					</a>
				</Button>
				{project.privacyPolicy && isDocsProject(project.slug) && (
					<Link
						to="/projects/$slug/docs/$"
						params={(previous) => ({ ...previous, slug: project.slug, _splat: project.privacyPolicy })}
						className="inline-flex items-center gap-1.5 self-start item-link text-sm text-muted-foreground"
					>
						<ShieldIcon className="size-4" />
						Privacy policy
					</Link>
				)}
				{project.disclaimer && (
					<p className="border-t pt-4 text-xs leading-relaxed text-pretty text-muted-foreground">
						{project.disclaimer}
					</p>
				)}
			</CardContent>
		</Card>
	);
}

/** How long the strip stays still before the shot it rests on counts as the current one, in ms. */
const SETTLE_MS = 120;

/** Which slide `strip` rests on: its scroll over one slide's width. */
const slideAt = (strip: HTMLElement) => Math.round(strip.scrollLeft / strip.clientWidth);

/**
 * The screenshots full size in a large dialog (the whole screen, less a margin; all of it on a phone), as a strip
 * that snaps a shot at a time: swiped on a phone or a trackpad, or stepped with the arrows over the image or the
 * arrow keys (both go round from the last to the first), the strip and `index` following each other
 * ({@link ScreenshotStrip}).
 */
function ScreenshotViewer({
	project,
	index,
	onIndexChange,
}: {
	project: ProjectEntry;
	index: number | null;
	onIndexChange: (index: number | null) => void;
}) {
	const shots = project.screenshots ?? [];
	const shot = index === null ? undefined : shots[index];
	const step = (by: number) => {
		if (index !== null) onIndexChange((index + by + shots.length) % shots.length);
	};
	const several = shots.length > 1;
	return (
		<Dialog open={shot !== undefined} onOpenChange={(open) => !open && onIndexChange(null)}>
			<DialogContent
				size="xl"
				onKeyDown={(event) => {
					if (event.key === 'ArrowLeft') step(-1);
					if (event.key === 'ArrowRight') step(1);
				}}
			>
				<DialogHeader>
					<DialogTitle>{project.title}</DialogTitle>
					<DialogDescription>{shot?.alt}</DialogDescription>
				</DialogHeader>
				<DialogBody
					className="relative overflow-hidden bg-muted/30 p-0 sm:p-0"
					contentClassName="h-full grid-rows-[minmax(0,1fr)]"
				>
					<ScreenshotStrip project={project} index={index} onIndexChange={onIndexChange} />
					{several && (
						<>
							<ViewerArrow side="left" onClick={() => step(-1)} />
							<ViewerArrow side="right" onClick={() => step(1)} />
							<p
								aria-live="polite"
								className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border bg-background/80 px-3 py-1 text-xs text-muted-foreground tabular-nums shadow-sm backdrop-blur-md"
							>
								{(index ?? 0) + 1} of {shots.length}
							</p>
						</>
					)}
				</DialogBody>
			</DialogContent>
		</Dialog>
	);
}

/**
 * The viewer's strip of shots, mounted with the dialog's content. It's placed on the chosen shot once, at once, before
 * it's seen; after that a step glides it to the new shot, and a swipe sets the index once it has settled. Closing
 * (`index` back to `null`) or unmounting cancels a settle still waiting, so a swipe can't reopen the viewer.
 */
function ScreenshotStrip({
	project,
	index,
	onIndexChange,
}: {
	project: ProjectEntry;
	index: number | null;
	onIndexChange: (index: number) => void;
}) {
	const shots = project.screenshots ?? [];
	const strip = useRef<HTMLDivElement | null>(null);
	const placed = useRef(false);
	const settle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

	useLayoutEffect(() => {
		const element = strip.current;
		if (!element) return;
		if (index === null) {
			clearTimeout(settle.current);
			return;
		}
		if (!placed.current) {
			element.scrollLeft = index * element.clientWidth;
			placed.current = true;
		} else if (slideAt(element) !== index) {
			// A step (an arrow, a key); a swipe that set the index is already there.
			element.scrollTo({ left: index * element.clientWidth, behavior: 'smooth' });
		}
	}, [index]);

	useEffect(() => () => clearTimeout(settle.current), []);

	return (
		<div
			ref={strip}
			aria-roledescription="carousel"
			aria-label="Screenshots"
			onScroll={(event) => {
				const element = event.currentTarget;
				clearTimeout(settle.current);
				if (index === null) return;
				settle.current = setTimeout(() => {
					const resting = slideAt(element);
					if (resting !== index && shots[resting]) onIndexChange(resting);
				}, SETTLE_MS);
			}}
			className="flex h-full touch-pan-x snap-x snap-mandatory [scrollbar-width:none] overflow-x-auto overflow-y-hidden overscroll-x-contain [&::-webkit-scrollbar]:hidden"
		>
			{shots.map((item, position) => (
				<div
					key={item.path}
					role="group"
					aria-roledescription="slide"
					aria-label={`${position + 1} of ${shots.length}`}
					aria-hidden={position !== index}
					className="flex h-full w-full shrink-0 snap-center snap-always items-center justify-center p-2 sm:p-4"
				>
					<img
						src={repoFileUrl(project, item.path)}
						alt={item.alt}
						decoding="async"
						draggable={false}
						className="max-h-full max-w-full object-contain select-none"
					/>
				</div>
			))}
		</div>
	);
}

/** A round arrow over one side of the viewer's image: the shot before, or the one after. */
function ViewerArrow({ side, onClick }: { side: 'left' | 'right'; onClick: () => void }) {
	const Icon = side === 'left' ? ChevronLeftIcon : ChevronRightIcon;
	return (
		<button
			type="button"
			onClick={onClick}
			aria-label={side === 'left' ? 'Previous screenshot' : 'Next screenshot'}
			className={cn(
				'absolute top-1/2 inline-flex size-10 -translate-y-1/2 items-center justify-center rounded-full border bg-background/80 text-foreground shadow-md backdrop-blur-md transition-[background-color,scale] outline-none hover:bg-background focus-visible:ring-2 focus-visible:ring-ring active:scale-95 motion-reduce:transition-none sm:size-11',
				side === 'left' ? 'left-3 sm:left-5' : 'right-3 sm:right-5',
			)}
		>
			<Icon className="size-5" />
		</button>
	);
}

/** One screenshot as a button that opens it large, its space reserved at its own shape before it loads. */
function ScreenshotButton({
	project,
	shot,
	onOpen,
	className,
	style,
}: {
	project: ProjectEntry;
	shot: Screenshot;
	onOpen: () => void;
	className?: string;
	style?: CSSProperties;
}) {
	return (
		<button
			type="button"
			onClick={onOpen}
			aria-label={`View larger: ${shot.alt}`}
			style={{ aspectRatio: `${shot.width} / ${shot.height}`, ...style }}
			className={cn(
				'block cursor-zoom-in overflow-hidden rounded-xl border bg-muted/40 transition-[border-color,box-shadow] outline-none hover:border-foreground/20 hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring',
				className,
			)}
		>
			<img
				src={repoFileUrl(project, shot.path)}
				alt=""
				width={shot.width}
				height={shot.height}
				loading="lazy"
				decoding="async"
				className="size-full object-cover"
			/>
		</button>
	);
}

/**
 * Screenshots from the repository; each opens large in a dialog. The first leads, full width, when it's wide. The rest
 * share a row whose items grow by their shapes (`flex-grow` is each one's width over its height), so a phone's tall
 * shot and a desktop's wide ones stand the same height with nothing left empty, the row no wider than keeps them
 * within the screen's height (`components/screenshot-layout`). Where they don't all fit at a readable height
 * (`--row-h`, smaller on a phone) they wrap, a justified gallery: each line fills the width, its shots the same height,
 * and none grows past twice that height (a shot left alone on the last line). Nothing scrolls sideways.
 */
function Screenshots({ project }: { project: ProjectEntry }) {
	const [open, setOpen] = useState<number | null>(null);
	const { hero, row, rowOffset, rowMaxWidth } = screenshotLayout(project.screenshots ?? []);
	if (!hero && row.isEmpty()) return null;
	return (
		<section aria-labelledby="screenshots" className="flex min-w-0 flex-col gap-3">
			<SectionTitle id="screenshots">Screenshots</SectionTitle>
			{hero && <ScreenshotButton project={project} shot={hero} onOpen={() => setOpen(0)} className="w-full" />}
			{!row.isEmpty() && (
				<ul
					aria-label="More screenshots"
					style={{ '--row-max': rowMaxWidth } as CSSProperties}
					className="flex max-w-(--row-max) flex-wrap gap-3 [--row-h:8rem] sm:[--row-h:12rem] lg:[--row-h:16rem]"
				>
					{row.map((shot, index) => (
						<li
							key={shot.path}
							style={{ '--ratio': shot.width / shot.height } as CSSProperties}
							className="max-w-[calc(var(--ratio)*var(--row-h)*2)] min-w-0 grow-(--ratio) basis-[calc(var(--ratio)*var(--row-h))]"
						>
							<ScreenshotButton
								project={project}
								shot={shot}
								onOpen={() => setOpen(index + rowOffset)}
								className="w-full"
							/>
						</li>
					))}
				</ul>
			)}
			<ScreenshotViewer project={project} index={open} onIndexChange={setOpen} />
		</section>
	);
}

/** The project's logo from its repository, beside the title. */
function ProjectLogo({ project }: { project: ProjectEntry }) {
	if (!project.logo) return null;
	return (
		<img
			src={repoFileUrl(project, project.logo)}
			alt=""
			width={56}
			height={56}
			className="size-12 shrink-0 rounded-xl md:size-14"
		/>
	);
}

/** The next project, round to the first: the page goes on rather than ending. */
function NextProject({ project }: { project: ProjectEntry }) {
	const index = projects.findIndex((entry) => entry.slug === project.slug);
	const next = projects[(index + 1) % projects.length];
	if (!next || next.slug === project.slug) return null;
	return (
		<nav aria-label="More projects" className="flex flex-col gap-3 border-t pt-8 sm:flex-row sm:items-center">
			<Link
				to="/projects"
				className="inline-flex items-center gap-1.5 item-link text-sm font-medium text-muted-foreground"
			>
				<ArrowLeftIcon className="size-4" />
				All projects
			</Link>
			<Link
				to="/projects/$slug"
				params={{ slug: next.slug }}
				className="group flex min-w-0 flex-col gap-1 rounded-xl border bg-card px-5 py-4 transition-[border-color,box-shadow] outline-none hover:border-foreground/20 hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring sm:ml-auto sm:max-w-sm sm:text-right"
			>
				<span className="font-mono text-[11px] tracking-widest text-muted-foreground uppercase">Next project</span>
				<span className="inline-flex items-center gap-1.5 font-medium sm:justify-end">
					<span className="truncate">{next.title}</span>
					<ArrowRightIcon
						aria-hidden="true"
						className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground motion-reduce:transition-none"
					/>
				</span>
			</Link>
		</nav>
	);
}

export function ProjectPage() {
	const { project } = route.useLoaderData();
	const page = projectPages[project.slug];
	return (
		<div className="flex flex-col gap-10 md:gap-14">
			<Link
				to="/projects"
				className="-mb-5 inline-flex items-center gap-1.5 self-start item-link text-sm font-medium text-muted-foreground md:-mb-9"
			>
				<ArrowLeftIcon className="size-4" />
				Projects
			</Link>
			<Page
				title={project.title}
				icon={<ProjectLogo project={project} />}
				description={project.summary}
				className="[&>header]:max-w-3xl"
			>
				<div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-12">
					<div className="flex min-w-0 flex-col gap-10 md:gap-12">
						{page && (
							<>
								<section aria-label="Overview" className="flex max-w-2xl flex-col gap-4">
									{page.overview.map((paragraph, index) => (
										<p
											key={paragraph}
											className={
												index === 0
													? 'text-lg leading-relaxed text-pretty'
													: 'leading-relaxed text-pretty text-muted-foreground'
											}
										>
											{paragraph}
										</p>
									))}
								</section>

								<section aria-labelledby="highlights" className="flex flex-col gap-4">
									<SectionTitle id="highlights">Highlights</SectionTitle>
									<ul className="grid gap-3 sm:grid-cols-2">
										{page.highlights.map((highlight) => (
											<li
												key={highlight.title}
												className="flex flex-col gap-1.5 rounded-xl border bg-card px-4 py-4 sm:px-5"
											>
												<h3 className="flex items-center gap-2.5 font-medium">
													<span
														aria-hidden="true"
														className="h-3.5 w-0.5 shrink-0 rounded-full bg-linear-to-b/oklab from-gradient-from to-gradient-to"
													/>
													{highlight.title}
												</h3>
												<p className="text-sm leading-relaxed text-pretty text-muted-foreground">{highlight.text}</p>
											</li>
										))}
									</ul>
								</section>

								<Screenshots project={project} />

								<div className="flex max-w-2xl flex-col gap-10 md:gap-12">
									{page.sections.map((section, index) => (
										<Section key={section.heading} section={section} index={index} />
									))}
								</div>
							</>
						)}
					</div>
					<aside aria-label="On GitHub">
						<AtAGlance project={project} />
					</aside>
				</div>
			</Page>
			<NextProject project={project} />
		</div>
	);
}
