import { afterAll, beforeEach, describe, expect, test } from 'bun:test';

import { emptyTables, testDatabase } from '@raineworks/database/test/database';
import { envSchema } from '@raineworks/server/lib/env';
import { SIGN_IN_LIMIT } from '@raineworks/server/lib/rate-limit';
import { isUnsolicited, useSamlSettings } from '@raineworks/server/lib/saml';
import { hashToken, isAdminEmail, sessionCookieName } from '@raineworks/server/lib/session';
import { signInReturn } from '@raineworks/server/routers/auth';
import { ORIGIN, sessionFor, testApp } from '@raineworks/server/test/admin';
import { makeKeyPair, requestIdOf, TEST_IDP, testIdentityProvider } from '@raineworks/server/test/saml-idp';
import { parseEnv } from '@raineworks/tools/env';

const { request } = testApp();
const idp = testIdentityProvider(ORIGIN);

beforeEach(async () => {
	await emptyTables(testDatabase());
	useSamlSettings(idp.settings);
});
afterAll(() => useSamlSettings(undefined));

/** Starts signing in, as a browser would; resolves to the request's id and where it was sent. */
async function startSignIn(redirect = '/admin/messages') {
	const response = await request(`/api/auth/saml/sign-in?redirect=${encodeURIComponent(redirect)}`);
	expect(response.status).toBe(302);
	const location = response.headers.get('location') ?? '';
	return { id: requestIdOf(location), location };
}

/** Posts `samlResponse` to the ACS, as the identity provider would. */
const postResponse = (samlResponse: string, relayState = '/admin/messages') =>
	request('/api/auth/saml/acs', {
		method: 'POST',
		body: new URLSearchParams({ SAMLResponse: samlResponse, RelayState: relayState }),
		headers: { 'content-type': 'application/x-www-form-urlencoded' },
	});

/** The session cookie a response sets, as a `Cookie` header. */
const cookieOf = (response: Response) => response.headers.get('set-cookie')?.split(';')[0] ?? '';

describe('who may sign in', () => {
	test('is exactly an address at the domain: not a subdomain, not one that merely ends in it', () => {
		expect(isAdminEmail('raine@raineworks.com', 'raineworks.com')).toBe(true);
		expect(isAdminEmail('Raine@RaineWorks.com', 'raineworks.com')).toBe(true);
		for (const email of [
			'raine@gmail.com',
			'raine@evil-raineworks.com',
			'raine@mail.raineworks.com',
			'raine@raineworks.com.evil.com',
			'raine@raineworks.com@gmail.com',
			'@raineworks.com',
			'raine @raineworks.com',
		]) {
			expect({ email, allowed: isAdminEmail(email, 'raineworks.com') }).toEqual({ email, allowed: false });
		}
	});
});

