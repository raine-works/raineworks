/**
 * `core.activity`: the append-only trail of what admin did. Recorded in the transaction of the change it's about
 * (`tx.activity.record`), so there's never a change without its entry, or an entry for a change that rolled back.
 *
 * @module queries/activity
 */

import type { ActivityEntry, NewActivity } from '@raineworks/database/contracts/core';
import { type BunSql, pageSize } from '@raineworks/database/queries/common';

const COLUMNS = (sql: BunSql) => sql`
	id, created_at AS "createdAt", actor, action, target_type AS "targetType", target_id AS "targetId", metadata,
	request_id AS "requestId", host(ip_address) AS "ipAddress", user_agent AS "userAgent"
`;

/** The activity log's queries, bound to `sql`. */
export function createActivityQueries(sql: BunSql) {
	return {
		/** Adds an entry; resolves to it. */
		async record(entry: NewActivity): Promise<ActivityEntry> {
			const [row] = await sql<ActivityEntry[]>`
				INSERT INTO core.activity (actor, action, target_type, target_id, metadata, request_id, ip_address, user_agent)
				VALUES (
					${entry.actor}, ${entry.action}, ${entry.targetType ?? null}, ${entry.targetId ?? null},
					${JSON.stringify(entry.metadata ?? {})}::text::jsonb, ${entry.requestId ?? null}, ${entry.ipAddress ?? null}::inet,
					${entry.userAgent ?? null}
				)
				RETURNING ${COLUMNS(sql)}
			`;
			if (!row) throw new Error('The activity entry wasn’t written.');
			return row;
		},

		/** The newest entries first, `limit` at a time (at most 100), older than the entry `before` when it's given. */
		async list(options: { before?: string; limit?: number } = {}): Promise<ActivityEntry[]> {
			return sql<ActivityEntry[]>`
				SELECT ${COLUMNS(sql)} FROM core.activity
				WHERE ${options.before ?? null}::uuid IS NULL OR id < ${options.before ?? null}::uuid
				ORDER BY id DESC
				LIMIT ${pageSize(options.limit)}
			`;
		},
	};
}
