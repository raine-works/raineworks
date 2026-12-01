/**
 * `bun run migrate [up | down | status]` (at the root, or in this package): migrates `DATABASE_URL` (as its owner).
 * `up` (the default) applies what's pending, `down` rolls back the latest, `status` lists both. In production the
 * server migrates as it starts (`DATABASE_MIGRATE_URL`), so this is for development.
 *
 * @module scripts/migrate
 */

import { env } from '@raineworks/database/env';
import { Migrator } from '@raineworks/database/migrator';
import { SQL } from 'bun';
import '@raineworks/tools/prototypes';

const command = Bun.argv[2] ?? 'up';
if (!['up', 'down', 'status'].includes(command)) {
	console.error('Usage: bun run migrate [up | down | status]');
	process.exit(2);
}
if (!env.DATABASE_URL) {
	console.error('Set DATABASE_URL (packages/database/.env.local; `bun run dev:init` writes it).');
	process.exit(2);
}

const sql = new SQL({ url: env.DATABASE_URL, max: 1 });
const migrator = new Migrator(sql);
if (command === 'up') {
	const applied = await migrator.up();
	console.log(applied.isEmpty() ? 'Nothing to apply.' : `Applied ${applied.join(', ')}.`);
} else if (command === 'down') {
	const rolledBack = await migrator.down();
	console.log(rolledBack ? `Rolled back ${rolledBack}.` : 'Nothing to roll back.');
} else {
	const { applied, pending } = await migrator.status();
	for (const { name, appliedAt } of applied) console.log(`applied  ${name}  ${appliedAt.toISOString()}`);
	for (const name of pending) console.log(`pending  ${name}`);
}
await sql.close();
