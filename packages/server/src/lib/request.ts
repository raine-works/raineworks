/**
 * What a request says about who sent it: their address (as `TRUST_PROXY_HEADERS` says to read it), their browser,
 * and its id. Rate limits and the activity log read these; nothing else should parse the headers themselves.
 *
 * @module lib/request
 */

import { isIP } from 'node:net';

import { env } from '@raineworks/server/lib/env';
import { tryCatch } from '@raineworks/tools/prototypes';
import type { Context } from 'hono';
import { getConnInfo } from 'hono/bun';

/** The longest user agent kept: anything past it is a client padding the log. */
const MAX_USER_AGENT = 500;

/**
 * The client's address, or `null` when there's none to be had (a request made in a test). Forwarding headers count
 * only when `TRUST_PROXY_HEADERS` says the proxy in front writes them: `true`, the last `X-Forwarded-For` hop (the one
 * the proxy added, never one a client wrote before it); `cloudflare`, `CF-Connecting-IP`. Otherwise it's the socket's.
 */
export function clientIp(c: Context, trust = env.TRUST_PROXY_HEADERS): string | null {
	const fromHeader =
		trust === 'true'
			? c.req.header('x-forwarded-for')?.split(',').at(-1)?.trim()
			: trust === 'cloudflare'
				? c.req.header('cf-connecting-ip')?.trim()
				: undefined;
	if (trust !== 'none') return fromHeader && isIP(fromHeader) ? fromHeader : null;
	const { data } = tryCatch(() => getConnInfo(c).remote.address);
	return data && isIP(data) ? data : null;
}

/** The client's user agent, cut to a sane length, or `null`. */
export function userAgent(c: Context): string | null {
	return c.req.header('user-agent')?.slice(0, MAX_USER_AGENT) || null;
}
