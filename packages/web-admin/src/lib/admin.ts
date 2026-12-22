/**
 * What admin's pages read and change, through the typed client (`@raineworks/ui/lib/api`): each page's query, and the
 * words and links its pages share. The server decides what anyone may do; nothing here is a check, only a reading.
 *
 * @module lib/admin
 */

import { api, unwrap } from '@raineworks/ui/lib/api';
import { infiniteQueryOptions, type QueryClient, queryOptions } from '@tanstack/react-query';
import '@raineworks/tools/prototypes';

/** A response's body once `unwrap` has thrown for every refusal: what's left is the success's. */
type Success<T> = Exclude<T, { error: unknown }>;

/** `unwrap`, typed as the success it resolves to. */
export async function call<R extends { ok: boolean; status: number; json(): Promise<unknown> }>(
	response: R | Promise<R>,
): Promise<Success<Awaited<ReturnType<R['json']>>>> {
	return (await unwrap(response)) as Success<Awaited<ReturnType<R['json']>>>;
}

/**
 * After signing out: forgets everything of admin's this browser holds (so nothing is shown to whoever uses it next),
 * then goes to the sign-in page, replacing the page signed out from in the history so Back doesn't return to it.
 */
export function afterSignOut(
	client: QueryClient,
	navigate: (options: { to: '/sign-in'; replace: true }) => unknown,
): void {
	client.removeQueries({ queryKey: ['admin'] });
	void navigate({ to: '/sign-in', replace: true });
}

/** A contact message's states, in the order admin's tabs list them. */
export const MESSAGE_STATUSES = ['new', 'read', 'archived'] as const;

/** One of {@link MESSAGE_STATUSES}. */
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

/** Each state as a tab says it. */
export const MESSAGE_STATUS_LABELS: Record<MessageStatus, string> = { new: 'New', read: 'Read', archived: 'Archived' };

/** Who's signed in; a 401 (`ApiError`) when no one is, which isn't retried. */
export const sessionQuery = () =>
	queryOptions({
		queryKey: ['admin', 'session'],
		queryFn: () => call(api.api.auth.session.$get()),
		staleTime: 60_000,
		retry: false,
	});

/** The dashboard. */
export const overviewQuery = () =>
	queryOptions({ queryKey: ['admin', 'overview'], queryFn: () => call(api.api.admin.overview.$get()) });

/** The messages in one state (or every state), a page at a time. */
export const messagesQuery = (status: MessageStatus | undefined) =>
	infiniteQueryOptions({
		queryKey: ['admin', 'messages', status ?? 'all'],
		queryFn: ({ pageParam }) =>
			call(
				api.api.admin.messages.$get({
					query: { ...(status ? { status } : {}), ...(pageParam ? { before: pageParam } : {}) },
				}),
			),
		initialPageParam: '',
		getNextPageParam: (page) => page.next ?? undefined,
	});

/** One message. */
export const messageQuery = (id: string) =>
	queryOptions({
		queryKey: ['admin', 'message', id],
		queryFn: () => call(api.api.admin.messages[':id'].$get({ param: { id } })),
	});

/** What admin did, a page at a time. */
export const activityQuery = () =>
	infiniteQueryOptions({
		queryKey: ['admin', 'activity'],
		queryFn: ({ pageParam }) => call(api.api.admin.activity.$get({ query: pageParam ? { before: pageParam } : {} })),
		initialPageParam: '',
		getNextPageParam: (page) => page.next ?? undefined,
	});

/** What's running. */
export const statusQuery = () =>
	queryOptions({ queryKey: ['admin', 'status'], queryFn: () => call(api.api.admin.status.$get()) });

/** Every announcement, asked again each minute: they come on and off by themselves. */
export const announcementsQuery = () =>
	queryOptions({
		queryKey: ['admin', 'announcements'],
		queryFn: () => call(api.api.admin.announcements.$get()),
		refetchInterval: 60_000,
	});

/** An announcement, as `GET /api/admin/announcements` gives it. */
export type AnnouncementView = Awaited<
	ReturnType<NonNullable<ReturnType<typeof announcementsQuery>['queryFn']>>
>['announcements'][number];

/** Where signing in starts, coming back to `returnTo` (a path in admin; the server keeps it there). */
export const signInHref = (returnTo: string): string =>
	`/api/auth/saml/sign-in?redirect=${encodeURIComponent(returnTo)}`;

