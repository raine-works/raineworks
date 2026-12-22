/**
 * Process entrypoint: `bun run src/main.ts`, and the compile target for the standalone binary. Starts the HTTP server
 * and stops it gracefully on SIGINT / SIGTERM.
 *
 * @module main
 */

import { createApp } from '@raineworks/server/app';
import { adoptLegacyAnnouncement } from '@raineworks/server/lib/announcements';
import { closeDatabase, migrate } from '@raineworks/server/lib/db';
import { env } from '@raineworks/server/lib/env';
import { registerGracefulShutdown } from '@raineworks/server/lib/shutdown';
import '@raineworks/tools/prototypes';

// Pending migrations first (as the database's owner, when DATABASE_MIGRATE_URL is set): what's served needs them.
const applied = await migrate();
if (!applied.isEmpty()) console.log(`Applied migrations: ${applied.join(', ')}.`);

// The one announcement from before they had schedules. The site is served whether or not that works.
const { error: notAdopted } = await adoptLegacyAnnouncement().tryCatch();
if (notAdopted) console.warn(`Couldn’t move the announcement from before: ${notAdopted.message}`);

const app = createApp();

const server = Bun.serve({
	// Loopback only in development and tests, every interface otherwise (`lib/env`).
	hostname: env.HOST,
	port: env.PORT,
	fetch: app.fetch,
	idleTimeout: 30,
});

registerGracefulShutdown({ server, drainMs: env.SHUTDOWN_DRAIN_MS, onStopped: closeDatabase });
console.log(`raineworks server listening on ${server.url.href}`);
