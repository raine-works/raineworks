/**
 * Validated environment for `@raineworks/server`.
 *
 * Loads `packages/server/.env.local` (or `.env.test` under `bun test`) before parsing.
 *
 * Fails closed: `NODE_ENV` unset is production here, not development, so what only development allows (listening
 * on loopback only, HTML never cached) needs `NODE_ENV` set on purpose (`bun run dev` sets `development`).
 *
 * @module lib/env
 */

import { join } from 'node:path';

import { databaseUrlSchema } from '@raineworks/database/url';
import { baseEnvSchema, loadEnvFiles, parseEnv } from '@raineworks/tools/env';
import { z } from 'zod';

loadEnvFiles(join(import.meta.dir, '../..'));

/**
 * Blank is unset: a platform that passes every variable it knows of (Dokploy's compose, `${SAML_IDP_SSO_URL:-}`) gives
 * an empty string for one it hasn't been given a value for.
 */
const blankIsUnset = (value: unknown) => (typeof value === 'string' && value.trim() === '' ? undefined : value);

/** A setting that's text when set: blank is the same as unset. */
const optionalText = z
	.string()
	.optional()
	.transform((value) => value?.trim() || undefined);

/** Development or tests, set explicitly (unset is production). */
export const isLocal = (nodeEnv: string): boolean => nodeEnv === 'development' || nodeEnv === 'test';

/** The server's settings. Outside development and tests the server listens on every interface unless told otherwise. */
export const envSchema = baseEnvSchema
	.extend({
		/** Unset is `production`: see the module comment. */
		NODE_ENV: baseEnvSchema.shape.NODE_ENV.unwrap().default('production'),
		PORT: z.coerce.number().int().min(0).max(65_535).default(3032),
		/**
		 * The address to listen on. Unset is `127.0.0.1` in development and tests (this machine only) and `0.0.0.0`
		 * (every interface) otherwise. Set `0.0.0.0` to reach a local server from another machine or a container.
		 */
		HOST: z.string().min(1).optional(),
		/** Serve the zones' builds from `<WEB_DIST>/<zone>` instead of each `packages/web-<zone>/dist`. */
		WEB_DIST: z.string().optional(),
		/**
		 * How long the server keeps serving after SIGTERM, `/readyz` failing, before it stops taking connections, so
		 * load balancers take it out first (`lib/shutdown`). Unset is 5 seconds in production, none in development and
		 * tests.
		 */
		SHUTDOWN_DRAIN_MS: z.coerce.number().int().min(0).optional(),
		/**
		 * An X API bearer token (app-only), for Raine's articles on X (`lib/x`). Unset turns them off entirely: no
		 * `/articles` page or `/feed.xml`, and `/api/articles` says they're off.
		 */
		X_BEARER_TOKEN: optionalText,
		/**
		 * The database the server reads and writes, as its own login (granted `raineworks_server`: docs/database.md).
		 * Required: the contact form stores its messages there, and admin is all in it.
		 */
		DATABASE_URL: databaseUrlSchema,
		/**
		 * The same database as its owner, to apply pending migrations as the server starts (an advisory lock keeps two
		 * starting at once from both applying them). Unset: the server migrates nothing, and says so if any are pending.
		 */
		DATABASE_MIGRATE_URL: z.preprocess(blankIsUnset, databaseUrlSchema.optional()),
		/** Most connections the server opens to the database. */
		PGMAX_POOL: z.coerce.number().int().min(1).max(100).default(10),
		/**
		 * The site's address as people reach it: SAML's addresses (`<PUBLIC_URL>/api/auth/saml/…`), the origin admin's
		 * changes must come from, and whether its cookie is `Secure`. Unset: `https://raineworks.com`, or
		 * `http://localhost:<PORT>` in development.
		 */
		PUBLIC_URL: z.preprocess(
			blankIsUnset,
			z
				.url({ protocol: /^https?$/ })
				.transform((url) => url.replace(/\/+$/, ''))
				.optional(),
		),
		/**
		 * Who sets the client's address the server sees, for rate limits and the activity log: `none` (the socket's, the
		 * default), `true` (the last `X-Forwarded-For` hop, which the proxy in front of the server added: Dokploy's
		 * Traefik) or `cloudflare` (`CF-Connecting-IP`). Set it only when that proxy is the only way in: otherwise a client
		 * can write the header.
		 */
		TRUST_PROXY_HEADERS: z.enum(['none', 'true', 'cloudflare']).default('none'),
		/** Who may sign in to admin: anyone whose identity provider vouches for an address at this domain. */
		ADMIN_EMAIL_DOMAIN: z
			.string()
			.trim()
			.toLowerCase()
			.regex(/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/, 'A domain, like raineworks.com.')
			.default('raineworks.com'),
		/** How long an admin session lasts, in hours. */
		ADMIN_SESSION_HOURS: z.coerce.number().int().min(1).max(168).default(12),
		/** The identity provider's single sign-on URL (Google Workspace: `https://accounts.google.com/o/saml2/idp?idpid=…`). */
		SAML_IDP_SSO_URL: z.preprocess(blankIsUnset, z.url({ protocol: /^https$/ }).optional()),
		/** The identity provider's entity ID, which its responses must be issued by (Google: `https://accounts.google.com/o/saml2?idpid=…`). */
		SAML_IDP_ENTITY_ID: optionalText,
		/** The identity provider's signing certificate: PEM, or its base64 body on one line. */
		SAML_IDP_CERT: optionalText,
		/**
		 * Development and tests only: signing in to admin signs in as this address without an identity provider, when
		 * SAML isn't set up. Refused anywhere else: the server won't start with it set.
		 */
		ADMIN_DEV_EMAIL: z.preprocess(blankIsUnset, z.email().optional()),
	})
	.superRefine((data, context) => {
		if (data.ADMIN_DEV_EMAIL && !isLocal(data.NODE_ENV)) {
			context.addIssue({
				code: 'custom',
				path: ['ADMIN_DEV_EMAIL'],
				message: 'ADMIN_DEV_EMAIL signs in without an identity provider: development and tests only.',
			});
		}
		const saml = [data.SAML_IDP_SSO_URL, data.SAML_IDP_ENTITY_ID, data.SAML_IDP_CERT];
		if (saml.some(Boolean) && !saml.every(Boolean)) {
			context.addIssue({
				code: 'custom',
				path: ['SAML_IDP_CERT'],
				message: 'SAML needs all three: SAML_IDP_SSO_URL, SAML_IDP_ENTITY_ID and SAML_IDP_CERT.',
			});
		}
	})
	.transform((data) => ({
		...data,
		HOST: data.HOST ?? (isLocal(data.NODE_ENV) ? '127.0.0.1' : '0.0.0.0'),
		SHUTDOWN_DRAIN_MS: data.SHUTDOWN_DRAIN_MS ?? (isLocal(data.NODE_ENV) ? 0 : 5_000),
		PUBLIC_URL:
			data.PUBLIC_URL ?? (data.NODE_ENV === 'development' ? `http://localhost:${data.PORT}` : 'https://raineworks.com'),
	}));

/** The parsed settings. */
export type ServerEnv = z.infer<typeof envSchema>;

/** Settings parsed once, at import: importing the module throws a `ZodError` when they are invalid. */
export const env: ServerEnv = parseEnv(envSchema);
