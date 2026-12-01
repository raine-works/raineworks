/**
 * Rate limits: fixed windows counted in the database (`db.cache.bumpCounter`), so every replica shares one count, by
 * the client's address (`lib/request`). Over the limit is a 429 `rate_limited` with `Retry-After`.
 *
 * @module lib/rate-limit
 */

import { database } from '@raineworks/server/lib/db';
import { errorResponse, type RouteResponse } from '@raineworks/server/lib/openapi';
import { clientIp } from '@raineworks/server/lib/request';
import type { MiddlewareHandler } from 'hono';

/** A limit: how many requests from one address in a window, and the window's name in the count's key. */
export interface RateLimit {
	name: string;
	limit: number;
	windowMs: number;
}

/** POST /api/contact: a few messages, then a pause. */
export const CONTACT_LIMIT: RateLimit = { name: 'contact', limit: 5, windowMs: 10 * 60_000 };
/** Signing in to admin: enough for typos and retries, not for hammering the identity provider. */
export const SIGN_IN_LIMIT: RateLimit = { name: 'sign-in', limit: 20, windowMs: 10 * 60_000 };

/** The 429 a limited route documents. */
export const rateLimited: RouteResponse = errorResponse(
	'Too many requests from this address: try again later.',
	'rate_limited',
);

/**
 * Counts the request against `limit` for its address, answering 429 once it's over. Requests without an address (a
 * test's) share one count.
 */
export function rateLimit({ name, limit, windowMs }: RateLimit): MiddlewareHandler {
	return async (c, next) => {
		const { count, resetAt } = await database().cache.bumpCounter(`rate:${name}:${clientIp(c) ?? 'unknown'}`, windowMs);
		if (count > limit) {
			c.header('Retry-After', String(Math.max(1, Math.ceil((resetAt.getTime() - Date.now()) / 1000))));
			return c.json(
				{ error: { code: 'rate_limited', message: 'That’s a lot of requests: try again in a little while.' } },
				429,
			);
		}
		await next();
	};
}
