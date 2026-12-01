import { describe, expect, test } from 'bun:test';

import { describeActivity, signInErrorMessage, signInHref, timeAgo } from '@raineworks/web-admin/lib/admin';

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
