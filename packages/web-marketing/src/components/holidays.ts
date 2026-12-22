/**
 * The holidays the site marks with a small character beside its logo (`components/holiday-egg`), as Raine's Home
 * Assistant dashboards do: their dates in any year, in the visitor's own calendar, the days leading up to each, and
 * what a tap on its character says.
 *
 * @module components/holidays
 */

/** A holiday the site marks. */
export type HolidayId =
	| 'new-year'
	| 'valentines'
	| 'st-patricks'
	| 'easter'
	| 'mothers-day'
	| 'fathers-day'
	| 'independence-day'
	| 'halloween'
	| 'thanksgiving'
	| 'christmas';

/** One of a holiday's own days (“Christmas Eve”, “Christmas”). */
interface HolidayDay {
	/** Its midnight, on the visitor's clock. */
	date: Date;
	/** What a tap says on it. */
	greeting: string;
}

/** A holiday: its days in any year, its lead-up, and what a tap on its character says. */
interface Holiday {
	id: HolidayId;
	/** What a countdown names. */
	name: string;
	/** After a countdown. */
	emoji: string;
	/** How many days before its first day the character turns up. */
	leadDays: number;
	/** Its days in `year`, in order; a countdown counts to the last. New Year's of 2027 starts on 31 December 2026. */
	days: (year: number) => [HolidayDay, ...HolidayDay[]];
	/** What more taps say, after the greeting or the countdown. */
	extras: readonly string[];
}

/** The holiday on, or coming up, on a day. */
export interface ActiveHoliday {
	id: HolidayId;
	/** What a screen reader hears: “Christmas is coming”, or the greeting on the day. */
	label: string;
	/** What each tap says in turn, then round again: the greeting or countdown first. */
	lines: readonly string[];
}

/** The `n`th `weekday` (0 is Sunday) of a month (0 is January). */
function nthWeekday(year: number, month: number, weekday: number, n: number): Date {
	const first = new Date(year, month, 1).getDay();
	return new Date(year, month, 1 + ((weekday - first + 7) % 7) + (n - 1) * 7);
}

/** Easter Sunday (the anonymous Gregorian computus). */
function easterSunday(year: number): Date {
	const a = year % 19;
	const b = Math.floor(year / 100);
	const c = year % 100;
	const g = Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3);
	const h = (19 * a + b - Math.floor(b / 4) - g + 15) % 30;
	const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
	const m = Math.floor((a + 11 * h + 22 * l) / 451);
	const days = h + l - 7 * m + 114;
	return new Date(year, Math.floor(days / 31) - 1, (days % 31) + 1);
}