describe('signing in with SAML', () => {
	test('goes to the identity provider with a request, and comes back signed in where it was asked to', async () => {
		const { id, location } = await startSignIn('/admin/messages');
		expect(location).toStartWith(`${TEST_IDP.ssoUrl}?`);
		expect(new URL(location).searchParams.get('RelayState')).toBe('/admin/messages');

		const back = await postResponse(
			idp.response({ email: 'raine@raineworks.com', inResponseTo: id, firstName: 'Raine', lastName: 'Petersen' }),
		);
		expect(back.status).toBe(303);
		expect(back.headers.get('location')).toBe('/admin/messages');
		const setCookie = back.headers.get('set-cookie') ?? '';
		expect(setCookie).toStartWith(`${sessionCookieName()}=`);
		expect(setCookie).toContain('HttpOnly');
		expect(setCookie).toContain('SameSite=Lax');

		const session = await request('/api/auth/session', { cookie: cookieOf(back) });
		expect(session.status).toBe(200);
		expect(await session.json()).toMatchObject({ email: 'raine@raineworks.com', name: 'Raine Petersen' });
	});

	test('stores only the token’s hash: the cookie’s value is nowhere in the database', async () => {
		const { id } = await startSignIn();
		const back = await postResponse(idp.response({ email: 'raine@raineworks.com', inResponseTo: id }));
		const token = cookieOf(back).split('=')[1] ?? '';
		expect(token).toHaveLength(43);
		expect(await testDatabase().sessions.findActive(token)).toBeNull();
		expect(await testDatabase().sessions.findActive(hashToken(token))).toMatchObject({ email: 'raine@raineworks.com' });
	});

	test('refuses an address outside the domain, however well signed', async () => {
		for (const email of ['raine@gmail.com', 'raine@raineworks.com.evil.com']) {
			const { id } = await startSignIn();
			const back = await postResponse(idp.response({ email, inResponseTo: id }));
			expect(back.headers.get('location')).toBe('/admin/sign-in?error=not_allowed');
			expect(back.headers.get('set-cookie')).toBeNull();
		}
	});

	test('accepts a response once: a copy replayed is refused', async () => {
		const { id } = await startSignIn();
		const signed = idp.response({ email: 'raine@raineworks.com', inResponseTo: id });
		expect((await postResponse(signed)).headers.get('location')).toBe('/admin/messages');
		const replayed = await postResponse(signed);
		expect(replayed.headers.get('location')).toBe('/admin/sign-in?error=invalid_response');
		expect(replayed.headers.get('set-cookie')).toBeNull();
	});

	test('of two copies posted at once, signs in one', async () => {
		const { id } = await startSignIn();
		const signed = idp.response({ email: 'raine@raineworks.com', inResponseTo: id });
		const results = await Promise.all([postResponse(signed), postResponse(signed), postResponse(signed)]);
		expect(results.filter((response) => response.headers.get('set-cookie') !== null)).toHaveLength(1);
	});

	test('refuses a reply to a request it never made', async () => {
		const back = await postResponse(idp.response({ email: 'raine@raineworks.com', inResponseTo: '_never-asked' }));
		expect(back.headers.get('location')).toBe('/admin/sign-in?error=invalid_response');
		expect(back.headers.get('set-cookie')).toBeNull();
	});

	test('never trusts a response sent unasked (the app tile): it starts a sign-in of its own, which signs in', async () => {
		const tile = await postResponse(
			idp.response({ email: 'raine@raineworks.com', inResponseTo: null }),
			'/admin/status',
		);
		expect(tile.status).toBe(303);
		expect(tile.headers.get('set-cookie')).toBeNull();
		expect(tile.headers.get('location')).toBe('/api/auth/saml/sign-in?redirect=%2Fadmin%2Fstatus');

		// Following it, as the browser does: a request of the site's own, answered by the identity provider.
		const start = await request(tile.headers.get('location') ?? '');
		const id = requestIdOf(start.headers.get('location') ?? '');
		const back = await postResponse(idp.response({ email: 'raine@raineworks.com', inResponseTo: id }), '/admin/status');
		expect(back.headers.get('location')).toBe('/admin/status');
		expect(back.headers.get('set-cookie')).toStartWith(`${sessionCookieName()}=`);
	});

	test('sends a response sent unasked only to start a sign-in, back to a page of admin, whoever it names', async () => {
		for (const [email, relayState] of [
			['raine@gmail.com', 'https://evil.example/phish'],
			['raine@raineworks.com', '//evil.example'],
			['raine@raineworks.com', ''],
		] as const) {
			const tile = await postResponse(idp.response({ email, inResponseTo: null }), relayState);
			expect(tile.headers.get('location')).toBe('/api/auth/saml/sign-in?redirect=%2Fadmin');
			expect(tile.headers.get('set-cookie')).toBeNull();
		}
	});

	test('limits posts to the ACS by address, one count with starting sign-ins, so anyone can’t post without end', async () => {
		for (let started = 0; started < SIGN_IN_LIMIT.limit - 1; started++) {
			expect((await request('/api/auth/saml/sign-in')).status).toBe(302);
		}
		expect((await postResponse('PHg+PC94Pg==')).status).toBe(303);
		for (const response of [await postResponse('PHg+PC94Pg=='), await request('/api/auth/saml/sign-in')]) {
			expect(response.status).toBe(429);
			expect(Number(response.headers.get('retry-after'))).toBeGreaterThan(0);
			expect(await response.json()).toMatchObject({ error: { code: 'rate_limited' } });
		}
	});

	test('answers a body made to make its checks slow at once: they take time in proportion to it, never its square', async () => {
		const crafted = Buffer.from('<Response'.repeat(15_000)).toString('base64');
		const started = performance.now();
		const back = await postResponse(crafted);
		expect(performance.now() - started).toBeLessThan(250);
		expect(back.headers.get('location')).toBe('/admin/sign-in?error=invalid_response');
		const at = performance.now();
		expect(isUnsolicited(crafted)).toBe(false);
		expect(performance.now() - at).toBeLessThan(50);
	});

	test('takes only a response with no reply in it as unsolicited: garbage, or a forged reply, is refused', async () => {
		for (const samlResponse of ['not base64 at all!', Buffer.from('<nope/>').toString('base64')]) {
			expect((await postResponse(samlResponse)).headers.get('location')).toBe('/admin/sign-in?error=invalid_response');
		}
		const forged = idp.response({ email: 'raine@raineworks.com', inResponseTo: null }, makeKeyPair().key);
		expect((await postResponse(forged)).headers.get('location')).toStartWith('/api/auth/saml/sign-in');
		expect(isUnsolicited(idp.response({ email: 'a@raineworks.com', inResponseTo: '_x' }))).toBe(false);
		expect(isUnsolicited(idp.response({ email: 'a@raineworks.com', inResponseTo: null }))).toBe(true);
	});

	test('refuses a response tampered with, or signed by anyone else', async () => {
		const { id } = await startSignIn();
		const signed = Buffer.from(idp.response({ email: 'ada@raineworks.com', inResponseTo: id }), 'base64').toString();
		const tampered = Buffer.from(signed.replace('ada@raineworks.com', 'raine@raineworks.com')).toString('base64');
		expect((await postResponse(tampered)).headers.get('location')).toBe('/admin/sign-in?error=invalid_response');

		const { id: next } = await startSignIn();
		const forged = idp.response({ email: 'raine@raineworks.com', inResponseTo: next }, makeKeyPair().key);
		expect((await postResponse(forged)).headers.get('location')).toBe('/admin/sign-in?error=invalid_response');
	});

	test('refuses a response for another service, from another issuer, or expired', async () => {
		for (const options of [
			{ audience: 'https://another.example/saml' },
			{ issuer: 'https://another-idp.example' },
			{ notOnOrAfter: new Date(Date.now() - 60_000) },
		]) {
			const { id } = await startSignIn();
			const back = await postResponse(idp.response({ email: 'raine@raineworks.com', inResponseTo: id, ...options }));
			expect({ options, location: back.headers.get('location') }).toEqual({
				options,
				location: '/admin/sign-in?error=invalid_response',
			});
		}
	});

	test('returns only to a page of admin, never elsewhere', async () => {
		const { id } = await startSignIn();
		const back = await postResponse(
			idp.response({ email: 'raine@raineworks.com', inResponseTo: id }),
			'https://evil.example/phish',
		);
		expect(back.headers.get('location')).toBe('/admin');
		expect(signInReturn('/admin/messages?status=new')).toBe('/admin/messages?status=new');
		for (const redirect of [
			'//evil.example',
			'/\\evil.example',
			'/projects',
			'/administrator',
			'/admin/sign-in',
			null,
		]) {
			expect({ redirect, to: signInReturn(redirect) }).toEqual({ redirect, to: '/admin' });
		}
	});

	test('says where to send responses, in the service provider’s metadata', async () => {
		const metadata = await request('/api/auth/saml/metadata');
		expect(metadata.headers.get('content-type')).toStartWith('application/samlmetadata+xml');
		const xml = await metadata.text();
		expect(xml).toContain(`entityID="${ORIGIN}/api/auth/saml/metadata"`);
		expect(xml).toContain(`Location="${ORIGIN}/api/auth/saml/acs"`);
	});
});

