import { describe, expect, test } from 'bun:test';

import {
	afterSignOut,
	describeActivity,
	REPLY_SUBJECT,
	replyBody,
	replyLinks,
	signInErrorMessage,
	signInHref,
	timeAgo,
} from '@raineworks/web-admin/lib/admin';
import { QueryClient } from '@tanstack/react-query';

describe('admin’s words', () => {
	test('say each sign-in failure the server sends back, and something for one it doesn’t know', () => {
		expect(signInErrorMessage('not_allowed')).toContain('raineworks account');
		expect(signInErrorMessage('unavailable')).toContain('isn’t set up');
		expect(signInErrorMessage('<script>')).toBe('Signing in didn’t work. Try again.');
		expect(signInErrorMessage('toString')).toBe('Signing in didn’t work. Try again.');
		expect(signInErrorMessage(undefined)).toBeNull();
		expect(signInErrorMessage('')).toBeNull();
	});

	test('start signing in coming back to the page asked for, encoded', () => {
		expect(signInHref('/admin/messages?status=new')).toBe(
			'/api/auth/saml/sign-in?redirect=%2Fadmin%2Fmessages%3Fstatus%3Dnew',
		);
	});

	test('say what admin did in words', () => {
		expect(describeActivity({ action: 'message.archive', targetType: 'message', targetId: 'x' })).toBe(
			'archived a message',
		);
		expect(describeActivity({ action: 'cache.clear', targetType: 'cache', targetId: 'docs' })).toBe(
			'cleared the docs cache',
		);
		expect(describeActivity({ action: 'something.new', targetType: null, targetId: null })).toBe('something.new');
	});

	test('say how long ago something was', () => {
		const now = Date.parse('2026-11-30T12:00:00Z');
		expect(timeAgo('2026-11-30T11:59:30Z', now)).toBe('just now');
		expect(timeAgo('2026-11-30T11:55:00Z', now)).toBe('5 minutes ago');
		expect(timeAgo('2026-11-30T09:00:00Z', now)).toBe('3 hours ago');
		expect(timeAgo('2026-11-29T11:00:00Z', now)).toBe('yesterday');
		expect(timeAgo('2026-11-01T12:00:00Z', now)).toBe('4 weeks ago');
	});
});

describe('replying to a message', () => {
	const message = {
		name: 'Ada',
		email: 'ada+site@example.com',
		message: 'Hello\nSecond line & more',
		createdAt: '2026-12-01T00:00:00Z',
	};

	test('opens Gmail’s compose window with the address, the subject and the message quoted', () => {
		const url = new URL(replyLinks(message).gmail);
		expect(url.origin + url.pathname).toBe('https://mail.google.com/mail/');
		expect(url.searchParams.get('view')).toBe('cm');
		expect(url.searchParams.get('to')).toBe('ada+site@example.com');
		expect(url.searchParams.get('su')).toBe(REPLY_SUBJECT);
		expect(url.searchParams.get('body')).toContain('Ada wrote:\n> Hello\n> Second line & more');
	});

	test('opens the device’s mail app with the address’s @ as it is, and everything else escaped', () => {
		const { mailto } = replyLinks(message);
		expect(mailto).toStartWith('mailto:ada%2Bsite@example.com?subject=');
		const query = new URLSearchParams(mailto.slice(mailto.indexOf('?') + 1));
		expect(query.get('subject')).toBe(REPLY_SUBJECT);
		expect(query.get('body')).toContain('> Second line & more');
	});

	test('cuts a long message between characters, never through one: half an emoji would break the links', () => {
		for (const at of [1_499, 1_500, 1_498]) {
			const text = `${'x'.repeat(at)}😀👩‍💻 and the rest`;
			const links = () => replyLinks({ ...message, message: text });
			expect(links).not.toThrow();
			expect(decodeURIComponent(links().mailto)).not.toContain('\uFFFD');
		}
	});

	test('quotes a long message only so far, so the link stays one a browser opens', () => {
		const long = replyBody({ ...message, message: 'x'.repeat(5_000) });
		expect(long.length).toBeLessThan(1_700);
		expect(long).toEndWith('x…');
	});
});

describe('signing out', () => {
	test('forgets admin’s data and goes to the sign-in page, in place of the page signed out from', () => {
		const client = new QueryClient();
		client.setQueryData(['admin', 'session'], { email: 'dev@raineworks.com' });
		client.setQueryData(['admin', 'messages', 'new'], []);
		client.setQueryData(['announcement'], null);
		const visits: unknown[] = [];
		afterSignOut(client, (options) => visits.push(options));
		expect(client.getQueryData(['admin', 'session'])).toBeUndefined();
		expect(client.getQueryData(['admin', 'messages', 'new'])).toBeUndefined();
		expect(client.getQueryData(['announcement'])).toBeNull();
		expect(visits).toEqual([{ to: '/sign-in', replace: true }]);
	});
});
