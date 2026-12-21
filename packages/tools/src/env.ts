/**
 * What every package's `env` module is built from: the base schema each extends, loading its `.env` files, and
 * parsing them. Packages read settings only through their own `env` module, never `process.env`.
 *
 * @module env
 */

import { existsSync } from 'node:fs';
import { join } from 'node:path';

import '@raineworks/tools/prototypes';
import { z } from 'zod';

/** pino's levels, for `LOG_LEVEL`. */
export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;
/** One of {@link LOG_LEVELS}. */
export const logLevelSchema = z.enum(LOG_LEVELS);

/**
 * Loads package-scoped environment files in priority order. Earlier files
 * win: `process.loadEnvFile` never overwrites a variable that is already set.
 *
 * Under `NODE_ENV=test`, `.env.test` is loaded ahead of `.env.local` so test
 * runs never pick up developer secrets.
 *
 * @param packageDir - Absolute directory path of the package.
 * @param filenames - Optional explicit list of filenames to load.
 */
export function loadEnvFiles(packageDir: string, filenames?: string[]): void {
	const files = filenames ?? (Bun.env.NODE_ENV === 'test' ? ['.env.test', '.env'] : ['.env.local', '.env']);
	for (const filename of files) {
		const envPath = join(packageDir, filename);
		if (existsSync(envPath)) {
			process.loadEnvFile(envPath);
		}
	}
}

/** Base Zod environment schema every package extends. */
export const baseEnvSchema = z.object({
	/** Application runtime environment. Defaults to `"development"`. */
	NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
	LOG_LEVEL: logLevelSchema.optional(),
});

/** A TCP port, from its string in the environment: a whole number from 0 to 65535. */
export const portSchema = z.coerce.number().int().min(0).max(65_535);

/** The settings every package has. */
export type BaseEnv = z.infer<typeof baseEnvSchema>;

/**
 * The environment without its blank settings: a setting set to nothing (or only spaces) is unset, so it gets its
 * default. A platform that passes every variable it knows of (Dokploy's compose, `PORT=${PORT:-}`) passes an empty
 * string for one it has no value for, and `''` would otherwise fail a setting's rules, or worse pass them (`PORT=''`
 * coerces to `0`: a random port).
 */
export function withoutBlanks(rawEnv: Record<string, string | undefined>): Record<string, string> {
	const kept: Record<string, string> = {};
	for (const [name, value] of Object.entries(rawEnv)) {
		if (value !== undefined && !value.trim().isEmpty()) kept[name] = value;
	}
	return kept;
}

/**
 * Parses and validates environment variables against a given Zod schema. Blank settings are unset
 * ({@link withoutBlanks}).
 *
 * @param schema - The Zod schema to validate against.
 * @param rawEnv - Optional raw environment dictionary (defaults to `Bun.env`).
 * @returns Fully validated and typed environment object.
 */
export function parseEnv<T extends z.ZodTypeAny>(
	schema: T,
	rawEnv: Record<string, string | undefined> = Bun.env,
): z.infer<T> {
	return schema.parse(withoutBlanks(rawEnv));
}