/** Every holiday, in calendar order. */
const HOLIDAYS: readonly Holiday[] = [
	{
		id: 'new-year',
		name: 'New Year',
		emoji: '🎉',
		leadDays: 1,
		days: (year) => [
			{ date: new Date(year - 1, 11, 31), greeting: 'Happy New Year’s Eve! 🥂' },
			{ date: new Date(year, 0, 1), greeting: 'Happy New Year! 🎉' },
		],
		extras: ['Pop, fizz, clink! 🥂', 'Resolution: ship more side projects 🚀', 'Out with the old, in with the new ✨'],
	},
	{
		id: 'valentines',
		name: 'Valentine’s Day',
		emoji: '💝',
		leadDays: 7,
		days: (year) => [{ date: new Date(year, 1, 14), greeting: 'Happy Valentine’s Day! 💝' }],
		extras: ['Roses are red, builds should be green 💚', 'Made with love ❤️', 'Be mine? 💌'],
	},
	{
		id: 'st-patricks',
		name: 'St. Patrick’s Day',
		emoji: '☘️',
		leadDays: 7,
		days: (year) => [{ date: new Date(year, 2, 17), greeting: 'Happy St. Patrick’s Day! ☘️' }],
		extras: ['Wear something green! 💚', 'Lucky you: you found me 🍀', 'Somewhere over the rainbow… 🌈'],
	},
	{
		id: 'easter',
		name: 'Easter',
		emoji: '🐣',
		leadDays: 7,
		days: (year) => [{ date: easterSunday(year), greeting: 'Happy Easter! 🐣' }],
		extras: ['You found the Easter egg! 🥚', 'Hop hop hop! 🐰', 'Chocolate counts as breakfast today 🍫'],
	},
	{
		id: 'mothers-day',
		name: 'Mother’s Day',
		emoji: '💐',
		leadDays: 7,
		days: (year) => [{ date: nthWeekday(year, 4, 0, 2), greeting: 'Happy Mother’s Day! 💐' }],
		extras: ['Thanks for everything, Mom 🌷', 'This is your reminder to call 📞'],
	},
	{
		id: 'fathers-day',
		name: 'Father’s Day',
		emoji: '👔',
		leadDays: 7,
		days: (year) => [{ date: nthWeekday(year, 5, 0, 3), greeting: 'Happy Father’s Day! 👔' }],
		extras: ['I’m not a dad joke, I’m a faux pa 😄', 'Grill master on duty 🍔'],
	},
	{
		id: 'independence-day',
		name: 'The 4th of July',
		emoji: '🎆',
		leadDays: 7,
		days: (year) => [{ date: new Date(year, 6, 4), greeting: 'Happy 4th of July! 🎆' }],
		extras: ['Ooooh, aaaah! 🎇', 'Red, white and you 🇺🇸', 'Pass the sparklers ✨'],
	},
	{
		id: 'halloween',
		name: 'Halloween',
		emoji: '🎃',
		leadDays: 14,
		days: (year) => [{ date: new Date(year, 9, 31), greeting: 'Happy Halloween! 🎃' }],
		extras: ['Boo! 👻', 'Trick or treat! 🍬', 'No bugs here, only spiders 🕸️'],
	},
	{
		id: 'thanksgiving',
		name: 'Thanksgiving',
		emoji: '🦃',
		leadDays: 7,
		days: (year) => [{ date: nthWeekday(year, 10, 4, 4), greeting: 'Happy Thanksgiving! 🦃' }],
		extras: ['Gobble gobble! 🦃', 'Save room for pie 🥧', 'Thankful you stopped by 🧡'],
	},
	{
		id: 'christmas',
		name: 'Christmas',
		emoji: '🎄',
		leadDays: 14,
		days: (year) => [
			{ date: new Date(year, 11, 24), greeting: 'Merry Christmas Eve! 🎄' },
			{ date: new Date(year, 11, 25), greeting: 'Merry Christmas! 🎄' },
		],
		extras: ['Ho ho ho! 🎅', 'Run, run, as fast as you can! 🍪', 'Have you been nice this year? 🎁'],
	},
];

/** Whole calendar days from `from` to `to`: rounded, since a day the clocks change isn't 24 hours. */
function daysBetween(from: Date, to: Date): number {
	const midnight = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
	return Math.round((midnight(to) - midnight(from)) / 86_400_000);
}

/** `holiday` as the page shows it: on its own day (`greeting`), or `daysUntil` it. */
function show({ id, name, emoji, extras }: Holiday, greeting: string | null, daysUntil: number): ActiveHoliday {
	if (greeting) return { id, label: greeting, lines: [greeting, ...extras] };
	const countdown = daysUntil === 1 ? `${name} is tomorrow!` : `${name} is in ${daysUntil} days`;
	return { id, label: `${name} is coming`, lines: [`${countdown} ${emoji}`, ...extras] };
}

/**
 * The holiday on or coming up on `date`, or `null`. A holiday's own day wins over another's lead-up (St. Patrick's Day
 * in Easter's week); of two lead-ups, the nearer.
 */
export function activeHoliday(date: Date): ActiveHoliday | null {
	let best: { shown: ActiveHoliday; rank: number } | null = null;
	for (const holiday of HOLIDAYS) {
		// Next year's too: its New Year starts this 31 December.
		for (const year of [date.getFullYear(), date.getFullYear() + 1]) {
			const days = holiday.days(year);
			const own = days.find((day) => daysBetween(day.date, date) === 0);
			const untilFirst = daysBetween(date, days[0].date);
			if (!own && (untilFirst < 0 || untilFirst > holiday.leadDays)) continue;
			const untilMain = daysBetween(date, (days.at(-1) ?? days[0]).date);
			const rank = own ? -1 : untilMain;
			if (!best || rank < best.rank) best = { shown: show(holiday, own?.greeting ?? null, untilMain), rank };
		}
	}
	return best?.shown ?? null;
}

/** The holiday `id` as on its main day, whatever today is (`?holiday=`, to see one); `null` for no such holiday. */
export function previewHoliday(id: string): ActiveHoliday | null {
	const holiday = HOLIDAYS.find((candidate) => candidate.id === id);
	return holiday ? show(holiday, holiday.days(2000).at(-1)?.greeting ?? null, 0) : null;
}
