/**
 * `@raineworks/database`: the site's PostgreSQL, through Bun's native driver. Hand-written SQL in typed query
 * namespaces (`queries/*`), hand-written migrations (`migrations/*`, run by `Migrator`). Reasoning and how-tos:
 * docs/database.md.
 *
 * @module index
 */

export { createDatabase, Database, type DatabaseOptions } from '@raineworks/database/client';
export * from '@raineworks/database/contracts/index';
export {
	MIGRATIONS,
	type Migration,
	type MigrationStatus,
	Migrator,
	parseMigration,
} from '@raineworks/database/migrator';
