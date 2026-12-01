/**
 * What the server's middleware puts on every request's context (`c.var`), for the routes after it.
 *
 * @module types
 */

/** Someone signed in to admin, as `requireAdmin` found them. */
export interface AdminIdentity {
	/** Their session's id (never its token). */
	sessionId: string;
	email: string;
	name: string | null;
	expiresAt: Date;
}

/** The variables every route can read. */
export interface AppVariables {
	/** This request's id: from `X-Request-Id` when the client sent a sane one, else made here; sent back in that header. */
	requestId: string;
}

/** Hono's environment for every route. */
export interface AppEnv {
	Variables: AppVariables;
}

/** Hono's environment for admin's routes: `requireAdmin` has found who's asking. */
export interface AdminEnv {
	Variables: AppVariables & { admin: AdminIdentity };
}
