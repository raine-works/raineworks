/**
 * A typed PostgreSQL client on Bun's native driver (`bun:sql`).
 *
 * A {@link Database} wraps one SQL handle (the pool, or a transaction) and has a query namespace per table:
 * `db.messages.list(…)`, `db.activity.record(…)`. Inside `db.transaction((tx) => …)` the same namespaces are bound to
 * the transaction, so a change and its activity entry commit together or not at all:
 *
 * ```ts
 * await db.transaction(async (tx) => {
 * 	await tx.messages.setStatus(id, 'archived');
 * 	await tx.activity.record({ actor, action: 'message.archive', targetType: 'message', targetId: id });
 * });
 * ```
 *
 * Every connection runs in UTC.
 *
 * @module client
 */

import {
	type BunSql,
	createActivityQueries,
	createAnnouncementQueries,
	createCacheQueries,
	createMessageQueries,
	createSessionQueries,
	createSettingQueries,
} from '@raineworks/database/queries/index';
import { SQL } from 'bun';

/** How {@link createDatabase} opens its pool; each field's default is noted beside it. */
export interface DatabaseOptions {
	/** Most connections at once. Default 10. */
	max?: number;
	/** Seconds before an idle connection is closed. Default 30. */
	idleTimeout?: number;
	/** Seconds to wait for a connection before failing. Default 5. */
	connectionTimeout?: number;
}

/** A handle (the pool, or a transaction) with a query namespace per table. Build the root with {@link createDatabase}. */
export class Database {
	/** The raw handle: for code inside this package (and its tests) only. */
	readonly sql: BunSql;
	readonly activity;
	readonly announcements;
	readonly cache;
	readonly messages;
	readonly sessions;
	readonly settings;

	constructor(sql: BunSql) {
		this.sql = sql;
		this.activity = createActivityQueries(sql);
		this.announcements = createAnnouncementQueries(sql);
		this.cache = createCacheQueries(sql);
		this.messages = createMessageQueries(sql);
		this.sessions = createSessionQueries(sql);
		this.settings = createSettingQueries(sql);
	}

	/** Runs `fn` in a transaction (a savepoint inside one): committed when it resolves, rolled back when it throws. */
	transaction<T>(fn: (tx: Database) => Promise<T>): Promise<T> {
		return this.sql.begin((tx) => fn(new Database(tx as unknown as BunSql))) as Promise<T>;
	}

	/** Resolves once the database answers a query; rejects when it doesn't (the server's readiness probe). */
	async ping(): Promise<void> {
		await this.sql`SELECT 1`;
	}

	/** Closes the pool, letting queries in flight finish first (at most `timeout` seconds, default 5). */
	async close(timeout = 5): Promise<void> {
		await this.sql.close({ timeout });
	}
}

/** A {@link Database} on a new pool to `url`. Connecting is lazy: the first query opens the first connection. */
export function createDatabase(url: string, options: DatabaseOptions = {}): Database {
	const sql = new SQL({
		url,
		max: options.max ?? 10,
		idleTimeout: options.idleTimeout ?? 30,
		connectionTimeout: options.connectionTimeout ?? 5,
		connection: { TimeZone: 'UTC' },
	});
	return new Database(sql);
}
