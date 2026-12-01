/**
 * `/api/auth`: signing in to admin and out again (`lib/session`, `lib/saml`).
 *
 * - `GET /session`: who's signed in (401 when no one is).
 * - `POST /sign-out`: ends the session.
 * - `GET /saml/metadata`: the service provider's SAML metadata (its entity ID is this address), for the identity
 *   provider's setup.
 * - `GET /saml/sign-in?redirect=/admin/…`: off to the identity provider with a new request (rate limited); back at
 *   `redirect` (a path in admin, else admin's home) once signed in. Without SAML set up: in development, a session for
 *   `ADMIN_DEV_EMAIL` at once; anywhere else, admin's sign-in page saying it isn't available.
 * - `POST /saml/acs`: where the identity provider posts its response. A valid one for an admin's address starts a
 *   session; anything else goes back to the sign-in page with why, its details logged, never shown. One it sent unasked
 *   (its app tile) is never trusted: it starts a sign-in of the site's own instead, which comes straight back signed in
 *   when the person is signed in to the identity provider already.
 *
 * @module routers/auth
 */

import { env, isLocal } from '@raineworks/server/lib/env';
import {
	errorResponse,
	internalError,
	invalidRequest,
	jsonResponse,
	redirectResponse,
	textResponse,
} from '@raineworks/server/lib/openapi';
import { rateLimit, rateLimited, SIGN_IN_LIMIT } from '@raineworks/server/lib/rate-limit';
import { isUnsolicited, samlSettings, serviceProvider, verifyResponse } from '@raineworks/server/lib/saml';
import { endSession, isAdminEmail, readSession, startSession } from '@raineworks/server/lib/session';
import { validate } from '@raineworks/server/lib/validate';
import { forbidden, unauthorized } from '@raineworks/server/middleware/admin';
import type { AppEnv } from '@raineworks/server/types';
import { tryCatch } from '@raineworks/tools/prototypes';
import { safeRedirectPath } from '@raineworks/tools/zones';
import { Hono } from 'hono';
import { describeRoute } from 'hono-openapi';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';

/** Admin's home, where signing in lands unless it was asked for somewhere else in admin. */
export const ADMIN_HOME = '/admin';
/** Admin's sign-in page, where a sign-in that didn't work goes back to, with why (`?error=`). */
export const SIGN_IN_PAGE = '/admin/sign-in';

/** Why signing in didn't work, as the sign-in page's `?error=` (it says each in words). */
export const SIGN_IN_ERRORS = ['unavailable', 'not_allowed', 'invalid_response'] as const;

/** Where signing in may return to: a path in admin (never the sign-in page itself), else admin's home. */
export function signInReturn(redirect: string | null | undefined): string {
	const path = safeRedirectPath(redirect);
	if (!path || path.startsWith(SIGN_IN_PAGE)) return ADMIN_HOME;
	return path === ADMIN_HOME || path.startsWith(`${ADMIN_HOME}/`) || path.startsWith(`${ADMIN_HOME}?`)
		? path
		: ADMIN_HOME;
}

/** Admin's sign-in page, saying why signing in didn't work. */
const signInFailed = (error: (typeof SIGN_IN_ERRORS)[number]) => `${SIGN_IN_PAGE}?error=${error}`;

/** The largest response the ACS reads: a SAML response is a few kilobytes, a big one with every attribute tens. */
const MAX_ACS_BYTES = 256 * 1024;

/** Who's signed in. */
export const sessionSchema = z
	.object({
		email: z.string().meta({ description: 'Their address.', examples: ['raine@raineworks.com'] }),
		name: z.string().nullable().meta({ description: 'Their name, when the identity provider sent one.' }),
		expiresAt: z.iso.datetime().meta({ description: 'When the session ends.' }),
	})
	.meta({ description: 'The admin signed in.' });

