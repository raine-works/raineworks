/**
 * What a PostgreSQL connection URL looks like, for every package's settings. Kept apart from `env`, which loads this
 * package's `.env` files as it's imported: a service importing that would take this package's settings as its own.
 *
 * @module url
 */

import { z } from 'zod';

/** A PostgreSQL connection URL. */
export const databaseUrlSchema = z
	.string()
	.trim()
	.regex(/^postgres(?:ql)?:\/\//, 'A PostgreSQL URL starts with postgres:// or postgresql://.');
