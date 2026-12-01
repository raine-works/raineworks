/**
 * Signing in to admin with SAML 2.0 (`@node-saml/node-saml`), the identity provider Google Workspace (docs/admin.md).
 * The server is the service provider: its entity ID is `<PUBLIC_URL>/api/auth/saml/metadata` (which also serves its
 * metadata), and the identity provider posts its responses to `<PUBLIC_URL>/api/auth/saml/acs`.
 *
 * What a response must be to sign anyone in:
 *
 * - **Signed** by the identity provider's certificate (`SAML_IDP_CERT`), its assertion at least, and issued by it
 *   (`SAML_IDP_ENTITY_ID`), for this service provider (its audience), within its validity window (5 s of clock skew).
 * - **A reply to a request this site made**, in the last ten minutes: each request's id is kept in the database's
 *   cache and claimed atomically when its response arrives, so a response is accepted once, across every replica. One
 *   the identity provider sent unasked (IdP-initiated: its app tile) is never accepted: the ACS answers it by starting
 *   a sign-in of the site's own instead (`isUnsolicited`), which the identity provider answers at once.
 * - **An assertion never seen before**: each one's id is remembered (atomically) until it expires, so a copy replayed
 *   is refused even within its window.
 * - **For an admin's address**: its NameID an email address at `ADMIN_EMAIL_DOMAIN` (`lib/session.isAdminEmail`).
 *
 * @module lib/saml
 */

import { type CacheProvider, SAML, ValidateInResponseTo } from '@node-saml/node-saml';
import { database } from '@raineworks/server/lib/db';
import { env } from '@raineworks/server/lib/env';
import { tryCatch } from '@raineworks/tools/prototypes';

/** How long a sign-in request may wait for its response. */
export const REQUEST_TTL_MS = 10 * 60_000;

/** Where the identity provider is, and the site's own address. */
export interface SamlSettings {
	/** The identity provider's single sign-on URL. */
	ssoUrl: string;
	/** Its entity ID: what its responses' issuer must be. */
	idpEntityId: string;
	/** Its signing certificate, PEM or its base64 body. */
	idpCert: string;
	/** The site's address (`PUBLIC_URL`), the service provider's addresses' base. */
	publicUrl: string;
}

let override: SamlSettings | null | undefined;

/** The settings from the environment, or `null` when SAML isn't set up (`lib/env` requires all three or none). */
export function samlSettings(): SamlSettings | null {
	if (override !== undefined) return override;
	if (!env.SAML_IDP_SSO_URL || !env.SAML_IDP_ENTITY_ID || !env.SAML_IDP_CERT) return null;
	return {
		ssoUrl: env.SAML_IDP_SSO_URL,
		idpEntityId: env.SAML_IDP_ENTITY_ID,
		idpCert: env.SAML_IDP_CERT,
		publicUrl: env.PUBLIC_URL,
	};
}

/** For tests: use `settings` instead of the environment's (`undefined` goes back to the environment's). */
export function useSamlSettings(settings: SamlSettings | null | undefined): void {
	override = settings;
}

/** The service provider's entity ID: the address of its metadata. */
export const spEntityId = (publicUrl: string): string => `${publicUrl}/api/auth/saml/metadata`;

/** Where the identity provider posts its responses. */
export const acsUrl = (publicUrl: string): string => `${publicUrl}/api/auth/saml/acs`;

/** node-saml's cache, in the database: request ids and assertion ids, claimed and consumed atomically. */
const databaseCache: CacheProvider = {
	async saveAsync(key, value) {
		await database().cache.set(`saml:${key}`, value, REQUEST_TTL_MS);
		return { value, createdAt: Date.now() };
	},
	getAsync: (key) => database().cache.get<string>(`saml:${key}`),
	consumeAsync: (key) => database().cache.consume<string>(`saml:${key}`),
	async removeAsync(key) {
		if (key !== null) await database().cache.remove(`saml:${key}`);
		return key;
	},
	saveIfAbsentAsync: (key, value, expiresAtMs) =>
		database().cache.claim(`saml:${key}`, value, Math.max(1_000, expiresAtMs - Date.now())),
};

/** The service provider for `settings`. */
export function serviceProvider(settings: SamlSettings): SAML {
	return new SAML({
		entryPoint: settings.ssoUrl,
		idpIssuer: settings.idpEntityId,
		idpCert: settings.idpCert,
		issuer: spEntityId(settings.publicUrl),
		audience: spEntityId(settings.publicUrl),
		callbackUrl: acsUrl(settings.publicUrl),
		identifierFormat: 'urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress',
		wantAssertionsSigned: true,
		// Google signs the assertion; whether it signs the response around it too is a setting there. Either way the
		// assertion's signature is what's checked, and nothing outside it is read.
		wantAuthnResponseSigned: false,
		validateInResponseTo: ValidateInResponseTo.always,
		requestIdExpirationPeriodMs: REQUEST_TTL_MS,
		rejectReplayedAssertions: true,
		cacheProvider: databaseCache,
		acceptedClockSkewMs: 5_000,
		signatureAlgorithm: 'sha256',
		digestAlgorithm: 'sha256',
		disableRequestedAuthnContext: true,
	});
}

/**
 * Whether a response replies to no request: one the identity provider sent unasked (IdP-initiated: Google's app tile,
 * its "Test SAML login"), its outermost element without `InResponseTo`. Nothing in it is trusted, or even verified:
 * the ACS answers it by starting a sign-in of the site's own, which the identity provider answers properly. A
 * response that can't be read isn't one (`verifyResponse` refuses it).
 */
export function isUnsolicited(samlResponse: string): boolean {
	const { data: xml } = tryCatch(() => Buffer.from(samlResponse, 'base64').toString('utf8'));
	// `[^<>]`, not `[^>]`: anyone may post here, and `<Response<Response…` with no `>` would make every start scan to
	// the end and back (quadratic: seconds of a blocked server). XML allows no `<` in a tag, so this stops at the next.
	const root = xml ? /<(?:[A-Za-z_][\w.-]*:)?Response\b[^<>]*>/.exec(xml)?.[0] : undefined;
	return root !== undefined && !/\sInResponseTo\s*=/.test(root);
}

/** Who a verified response says signed in: their address, and their name when the identity provider sends one. */
export interface SamlIdentity {
	email: string;
	name: string | null;
}

/**
 * Checks a response posted to the ACS (`SAMLResponse`, base64), resolving to who it signs in.
 *
 * @throws when it isn't a valid, signed, unreplayed reply to one of this site's requests (the reason is node-saml's).
 */
export async function verifyResponse(settings: SamlSettings, samlResponse: string): Promise<SamlIdentity> {
	const { profile, loggedOut } = await serviceProvider(settings).validatePostResponseAsync({
		SAMLResponse: samlResponse,
	});
	if (loggedOut || !profile) throw new Error('The response signs no one in.');
	const email = profile.nameID?.trim();
	if (!email) throw new Error('The response names no one.');
	const first = typeof profile.firstName === 'string' ? profile.firstName : '';
	const last = typeof profile.lastName === 'string' ? profile.lastName : '';
	const name = `${first} ${last}`.trim();
	return { email, name: name || null };
}
