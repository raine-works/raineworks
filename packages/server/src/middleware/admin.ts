/**
 * Admin's guard, on every `/api/admin` route:
 *
 * - **Who's asking.** The session cookie must name a live session of an admin's address (`lib/session`): otherwise a
 *   401 `unauthorized`, never a quiet downgrade. Its identity is `c.var.admin` for the route.
 * - **From where, for a change.** A request that changes anything (not `GET` / `HEAD`) must say it comes from the
 *   site's own origin (`Origin`, which browsers always send with such a request): otherwise a 403 `forbidden`. With the
 *   cookie's `SameSite=Lax`, another site can't make a signed-in admin's browser change anything.
 * - **Never cached** (`Cache-Control: no-store`): what admin reads is no one else's.
 *
 * @module middleware/admin
 */

import { env } from '@raineworks/server/lib/env';
import { errorResponse, type RouteResponse } from '@raineworks/server/lib/openapi';
import { readSession } from '@raineworks/server/lib/session';
import type { AdminEnv } from '@raineworks/server/types';
import { createMiddleware } from 'hono/factory';

/** The 401 every admin route documents. */
export const unauthorized: RouteResponse = errorResponse(
	'Not signed in to admin, or the session has ended.',
	'unauthorized',
);
/** The 403 every admin route that changes something documents. */
export const forbidden: RouteResponse = errorResponse('The request didn’t come from the site itself.', 'forbidden');

/** Whether a request with this method changes anything. */
const changes = (method: string): boolean => !['GET', 'HEAD', 'OPTIONS'].includes(method);

/** Requires a signed-in admin, and the site's own origin for a change (see the module). */
export const requireAdmin = createMiddleware<AdminEnv>(async (c, next) => {
	c.header('Cache-Control', 'no-store');
	if (changes(c.req.method) && c.req.header('origin') !== new URL(env.PUBLIC_URL).origin) {
		return c.json({ error: { code: 'forbidden', message: 'That request didn’t come from the site.' } }, 403);
	}
	const admin = await readSession(c);
	if (!admin) return c.json({ error: { code: 'unauthorized', message: 'Sign in to admin first.' } }, 401);
	c.set('admin', admin);
	await next();
});
