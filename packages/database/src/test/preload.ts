/**
 * `bun test`'s preload in every package that touches the database (`bunfig.toml`): a clean, migrated test database
 * before any test runs.
 *
 * @module test/preload
 */

import { prepareTestDatabase } from '@raineworks/database/test/database';

await prepareTestDatabase();
