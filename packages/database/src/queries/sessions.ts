/**
 * `admin_sessions`: who's signed in to admin, found by their token's SHA-256 (the token itself is never stored).
 *
 * @module queries/sessions
 */

import type { AdminSession, NewAdminSession } from '@raineworks/database/contracts/site';
import { type BunSql, first } from '@raineworks/database/queries/common';
import '@raineworks/tools/prototypes';

const COLUMNS = (sql: BunSql) => sql`
	id, created_at AS "createdAt", email::text AS email, name, expires_at AS "expiresAt", last_seen_at AS "lastSeenAt",
	host(ip_address) AS "ipAddress", user_agent AS "userAgent"
`;

/** The sessions' queries, bound to `sql`. */
export function createSessionQueries(sql: BunSql) {
	return {
		/** Starts a session; resolves to it. */
		async create(input: NewAdminSession): Promise<AdminSession> {
			const [row] = await sql<AdminSession[]>`
				INSERT INTO admin_sessions (token_hash, email, name, expires_at, ip_address, user_agent)
				VALUES (
					${input.tokenHash}, ${input.email}, ${input.name}, ${input.expiresAt}, ${input.ipAddress ?? null}::inet,
					${input.userAgent ?? null}
				)
				RETURNING ${COLUMNS(sql)}
			`;
			if (!row) throw new Error('The session wasn’t stored.');
			return row;
		},

		/** The session whose token hashes to `tokenHash`, if it hasn't expired; `null` otherwise. */
		async findActive(tokenHash: string): Promise<AdminSession | null> {
			return first(
				await sql<AdminSession[]>`
					SELECT ${COLUMNS(sql)} FROM admin_sessions WHERE token_hash = ${tokenHash} AND expires_at > NOW()
				`,
			);
		},

		/** Notes the session was just used, at most once a minute (so every request isn't a write). */
		async touch(id: string): Promise<void> {
			await sql`
				UPDATE admin_sessions SET last_seen_at = NOW()
				WHERE id = ${id}::uuid AND last_seen_at < NOW() - INTERVAL '1 minute'
			`;
		},

		/** Ends the session whose token hashes to `tokenHash`; resolves to whether there was one. */
		async remove(tokenHash: string): Promise<boolean> {
			const rows = await sql`DELETE FROM admin_sessions WHERE token_hash = ${tokenHash} RETURNING id`;
			return !rows.isEmpty();
		},

		/** Deletes every expired session; resolves to how many. */
		async prune(): Promise<number> {
			const rows = await sql`DELETE FROM admin_sessions WHERE expires_at <= NOW() RETURNING id`;
			return rows.length;
		},
	};
}