/** Mounted at `/api/auth`. */
export const authRouter = new Hono<AppEnv>()
	.get(
		'/session',
		describeRoute({
			operationId: 'getAdminSession',
			summary: 'Who’s signed in to admin',
			description: 'The admin the session cookie signs in, or a 401 when it signs in no one.',
			responses: {
				200: jsonResponse('Signed in.', sessionSchema),
				401: unauthorized,
				500: internalError,
			},
		}),
		async (c) => {
			c.header('Cache-Control', 'no-store');
			const admin = await readSession(c);
			if (!admin) return c.json({ error: { code: 'unauthorized', message: 'Sign in to admin first.' } } as const, 401);
			return c.json({ email: admin.email, name: admin.name, expiresAt: admin.expiresAt.toISOString() }, 200);
		},
	)
	.post(
		'/sign-out',
		describeRoute({
			operationId: 'signOutOfAdmin',
			summary: 'Sign out of admin',
			description: 'Ends the session and clears its cookie. Signed out already is fine.',
			responses: {
				200: jsonResponse('Signed out.', z.object({ signedOut: z.literal(true) })),
				403: forbidden,
				500: internalError,
			},
		}),
		async (c) => {
			if (c.req.header('origin') !== new URL(env.PUBLIC_URL).origin) {
				return c.json(
					{ error: { code: 'forbidden', message: 'That request didn’t come from the site.' } } as const,
					403,
				);
			}
			await endSession(c);
			return c.json({ signedOut: true } as const, 200);
		},
	)
	.get(
		'/saml/metadata',
		describeRoute({
			operationId: 'getSamlMetadata',
			summary: 'The service provider’s SAML metadata',
			description:
				'For the identity provider’s setup: this address is the service provider’s entity ID, and the metadata says where responses go. 503 when SAML isn’t set up.',
			responses: {
				200: textResponse('The metadata.', 'application/samlmetadata+xml'),
				503: errorResponse('SAML isn’t set up here.', 'sign_in_unavailable'),
				500: internalError,
			},
		}),
		(c) => {
			const settings = samlSettings();
			if (!settings) {
				return c.json({ error: { code: 'sign_in_unavailable', message: 'SAML isn’t set up here.' } } as const, 503);
			}
			const metadata = serviceProvider(settings).generateServiceProviderMetadata(null, null);
			return c.body(metadata, 200, { 'Content-Type': 'application/samlmetadata+xml; charset=utf-8' });
		},
	)
	.get(
		'/saml/sign-in',
		describeRoute({
			operationId: 'signInToAdmin',
			summary: 'Sign in to admin',
			description:
				'A page to navigate to, not to call: off to the identity provider, back at `redirect` (a path in admin) once signed in. Without SAML set up, admin’s sign-in page saying so (in development, signed in as `ADMIN_DEV_EMAIL` at once).',
			responses: {
				302: redirectResponse('To the identity provider, or back to admin (signed in, or saying why not).'),
				400: invalidRequest,
				429: rateLimited,
				500: internalError,
			},
		}),
		rateLimit(SIGN_IN_LIMIT),
		validate(
			'query',
			z.object({
				redirect: z
					.string()
					.max(2_000)
					.optional()
					.meta({ description: 'Where in admin to come back to.', examples: ['/admin/messages'] }),
			}),
		),
		async (c) => {
			const back = signInReturn(c.req.valid('query').redirect);
			const settings = samlSettings();
			if (!settings) {
				if (isLocal(env.NODE_ENV) && env.ADMIN_DEV_EMAIL && isAdminEmail(env.ADMIN_DEV_EMAIL)) {
					await startSession(c, { email: env.ADMIN_DEV_EMAIL, name: 'Development' });
					return c.redirect(back, 302);
				}
				return c.redirect(signInFailed('unavailable'), 302);
			}
			return c.redirect(await serviceProvider(settings).getAuthorizeUrlAsync(back, undefined, {}), 302);
		},
	)
	.post(
		'/saml/acs',
		describeRoute({
			operationId: 'samlAssertionConsumer',
			summary: 'Where the identity provider posts its response',
			description:
				'The identity provider’s side of signing in, not called by anything else: a valid response for an admin’s address starts a session and goes back to admin; anything else goes back to the sign-in page with why. A response sent unasked (the identity provider’s app tile) is never trusted: it starts a sign-in from the site instead.',
			responses: {
				303: redirectResponse(
					'Back to admin, signed in; to the sign-in page, saying why not; or, for a response sent unasked, to start signing in from the site.',
				),
				400: invalidRequest,
				413: errorResponse('The response is too large to be one.', 'payload_too_large'),
				429: rateLimited,
				500: internalError,
			},
		}),
		bodyLimit({
			maxSize: MAX_ACS_BYTES,
			onError: (c) =>
				c.json({ error: { code: 'payload_too_large', message: 'That response is too large.' } } as const, 413),
		}),
		// Anyone can post here without signing in: limited like starting a sign-in, by address.
		rateLimit(SIGN_IN_LIMIT),
		validate(
			'form',
			z.object({
				SAMLResponse: z.string().min(1).max(MAX_ACS_BYTES).meta({ description: 'The response, base64.' }),
				RelayState: z.string().max(2_000).optional().meta({ description: 'Where in admin to go back to.' }),
			}),
		),
		async (c) => {
			const settings = samlSettings();
			if (!settings) return c.redirect(signInFailed('unavailable'), 303);
			const { SAMLResponse, RelayState } = c.req.valid('form');
			// Sent unasked (the identity provider's app tile): ask for a sign-in of the site's own instead. Its reply always
			// says what it answers, so this never comes round again.
			if (isUnsolicited(SAMLResponse)) {
				return c.redirect(`/api/auth/saml/sign-in?redirect=${encodeURIComponent(signInReturn(RelayState))}`, 303);
			}
			const { data: identity, error } = await tryCatch(() => verifyResponse(settings, SAMLResponse));
			if (error) {
				console.warn(`A SAML response was refused (request ${c.var.requestId}): ${error.message}`);
				return c.redirect(signInFailed('invalid_response'), 303);
			}
			if (!isAdminEmail(identity.email)) {
				console.warn(
					`A sign-in for an address outside ${env.ADMIN_EMAIL_DOMAIN} was refused (request ${c.var.requestId}).`,
				);
				return c.redirect(signInFailed('not_allowed'), 303);
			}
			await startSession(c, identity);
			return c.redirect(signInReturn(RelayState), 303);
		},
	);
