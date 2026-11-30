/**
 * Validated environment for `@raineworks/database`'s own scripts and tests (`bun run migrate`, the test preload).
 * Services don't read it: each passes its own `DATABASE_URL` (from its own `lib/env`) to `createDatabase`.
 *
 * Loads `packages/database/.env.local` (or `.env.test` under `bun test`) before parsing.
 *
 * @module env
 */

import { join } from 'node:path';

import { baseEnvSchema, loadEnvFiles, parseEnv } from '@raineworks/tools/env';
import { z } from 'zod';

loadEnvFiles(join(import.meta.dir, '..'));

/** A PostgreSQL connection URL. */
export const databaseUrlSchema = z
	.string()
	.trim()
	.regex(/^postgres(?:ql)?:\/\//, 'A PostgreSQL URL starts with postgres:// or postgresql://.');

/** The settings: the database to migrate (as its owner), and the tests' own. */
export const envSchema = baseEnvSchema.extend({
	/** The database `bun run migrate` works on, as its owner. Unset only where nothing migrates (tests use the next). */
	DATABASE_URL: databaseUrlSchema.optional(),
	/** The tests' database (`src/test/preload.ts`): made when it's missing, emptied and migrated by every run. */
	TEST_DATABASE_URL: databaseUrlSchema.optional(),
});

/** The parsed settings. */
export type DatabaseEnv = z.infer<typeof envSchema>;

/** Settings parsed once, at import: importing the module throws a `ZodError` when they are invalid. */
export const env: DatabaseEnv = parseEnv(envSchema);
