/**
 * `core.cache`: expiring key/value rows. Every read filters on `expires_at`, and TTLs are added to the database's
 * clock, so every replica agrees on when something expires.
 *
 * | Method | Use |
 * | --- | --- |
 * | `set(key, value, ttlMs)` | upsert with a fresh expiry |
 * | `get(key)` | read, if it hasn't expired |
 * | `consume(key)` | read and delete in one statement: **the** way to use a one-time value (a SAML request id) |
 * | `claim(key, value, ttlMs)` | store only if nothing live is there, in one statement: remember a value is used |
 * | `bumpCounter(key, windowMs)` | a fixed-window counter in one upsert (rate limits); an expired window restarts |
 * | `remove(key)` / `prune()` | delete one / sweep everything expired |
 *
 * @module queries/cache
 */

import type { Counter } from '@raineworks/database/contracts/core';
import { type BunSql, first } from '@raineworks/database/queries/common';
import '@raineworks/tools/prototypes';

/** The cache's queries, bound to `sql`. */
export function createCacheQueries(sql: BunSql) {
	return {
		/** Stores `value` under `key` for `ttlMs`, replacing what was there. */
		async set(key: string, value: unknown, ttlMs: number): Promise<void> {
			await sql`
				INSERT INTO core.cache (key, value, expires_at)
				VALUES (${key}, ${JSON.stringify(value)}::text::jsonb, NOW() + ${ttlMs} * INTERVAL '1 millisecond')
				ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, expires_at = EXCLUDED.expires_at
			`;
		},

		/** What's under `key`, or `null` when there's nothing or it has expired. */
		async get<T = unknown>(key: string): Promise<T | null> {
			const row = first(
				await sql<{ value: T }[]>`SELECT value FROM core.cache WHERE key = ${key} AND expires_at > NOW()`,
			);
			return row?.value ?? null;
		},

		/**
		 * What's under `key`, deleted in the same statement, or `null`: of two callers racing for it, exactly one gets
		 * it.
		 */
		async consume<T = unknown>(key: string): Promise<T | null> {
			const row = first(
				await sql<{ value: T; live: boolean }[]>`
					DELETE FROM core.cache WHERE key = ${key} RETURNING value, expires_at > NOW() AS live
				`,
			);
			return row?.live ? row.value : null;
		},

		/**
		 * Counts one more under `key` in a fixed window of `windowMs`, starting a new window once the last has ended,
		 * and says the count so far and when the window ends. One statement, so concurrent requests never lose a count.
		 */
		async bumpCounter(key: string, windowMs: number): Promise<Counter> {
			const [row] = await sql<{ count: number; resetAt: Date }[]>`
				INSERT INTO core.cache (key, value, expires_at)
				VALUES (${key}, '1'::jsonb, NOW() + ${windowMs} * INTERVAL '1 millisecond')
				ON CONFLICT (key) DO UPDATE SET
					value = CASE WHEN core.cache.expires_at > NOW()
						THEN to_jsonb(core.cache.value::int + 1) ELSE '1'::jsonb END,
					expires_at = CASE WHEN core.cache.expires_at > NOW()
						THEN core.cache.expires_at ELSE EXCLUDED.expires_at END
				RETURNING value::int AS count, expires_at AS "resetAt"
			`;
			if (!row) throw new Error('The counter wasn’t written.');
			return row;
		},

		/**
		 * Stores `value` under `key` for `ttlMs` only if nothing live is there, in one statement; resolves to whether it
		 * did. Of callers racing to claim the same key, exactly one gets `true` (a SAML assertion's id: used once).
		 */
		async claim(key: string, value: unknown, ttlMs: number): Promise<boolean> {
			const rows = await sql`
				INSERT INTO core.cache (key, value, expires_at)
				VALUES (${key}, ${JSON.stringify(value)}::text::jsonb, NOW() + ${ttlMs} * INTERVAL '1 millisecond')
				ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, expires_at = EXCLUDED.expires_at
					WHERE core.cache.expires_at <= NOW()
				RETURNING key
			`;
			return !rows.isEmpty();
		},

		/** Deletes `key`. */
		async remove(key: string): Promise<void> {
			await sql`DELETE FROM core.cache WHERE key = ${key}`;
		},

		/** Deletes every expired row; resolves to how many. */
		async prune(): Promise<number> {
			const rows = await sql`DELETE FROM core.cache WHERE expires_at <= NOW() RETURNING key`;
			return rows.length;
		},
	};
}