/** What the sign-in page says for each `?error=` the server sends back (`routers/auth`). */
export const SIGN_IN_ERROR_MESSAGES: Record<string, string> = {
	unavailable: 'Signing in isn’t set up here yet.',
	not_allowed: 'That account can’t sign in to admin: use your raineworks account.',
	invalid_response: 'Signing in didn’t work. Try again.',
};

/** What the sign-in page says for `error`, or `null` when there's nothing to say. */
export function signInErrorMessage(error: unknown): string | null {
	if (typeof error !== 'string' || error.isEmpty()) return null;
	return Object.hasOwn(SIGN_IN_ERROR_MESSAGES, error)
		? (SIGN_IN_ERROR_MESSAGES[error] as string)
		: (SIGN_IN_ERROR_MESSAGES.invalid_response as string);
}

/** Each action in the activity log as a sentence's verb phrase. */
const ACTION_LABELS: Record<string, string> = {
	'message.read': 'marked a message read',
	'message.unread': 'marked a message new',
	'message.archive': 'archived a message',
	'message.delete': 'deleted a message',
	'announcement.create': 'wrote an announcement',
	'announcement.update': 'changed an announcement',
	'announcement.delete': 'deleted an announcement',
	// From before there could be several.
	'announcement.set': 'set the announcement',
	'announcement.clear': 'cleared the announcement',
	'cache.clear': 'cleared a cache',
};

/** What an activity entry says happened, in words: `cache.clear` on `docs` is "cleared the docs cache". */
export function describeActivity(entry: {
	action: string;
	targetType: string | null;
	targetId: string | null;
}): string {
	if (entry.action === 'cache.clear' && entry.targetId) return `cleared the ${entry.targetId} cache`;
	return ACTION_LABELS[entry.action] ?? entry.action;
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
	['year', 365 * 24 * 3_600_000],
	['month', 30 * 24 * 3_600_000],
	['week', 7 * 24 * 3_600_000],
	['day', 24 * 3_600_000],
	['hour', 3_600_000],
	['minute', 60_000],
];

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

/** How long ago `iso` was, from `now`: "just now", "5 minutes ago", "yesterday". */
export function timeAgo(iso: string, now: number): string {
	const elapsed = now - Date.parse(iso);
	if (elapsed < 60_000) return 'just now';
	for (const [unit, size] of UNITS) {
		if (elapsed >= size) return relative.format(-Math.floor(elapsed / size), unit);
	}
	return 'just now';
}

/** A date and time in full, for a tooltip or a detail: "30 Nov 2026, 23:51". */
export const fullDateTime = (iso: string): string =>
	new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));

/** The subject a reply goes with. */
export const REPLY_SUBJECT = 'Re: your message on raineworks.com';

/** The most of a message a reply quotes, in characters: enough to remember it, short enough for a link any browser opens. */
const QUOTE_LIMIT = 1_500;

/** A reply's text: room to write, then the message quoted, `>` before each line, cut at {@link QUOTE_LIMIT}. */
export function replyBody(message: { name: string; message: string; createdAt: string }): string {
	// By characters (code points), never UTF-16 units: half an emoji is a lone surrogate, which `encodeURIComponent`
	// refuses, and the page builds these links as it renders.
	const characters = Array.from(message.message);
	const text = characters.length > QUOTE_LIMIT ? `${characters.slice(0, QUOTE_LIMIT).join('')}…` : message.message;
	const quoted = text
		.split(/\r?\n/)
		.map((line) => `> ${line}`)
		.join('\n');
	return `\n\n\nOn ${fullDateTime(message.createdAt)}, ${message.name} wrote:\n${quoted}`;
}

/**
 * Where replying to a message goes: Gmail's compose window (the team's mail is Google Workspace) and the device's own
 * mail app (`mailto:`), each with the address, the subject and the message quoted. The address keeps its `@`: some mail
 * apps don't read it escaped.
 */
export function replyLinks(message: { name: string; email: string; message: string; createdAt: string }): {
	gmail: string;
	mailto: string;
} {
	const body = replyBody(message);
	const gmail = new URLSearchParams({ view: 'cm', fs: '1', to: message.email, su: REPLY_SUBJECT, body });
	const address = encodeURIComponent(message.email).replaceAll('%40', '@');
	const query = `subject=${encodeURIComponent(REPLY_SUBJECT)}&body=${encodeURIComponent(body)}`;
	return { gmail: `https://mail.google.com/mail/?${gmail}`, mailto: `mailto:${address}?${query}` };
}
