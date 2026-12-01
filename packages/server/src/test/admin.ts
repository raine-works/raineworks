/**
 * Requests as a signed-in admin, for tests: a session made in the database with a token the test knows, and requests
 * carrying its cookie (and the site's origin, which admin requires for a change).
 *
 * @module test/admin
 */

import { createApp } from '@raineworks/server/app';
import { database } from '@raineworks/server/lib/db';
import { env } from '@raineworks/server/lib/env';
import { hashToken, newToken, sessionCookieName } from '@raineworks/server/lib/session';

/** The site's origin in tests (`PUBLIC_URL`, `.env.test`). */
export const ORIGIN = new URL(env.PUBLIC_URL).origin;

/** A session for `email` (any address: tests check what the server does with one it shouldn't allow), and its cookie. */
export async function sessionFor(email: string, expiresInMs = 60 * 60_000): Promise<string> {
	const token = newToken();
	await database().sessions.create({
		tokenHash: hashToken(token),
		email,
		name: 'Test',
		expiresAt: new Date(Date.now() + expiresInMs),
	});
	return `${sessionCookieName()}=${token}`;
}

/** The app, and a `request` for it that takes a path, a method, a JSON body, a cookie and headers. */
export function testApp() {
	const app = createApp();
	const request = (
		path: string,
		options: {
			method?: string;
			json?: unknown;
			cookie?: string;
			headers?: Record<string, string>;
			body?: BodyInit;
		} = {},
	) => {
		const headers: Record<string, string> = { ...options.headers };
		if (options.cookie) headers.cookie = options.cookie;
		if (options.json !== undefined) headers['content-type'] = 'application/json';
		return app.request(`${ORIGIN}${path}`, {
			method: options.method ?? 'GET',
			headers,
			body: options.json !== undefined ? JSON.stringify(options.json) : options.body,
		});
	};
	return { app, request };
}
