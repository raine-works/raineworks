/**
 * `site_settings`: what admin sets for the site, by key. Values are JSON, validated by whoever reads them.
 *
 * @module queries/settings
 */

import type { SiteSetting } from '@raineworks/database/contracts/site';
import { type BunSql, first } from '@raineworks/database/queries/common';
import '@raineworks/tools/prototypes';

/** The settings' queries, bound to `sql`. */
export function createSettingQueries(sql: BunSql) {
	return {
		/** The setting under `key`, or `null` when it isn't set. */
		async get(key: string): Promise<SiteSetting | null> {
			return first(
				await sql<SiteSetting[]>`
					SELECT key, value, updated_at AS "updatedAt", updated_by::text AS "updatedBy" FROM site_settings
					WHERE key = ${key}
				`,
			);
		},

		/** Sets `key` to `value`, as `updatedBy`; resolves to the setting. */
		async set(key: string, value: unknown, updatedBy: string): Promise<SiteSetting> {
			const [row] = await sql<SiteSetting[]>`
				INSERT INTO site_settings (key, value, updated_by) VALUES (${key}, ${JSON.stringify(value)}::text::jsonb, ${updatedBy})
				ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by
				RETURNING key, value, updated_at AS "updatedAt", updated_by::text AS "updatedBy"
			`;
			if (!row) throw new Error('The setting wasn’t stored.');
			return row;
		},

		/** Unsets `key`; resolves to whether it was set. */
		async remove(key: string): Promise<boolean> {
			const rows = await sql`DELETE FROM site_settings WHERE key = ${key} RETURNING key`;
			return !rows.isEmpty();
		},
	};
}