describe('without SAML set up', () => {
	test('signing in says it isn’t available, and there’s no metadata', async () => {
		useSamlSettings(null);
		const response = await request('/api/auth/saml/sign-in');
		expect(response.headers.get('location')).toBe('/admin/sign-in?error=unavailable');
		expect((await request('/api/auth/saml/metadata')).status).toBe(503);
		const acs = await postResponse('PHg+PC94Pg==');
		expect(acs.headers.get('location')).toBe('/admin/sign-in?error=unavailable');
	});

	test('the development sign-in is refused outright anywhere but development and tests', () => {
		const settings = { DATABASE_URL: 'postgres://x@y/z', ADMIN_DEV_EMAIL: 'dev@raineworks.com' };
		expect(envSchema.safeParse({ ...settings, NODE_ENV: 'production' }).success).toBe(false);
		expect(envSchema.safeParse({ ...settings }).success).toBe(false);
		expect(envSchema.safeParse({ ...settings, NODE_ENV: 'development' }).success).toBe(true);
	});

	test('a setting passed blank (as Dokploy passes one it has no value for) is unset', () => {
		const parsed = parseEnv(envSchema, {
			NODE_ENV: 'production',
			PORT: '',
			TRUST_PROXY_HEADERS: '',
			ADMIN_SESSION_HOURS: '',
			PGMAX_POOL: '',
			SHUTDOWN_DRAIN_MS: '',
			DATABASE_URL: 'postgres://x@y/z',
			DATABASE_MIGRATE_URL: '',
			PUBLIC_URL: '',
			SAML_IDP_SSO_URL: '',
			SAML_IDP_ENTITY_ID: '',
			SAML_IDP_CERT: '  ',
			ADMIN_DEV_EMAIL: '',
			X_BEARER_TOKEN: '',
		});
		expect(parsed).toMatchObject({
			PORT: 3032,
			TRUST_PROXY_HEADERS: 'none',
			ADMIN_SESSION_HOURS: 12,
			PGMAX_POOL: 10,
			PUBLIC_URL: 'https://raineworks.com',
			SHUTDOWN_DRAIN_MS: 5_000,
		});
		expect(parsed.DATABASE_MIGRATE_URL).toBeUndefined();
		expect(parsed.SAML_IDP_SSO_URL).toBeUndefined();
		expect(parsed.ADMIN_DEV_EMAIL).toBeUndefined();
	});

	test('SAML is all three settings or none', () => {
		const base = { DATABASE_URL: 'postgres://x@y/z', NODE_ENV: 'production' };
		expect(envSchema.safeParse({ ...base, SAML_IDP_SSO_URL: 'https://idp.example/sso' }).success).toBe(false);
		expect(
			envSchema.safeParse({
				...base,
				SAML_IDP_SSO_URL: 'https://idp.example/sso',
				SAML_IDP_ENTITY_ID: 'https://idp.example',
				SAML_IDP_CERT: 'MIIC',
			}).success,
		).toBe(true);
	});
});

