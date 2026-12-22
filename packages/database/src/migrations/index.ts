/// <reference path="../sql.d.ts" />
// The `.sql` declaration travels with this module, so a project that type-checks it from another package (the server)
// knows what importing one gives.

/**
 * Every migration, in the order they apply, as text: imported rather than read from disk, so whatever bundles them
 * (the server's standalone binary) carries them. A new migration is a new `NNNN_name.sql` here and in this list
 * (`migrations.test.ts` fails on a file that isn't listed, or out of order).
 *
 * @module migrations/index
 */

import core from '@raineworks/database/migrations/0001_core.sql' with { type: 'text' };
import roles from '@raineworks/database/migrations/0002_roles.sql' with { type: 'text' };
import site from '@raineworks/database/migrations/0003_site.sql' with { type: 'text' };
import migrationsRead from '@raineworks/database/migrations/0004_migrations_read.sql' with { type: 'text' };
import announcements from '@raineworks/database/migrations/0005_announcements.sql' with { type: 'text' };

/** Each migration's file name (without `.sql`) and its text. */
export const MIGRATION_FILES: readonly { name: string; text: string }[] = [
	{ name: '0001_core', text: core },
	{ name: '0002_roles', text: roles },
	{ name: '0003_site', text: site },
	{ name: '0004_migrations_read', text: migrationsRead },
	{ name: '0005_announcements', text: announcements },
];
