/**
 * Schema migrations: hand-written `src/migrations/NNNN_name.sql` files, each an `-- up` section and a `-- down` one,
 * applied in order and recorded in `core.migrations`.
 *
 * - Each runs in one transaction with its bookkeeping row, so a migration that fails changes nothing.
 * - An advisory lock serialises runners: two servers starting at once apply each migration once.
 * - Each waits at most {@link LOCK_TIMEOUT} for a table's lock, so a migration never stalls the site's queries behind
 *   it: it fails instead, to be run again when it's quieter.
 * - Migrations apply after every one already applied: a pending one numbered before the latest applied (a branch merged
 *   after a later one shipped) is refused by name. Renumber it after the latest.
 * - A shipped migration is never edited: fix forward with a new one.
 *
 * @module migrator
 */

import { MIGRATION_FILES } from '@raineworks/database/migrations/index';
import type { SQL } from 'bun';
import '@raineworks/tools/prototypes';

/** A migration, parsed. */
export interface Migration {
	/** Its file name without `.sql` (`0003_site`): the order it applies in, and what `core.migrations` records. */
	name: string;
	up: string;
	down: string;
}

/** What a migration's file name looks like: four digits, then a snake_case name. */
export const MIGRATION_NAME = /^\d{4}_[a-z0-9]+(?:_[a-z0-9]+)*$/;

/** How long a migration waits for a lock before it fails rather than holding up the site. */
export const LOCK_TIMEOUT = '5s';

/** The advisory lock every runner takes (any number unique to this): `hashtext('raineworks:migrations')`. */
const LOCK_KEY = 'raineworks:migrations';

/**
 * A migration's file, parsed: what's after its `-- up` line, and what's after its `-- down` line.
 *
 * @throws when either is missing or empty, or they're the wrong way round.
 */
export function parseMigration(name: string, text: string): Migration {
	if (!MIGRATION_NAME.test(name)) throw new Error(`${name}: a migration is named NNNN_snake_case.`);
	const up = /^--\s*up\s*$/m.exec(text);
	const down = /^--\s*down\s*$/m.exec(text);
	if (!up || !down || down.index < up.index) throw new Error(`${name}: needs an "-- up" line, then a "-- down" line.`);
	const upSql = text.slice(up.index + up[0].length, down.index).trim();
	const downSql = text.slice(down.index + down[0].length).trim();
	if (upSql.isEmpty() || downSql.isEmpty()) throw new Error(`${name}: its up and its down each need some SQL.`);
	return { name, up: upSql, down: downSql };
}

/** Every migration, parsed, in order. */
export const MIGRATIONS: readonly Migration[] = MIGRATION_FILES.map(({ name, text }) => parseMigration(name, text));

/** Where a database stands: what's applied (in order, with when) and what's still to apply. */
export interface MigrationStatus {
	applied: { name: string; appliedAt: Date }[];
	pending: string[];
}

/** Runs migrations against `sql`, which must be the schema's owner. */
export class Migrator {
	constructor(
		private readonly sql: SQL,
		private readonly migrations: readonly Migration[] = MIGRATIONS,
	) {}

	/** Applies every pending migration in order; resolves to the names it applied. */
	async up(): Promise<string[]> {
		return this.locked(async (sql) => {
			const applied = await this.appliedNames(sql);
			const latest = applied.at(-1);
			const pending = this.migrations.filter(({ name }) => !applied.includes(name));
			const early = pending.filter(({ name }) => latest !== undefined && name < latest);
			if (!early.isEmpty()) {
				throw new Error(
					`${early.map(({ name }) => name).join(', ')} would apply after ${latest}, a later migration: renumber it after ${latest}.`,
				);
			}
			for (const migration of pending) {
				await sql.begin(async (tx) => {
					await tx.unsafe(`SET LOCAL lock_timeout = '${LOCK_TIMEOUT}'`);
					await tx.unsafe(migration.up);
					await tx`INSERT INTO core.migrations (name) VALUES (${migration.name})`;
				});
			}
			return pending.map(({ name }) => name);
		});
	}

	/** Rolls back the latest applied migration; resolves to its name, or `null` when none is applied. */
	async down(): Promise<string | null> {
		return this.locked(async (sql) => {
			const latest = (await this.appliedNames(sql)).at(-1);
			if (latest === undefined) return null;
			const migration = this.migrations.find(({ name }) => name === latest);
			if (!migration) throw new Error(`${latest} is applied, but there's no such migration here to roll back.`);
			await sql.begin(async (tx) => {
				await tx.unsafe(`SET LOCAL lock_timeout = '${LOCK_TIMEOUT}'`);
				// Its bookkeeping row goes first: `0001_core`'s down drops the schema it's in.
				await tx`DELETE FROM core.migrations WHERE name = ${latest}`;
				await tx.unsafe(migration.down);
			});
			return latest;
		});
	}

	/**
	 * What's still to apply, read only: no lock, no bookkeeping table made, so a login that may only read
	 * `core.migrations` (the server's, `0004_migrations_read`) can ask. Everything is pending where nothing has run yet.
	 */
	async pending(): Promise<string[]> {
		const [{ exists } = { exists: false }] = await this.sql<{ exists: boolean }[]>`
			SELECT to_regclass('core.migrations') IS NOT NULL AS exists
		`;
		const applied = exists ? await this.appliedNames(this.sql) : [];
		return this.migrations.filter(({ name }) => !applied.includes(name)).map(({ name }) => name);
	}

	/** What's applied, and what's pending (as the owner: it makes the bookkeeping table if it's missing). */
	async status(): Promise<MigrationStatus> {
		return this.locked(async (sql) => {
			const rows = await sql<{ name: string; appliedAt: Date }[]>`
				SELECT name, applied_at AS "appliedAt" FROM core.migrations ORDER BY name
			`;
			const names = rows.map(({ name }) => name);
			return {
				applied: [...rows],
				pending: this.migrations.filter(({ name }) => !names.includes(name)).map(({ name }) => name),
			};
		});
	}

	private async appliedNames(sql: SQL): Promise<string[]> {
		const rows = await sql<{ name: string }[]>`SELECT name FROM core.migrations ORDER BY name`;
		return rows.map(({ name }) => name);
	}

	/** Runs `fn` on one connection holding the runners' advisory lock, with the bookkeeping table in place. */
	private async locked<T>(fn: (sql: SQL) => Promise<T>): Promise<T> {
		const connection = await this.sql.reserve();
		try {
			await connection`SELECT pg_advisory_lock(hashtext(${LOCK_KEY}))`;
			try {
				await connection.unsafe(`
					CREATE SCHEMA IF NOT EXISTS core;
					CREATE TABLE IF NOT EXISTS core.migrations (
						name        text        PRIMARY KEY,
						applied_at  timestamptz NOT NULL DEFAULT NOW()
					);
				`);
				return await fn(connection as unknown as SQL);
			} finally {
				await connection`SELECT pg_advisory_unlock(hashtext(${LOCK_KEY}))`;
			}
		} finally {
			connection.release();
		}
	}
}