describe('the session', () => {
	test('is no one without a cookie, with one that’s malformed, made up, expired, or for an address no longer allowed', async () => {
		const cases = [
			undefined,
			`${sessionCookieName()}=not-a-token`,
			`${sessionCookieName()}=${'a'.repeat(43)}`,
			await sessionFor('raine@raineworks.com', -1_000),
			await sessionFor('raine@gmail.com'),
		];
		for (const cookie of cases) {
			const response = await request('/api/auth/session', { cookie });
			expect({ cookie, status: response.status }).toEqual({ cookie, status: 401 });
		}
	});

	test('ends when signed out, from the site only', async () => {
		const cookie = await sessionFor('raine@raineworks.com');
		expect((await request('/api/auth/sign-out', { method: 'POST', cookie })).status).toBe(403);
		expect(
			(await request('/api/auth/sign-out', { method: 'POST', cookie, headers: { origin: 'https://evil.example' } }))
				.status,
		).toBe(403);
		const out = await request('/api/auth/sign-out', { method: 'POST', cookie, headers: { origin: ORIGIN } });
		expect(out.status).toBe(200);
		expect(out.headers.get('set-cookie')).toContain(`${sessionCookieName()}=;`);
		expect((await request('/api/auth/session', { cookie })).status).toBe(401);
	});
});
