/**
 * Admin's sessions: a random token in an HttpOnly cookie, and only its SHA-256 in the database
 * (`db.sessions`), so a copy of the table signs no one in. The cookie is `__Host-` prefixed and `Secure` wherever the
 * site is served over HTTPS (production), `SameSite=Lax` so another site can't send it with a request that changes
 * anything, and lasts `ADMIN_SESSION_HOURS`.
 *
 * @module lib/session
 */

import { database } from '@raineworks/server/lib/db';
import { env } from '@raineworks/server/lib/env';
import { clientIp, userAgent } from '@raineworks/server/lib/request';
import type { AdminIdentity } from '@raineworks/server/types';
import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';

/** Whether the site is served over HTTPS, so its cookie can be `Secure` (and so `__Host-`). */
const secure = (): boolean => env.PUBLIC_URL.startsWith('https:');

/** The session cookie's name: `__Host-` wherever it can be (the browser then refuses it from anywhere but here). */
export const sessionCookieName = (): string => (secure() ? '__Host-raineworks_admin' : 'raineworks_admin');

/** A token as this module makes them: 32 random bytes, base64url. Anything else in the cookie isn't looked up. */
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** A new session token: 32 random bytes, base64url. */
export const newToken = (): string => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');

/** A token's SHA-256, hex: what's stored, and what it's found by. */
export const hashToken = (token: string): string => new Bun.CryptoHasher('sha256').update(token).digest('hex');

/**
 * Whether `email` may sign in to admin: exactly an address at `ADMIN_EMAIL_DOMAIN`, not a subdomain of it, not one
 * that merely ends in it (`raine@evil-raineworks.com`).
 */
export function isAdminEmail(email: string, domain = env.ADMIN_EMAIL_DOMAIN): boolean {
	const at = email.lastIndexOf('@');
	if (at < 1 || email.indexOf('@') !== at || /\s/.test(email)) return false;
	return email.slice(at + 1).toLowerCase() === domain.toLowerCase();
}

/**
 * Starts a session for `email` (whose address must already be one {@link isAdminEmail} allows) and sets its cookie.
 * Sweeps expired sessions and cache rows while it's at it: signing in is rare, but regular enough to keep both small.
 */
export async function startSession(c: Context, who: { email: string; name: string | null }): Promise<AdminIdentity> {
	if (!isAdminEmail(who.email)) throw new Error('Only an admin’s address may start a session.');
	const token = newToken();
	const expiresAt = new Date(Date.now() + env.ADMIN_SESSION_HOURS * 3_600_000);
	const db = database();
	await db.sessions.prune();
	await db.cache.prune();
	const session = await db.sessions.create({
		tokenHash: hashToken(token),
		email: who.email.toLowerCase(),
		name: who.name,
		expiresAt,
		ipAddress: clientIp(c),
		userAgent: userAgent(c),
	});
	setCookie(c, sessionCookieName(), token, {
		httpOnly: true,
		secure: secure(),
		sameSite: 'Lax',
		path: '/',
		expires: expiresAt,
	});
	return { sessionId: session.id, email: session.email, name: session.name, expiresAt: session.expiresAt };
}

/**
 * Who the request's cookie says is signed in, or `null`: no cookie, a malformed one, an expired or ended session, or
 * one whose address may no longer sign in (`ADMIN_EMAIL_DOMAIN` changed). Notes the session was used.
 */
export async function readSession(c: Context): Promise<AdminIdentity | null> {
	const token = getCookie(c, sessionCookieName());
	if (!token || !TOKEN.test(token)) return null;
	const db = database();
	const session = await db.sessions.findActive(hashToken(token));
	if (!session || !isAdminEmail(session.email)) return null;
	await db.sessions.touch(session.id);
	return { sessionId: session.id, email: session.email, name: session.name, expiresAt: session.expiresAt };
}

/** Ends the request's session, if it has one, and clears its cookie. */
export async function endSession(c: Context): Promise<void> {
	const token = getCookie(c, sessionCookieName());
	if (token && TOKEN.test(token)) await database().sessions.remove(hashToken(token));
	deleteCookie(c, sessionCookieName(), { path: '/', secure: secure(), httpOnly: true, sameSite: 'Lax' });
}
