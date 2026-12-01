/**
 * What every query namespace shares: the SQL handle's type, and reading a single row.
 *
 * @module queries/common
 */

import type { SQL } from 'bun';

/** The handle a namespace queries through: the pool, or a transaction's (`db.transaction`). */
export type BunSql = SQL;

/** The first row, or `null` when there's none. */
export const first = <T>(rows: readonly T[]): T | null => rows[0] ?? null;

/** The most rows a list returns at once. */
export const MAX_PAGE = 100;

/** A page size within `1..MAX_PAGE`. */
export const pageSize = (limit: number | undefined, fallback = 50): number =>
	Math.min(MAX_PAGE, Math.max(1, Math.trunc(limit ?? fallback)));
