/**
 * Hono application.
 *
 * ```
 * /healthz, /readyz            probes
 * /api/admin/*                 the back office (`web-admin`): messages, activity, status, caches, announcements
 *                              (routers/admin; a signed-in admin only, middleware/admin)
 * /api/announcement            the notice on every page of the site now (routers/announcement; kept 30 seconds at most)
 * /api/auth/*                  signing in to admin with SAML and out again (routers/auth, lib/saml, lib/session)
 * /api/articles                Raine's articles on X (lib/x; cached an hour; `enabled: false` without X_BEARER_TOKEN)
 * /api/build                   the build a zone is serving, for its update check (lib/spa)
 * /api/docs/<project>         a project's documentation, rendered from its repository (lib/docs; cached five minutes)
 * /api/contact                 the contact form (POST; stored for admin, rate limited by address)
 * /api/projects                Raine's projects: repositories tagged `raineworks` on GitHub (lib/github; cached ten minutes)
 * /api/openapi.json            OpenAPI 3.1 document of every /api route (lib/openapi; cached publicly an hour)
 * /api/*                       anything else under /api: a JSON 404
 * /feed.xml                    the articles as RSS (lib/rss; only with X_BEARER_TOKEN)
 * /*                           the web zones (lib/spa), one per entry in @raineworks/tools/zones; `/` is `marketing`;
 *                              `/articles` is their 404 without X_BEARER_TOKEN
 * ```
 *
 * `AppType` is the type root for the `hc` RPC client in `@raineworks/api`.
 *
 * @module app
 */

import { specFor } from '@raineworks/server/lib/openapi';
import { articlesFeed } from '@raineworks/server/lib/rss';
import { type PageShell, serveSpa } from '@raineworks/server/lib/spa';
import { articles, ARTICLES_TTL_MS, articlesEnabled } from '@raineworks/server/lib/x';
import { adminRouter } from '@raineworks/server/routers/admin';
import { announcementRouter } from '@raineworks/server/routers/announcement';
import { articlesRouter } from '@raineworks/server/routers/articles';
import { authRouter } from '@raineworks/server/routers/auth';
import { buildRouter } from '@raineworks/server/routers/build';
import { contactRouter } from '@raineworks/server/routers/contact';
import { docsRouter } from '@raineworks/server/routers/docs';
import { healthRouter } from '@raineworks/server/routers/health';
import { projectsRouter } from '@raineworks/server/routers/projects';
import type { AppEnv } from '@raineworks/server/types';
import { type Context, Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { requestId } from 'hono/request-id';
import { secureHeaders } from 'hono/secure-headers';

/** Every `/api` route. Chained so an RPC client can infer request/response types. */
export const api = new Hono<AppEnv>()
	.route('/admin', adminRouter)
	.route('/announcement', announcementRouter)
	.route('/articles', articlesRouter)
	.route('/auth', authRouter)
	.route('/build', buildRouter)
	.route('/contact', contactRouter)
	.route('/docs', docsRouter)
	.route('/projects', projectsRouter);

/**
 * Pages the build can't list, each served a prerendered page that hydrates as it and loads it:
 *
 * - A project's documentation pages (`/projects/<slug>/docs/<page>`) come from its repository: each gets its project's
 *   prerendered docs index. Only a name a docs page can have (`DOCS_PAGE_PATTERN`, `@raineworks/tools/docs`) gets it;
 *   any other path is the 404.
 * - Admin's messages (`/admin/messages/<id>`) are in the database: each gets the messages page, which is admin's frame
 *   until the browser knows who's signed in, as every admin page is.
 */
const PAGE_SHELLS: readonly PageShell[] = [
	{
		zone: 'marketing',
		match: /^projects\/([a-z0-9-]+)\/docs\/[a-z0-9-]+(?:\/[a-z0-9-]+)?$/,
		file: 'projects/$1/docs/index.html',
	},
	{
		zone: 'admin',
		match: /^messages\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
		file: 'messages/index.html',
	},
];

/** Browser features no zone uses, denied outright. Turn one on here when a zone needs it. */
const PERMISSIONS_POLICY = {
	accelerometer: false,
	autoplay: false,
	browsingTopics: false,
	camera: false,
	displayCapture: false,
	geolocation: false,
	gyroscope: false,
	hid: false,
	magnetometer: false,
	microphone: false,
	midi: false,
	payment: false,
	serial: false,
	usb: false,
};

/** The `/api`-mounted tree — the `hc<AppType>` type root. */
const typedApp = new Hono<AppEnv>().route('/api', api);
/** Every `/api` route with its input and output types. */
export type AppType = typeof typedApp;

/** Builds the whole app: probes, headers, `/api` and the zones. A new instance per call, so tests get their own. */
export function createApp() {
	const app = new Hono<AppEnv>();

	app.route('/', healthRouter);

	// Every request gets an id, sent back as `X-Request-Id` and kept with what admin did (`lib/activity`), so a report
	// of a failure can be matched to its log line. A client's own is kept only when it's word characters, `-` and `=`,
	// at most 64 (Hono's check): nothing in it can break a log line.
	app.use('*', requestId({ limitLength: 64 }));

	app.use(
		'*',
		secureHeaders({
			crossOriginResourcePolicy: false,
			crossOriginOpenerPolicy: 'same-origin',
			referrerPolicy: 'strict-origin-when-cross-origin',
			permissionsPolicy: PERMISSIONS_POLICY,
		}),
	);

	// Generated from the routes once per process; the same for everyone, so cached publicly.
	app.get('/api/openapi.json', async (c) => {
		c.header('Cache-Control', 'public, max-age=3600');
		return c.json(await specFor(typedApp as never));
	});
	app.route('/api', api);
	app.all('/api/*', (c) => c.json({ error: { code: 'not_found', message: 'Not found.' } }, 404));

	// The articles as RSS; without an X API token, nothing here (the zone's 404 for an unknown file).
	app.get('/feed.xml', async (c, next) => {
		if (!articlesEnabled()) return next();
		const list = await articles();
		if (!list) return c.text('The articles aren’t available right now.', 503);
		c.header('Cache-Control', `public, max-age=${ARTICLES_TTL_MS / 1000}`);
		return c.body(articlesFeed(list.articles), 200, { 'Content-Type': 'application/rss+xml; charset=utf-8' });
	});

	app.get(
		'*',
		async (c) =>
			(await serveSpa(c.req.raw, articlesEnabled() ? [] : ['/articles'], PAGE_SHELLS)) ?? c.text('Not Found', 404),
	);

	app.onError(renderError);

	return app;
}

/**
 * `app.onError`: anything a route throws as `{ error: { code, message } }`, like every other refusal. Hono's own (a
 * malformed JSON body is a 400) keep their status; anything else is a 500 whose cause is logged, never told.
 */
export function renderError(error: Error, c: Context): Response {
	if (error instanceof HTTPException && error.status < 500) {
		const code = error.status === 413 ? 'payload_too_large' : 'invalid_request';
		return c.json({ error: { code, message: 'That request couldn’t be read.' } }, error.status);
	}
	console.error('Unhandled error', error);
	return c.json({ error: { code: 'internal_error', message: 'Something went wrong.' } }, 500);
}
