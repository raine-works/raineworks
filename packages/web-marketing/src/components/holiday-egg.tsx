/**
 * The site's easter egg: around a holiday, its character beside the logo. A tap makes it hop, throws a little confetti
 * (drawn outside its box, so nothing moves) and says something: the greeting or a countdown first, then a few lines in
 * turn. Nothing on any other day.
 *
 * It's the visitor's own day, so it's worked out in the browser, never prerendered. `?holiday=<id>` shows one on any
 * day (`none` hides them), until the page is loaded again without it.
 *
 * @module components/holiday-egg
 */

import { cn } from '@raineworks/ui/lib/utils';
import {
	type ActiveHoliday,
	activeHoliday,
	type HolidayId,
	previewHoliday,
} from '@raineworks/web-marketing/components/holidays';
import { type CSSProperties, lazy, Suspense, useState, useSyncExternalStore } from 'react';
import { toast } from 'sonner';

const HolidayArt = lazy(() => import('@raineworks/web-marketing/components/holiday-art'));

/** What a tap's confetti is coloured, to go with each character. */
const CONFETTI: Record<HolidayId, readonly string[]> = {
	'new-year': ['#facc15', '#c084fc', '#f472b6', '#38bdf8'],
	valentines: ['#fb7185', '#f472b6', '#e11d48', '#fda4af'],
	'st-patricks': ['#4ade80', '#16a34a', '#facc15', '#86efac'],
	easter: ['#c4b5fd', '#f9a8d4', '#fde047', '#7dd3fc'],
	'mothers-day': ['#f9a8d4', '#fde047', '#f472b6', '#4ade80'],
	'fathers-day': ['#60a5fa', '#1d4ed8', '#a8a29e', '#38bdf8'],
	'independence-day': ['#ef4444', '#60a5fa', '#e5e7eb', '#1d4ed8'],
	halloween: ['#fb923c', '#a855f7', '#4ade80', '#f97316'],
	thanksgiving: ['#f87171', '#fb923c', '#facc15', '#c2773a'],
	christmas: ['#ef4444', '#22c55e', '#facc15', '#e5e7eb'],
};

/** Where the confetti flies: eight pieces around the character, in px. */
const BURST = Array.from({ length: 8 }, (_, index) => {
	const angle = (index / 8) * Math.PI * 2 - Math.PI / 2 + (index % 2 ? 0.2 : 0);
	const distance = index % 2 ? 15 : 20;
	return { dx: Math.round(Math.cos(angle) * distance), dy: Math.round(Math.sin(angle) * distance) };
});

/** The `?holiday=` the page was opened with, kept as its other pages are visited; `undefined` until it's read. */
let asked: string | null | undefined;

/** The last answer and the day it's for: the store must give the same object while nothing changed. */
let known: { day: string; holiday: ActiveHoliday | null } | null = null;

/** Today's holiday, or the one asked for. */
function readHoliday(): ActiveHoliday | null {
	if (asked === undefined) asked = new URLSearchParams(window.location.search).get('holiday');
	const now = new Date();
	const day = now.toDateString();
	if (known?.day !== day) known = { day, holiday: asked ? previewHoliday(asked) : activeHoliday(now) };
	return known.holiday;
}

/** While the page is prerendered and hydrated: the build knows nothing of the visitor's day. */
const noHoliday = (): null => null;

/** A page left open looks at the day again when it's come back to. */
function subscribe(onChange: () => void): () => void {
	document.addEventListener('visibilitychange', onChange);
	return () => document.removeEventListener('visibilitychange', onChange);
}

/** The holiday's character, or nothing. */
export function HolidayEgg() {
	const holiday = useSyncExternalStore(subscribe, readHoliday, noHoliday);
	const [taps, setTaps] = useState(0);
	if (!holiday) return null;

	const { id, label, lines } = holiday;
	const colors = CONFETTI[id];
	const onTap = () => {
		// One toast, whose words change with each tap: at the bottom, where it doesn't cover the character on a phone.
		toast(lines[taps % lines.length], { id: 'holiday', position: 'bottom-center' });
		setTaps(taps + 1);
	};

	return (
		<Suspense fallback={null}>
			<button
				type="button"
				onClick={onTap}
				aria-label={label}
				// The target is bigger than the drawing, reaching into the space around it.
				className="relative -ml-2 flex size-6 shrink-0 animate-in items-center justify-center rounded-md duration-500 outline-none fade-in before:absolute before:-inset-2 focus-visible:ring-2 focus-visible:ring-ring motion-reduce:animate-none"
			>
				{/* Keyed by the tap, so each one hops and bursts again. */}
				<span key={taps} className={cn('flex size-full', taps > 0 && 'holiday-hop')}>
					<HolidayArt id={id} className="size-full" />
				</span>
				{taps > 0 && (
					<span key={`burst-${taps}`} aria-hidden="true" className="pointer-events-none absolute inset-1/2">
						{BURST.map(({ dx, dy }, index) => (
							<span
								key={`${dx},${dy}`}
								className={cn('holiday-burst absolute size-1.5', index % 3 ? 'rounded-full' : 'rounded-[1px]')}
								style={
									{
										'--dx': `${dx}px`,
										'--dy': `${dy}px`,
										backgroundColor: colors[index % colors.length],
									} as CSSProperties
								}
							/>
						))}
					</span>
				)}
			</button>
		</Suspense>
	);
}
