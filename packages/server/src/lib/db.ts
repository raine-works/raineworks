/**
 * The server's database (`@raineworks/database`): one pool, opened on first use from `DATABASE_URL`, as the server's
 * own login. `migrate()` applies pending migrations as the database's owner (`DATABASE_MIGRATE_URL`) when the server
 * starts.
 *
 * @module lib/db
 */

import { createDatabase, type Database, Migrator } from '@raineworks/database';
import { env } from '@raineworks/server/lib/env';
import { SQL } from 'bun';
import '@raineworks/tools/prototypes';

let pool: Database | null = null;

/** The server's database, opened on first use. */
export function database(): Database {
	pool ??= createDatabase(env.DATABASE_URL, { max: env.PGMAX_POOL });
	return pool;
}

/** Closes the pool, if it was opened (graceful shutdown). */
export async function closeDatabase(): Promise<void> {
	await pool?.close();
	pool = null;
}

/**
 * Applies pending migrations as the database's owner, when `DATABASE_MIGRATE_URL` is set; otherwise only checks there
 * are none, warning when there are (the server then starts, and whatever needs them fails until someone migrates).
 * Resolves to the names applied.
 */
export async function migrate(): Promise<string[]> {
	if (!env.DATABASE_MIGRATE_URL) {
		const { data: pending, error } = await new Migrator(database().sql).pending().tryCatch();
		if (error) console.warn(`Couldn’t tell whether migrations are pending: ${error.message}`);
		else if (!pending.isEmpty()) {
			console.warn(`Migrations are pending (${pending.join(', ')}): set DATABASE_MIGRATE_URL, or run bun run migrate.`);
		}
		return [];
	}
	const owner = new SQL({ url: env.DATABASE_MIGRATE_URL, max: 1 });
	try {
		return await new Migrator(owner).up();
	} finally {
		await owner.close();
	}
}
