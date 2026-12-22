/**
 * The test database, for any package's tests: made when it's missing, emptied and migrated afresh once per test run
 * (`prepareTestDatabase`, called by each package's preload), then shared by every test in the run. `TEST_DATABASE_URL`
 * says where it is (`.env.test`: the local PostgreSQL from `.docker/compose.yaml`; CI's service container).
 *
 * @module test/database
 */

import { createDatabase, type Database } from '@raineworks/database/client';
import { env } from '@raineworks/database/env';
import { Migrator } from '@raineworks/database/migrator';
import { SQL } from 'bun';

/** Where the tests' database is. */
export function testDatabaseUrl(): string {
	const url = env.TEST_DATABASE_URL;
	if (!url) throw new Error('Set TEST_DATABASE_URL (packages/database/.env.test) to the tests’ database.');
	return url;
}

/**
 * Makes the test database if it's missing, drops everything in it, and applies every migration: a clean, current
 * schema. Refuses a database whose name doesn't end in `_test`, so it never empties a real one.
 */
export async function prepareTestDatabase(url = testDatabaseUrl()): Promise<void> {
	const target = new URL(url);
	const name = decodeURIComponent(target.pathname.slice(1));
	if (!/^[a-z0-9_]+_test$/.test(name))
		throw new Error(`Refusing to empty ${name}: a test database's name ends in _test.`);
	const maintenance = new URL(url);
	maintenance.pathname = '/postgres';
	const admin = new SQL({ url: maintenance.href, max: 1 });
	const [exists] = await admin`SELECT 1 FROM pg_database WHERE datname = ${name}`;
	if (!exists) await admin.unsafe(`CREATE DATABASE "${name}"`);
	await admin.close();

	const sql = new SQL({ url, max: 1 });
	await sql.unsafe(`
		DROP SCHEMA IF EXISTS core CASCADE;
		DROP SCHEMA IF EXISTS public CASCADE;
		CREATE SCHEMA public;
	`);
	await new Migrator(sql).up();
	await sql.close();
}

let shared: Database | null = null;

/** The test run's database (the owner's connection), opened once. */
export function testDatabase(): Database {
	shared ??= createDatabase(testDatabaseUrl(), { max: 5 });
	return shared;
}

/** Empties every table the site writes (not the activity log, which can't be emptied: tests read it by `actor`). */
export async function emptyTables(db: Database = testDatabase()): Promise<void> {
	await db.sql.unsafe('TRUNCATE announcements, contact_messages, admin_sessions, site_settings, core.cache');
}
