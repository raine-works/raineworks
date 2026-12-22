import { describe, expect, test } from 'bun:test';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

import { MIGRATION_FILES } from '@raineworks/database/migrations/index';
import { MIGRATIONS, Migrator, parseMigration } from '@raineworks/database/migrator';
import { testDatabase } from '@raineworks/database/test/database';
import '@raineworks/tools/prototypes';

describe('the migrations', () => {
	test('are every file in the folder, listed once, in order', () => {
		const files = readdirSync(join(import.meta.dir, 'migrations'))
			.filter((name) => name.endsWith('.sql'))
			.map((name) => name.slice(0, -'.sql'.length))
			.sort();
		expect(MIGRATION_FILES.map(({ name }) => name)).toEqual(files);
	});

	test('each have an up and a down', () => {
		for (const migration of MIGRATIONS) {
			expect(migration.up.length).toBeGreaterThan(0);
			expect(migration.down.length).toBeGreaterThan(0);
		}
	});

	test('a file without its sections, or with them the wrong way round, is refused', () => {
		expect(() => parseMigration('0009_x', 'SELECT 1;')).toThrow('needs an "-- up" line');
		expect(() => parseMigration('0009_x', '-- down\nSELECT 1;\n-- up\nSELECT 1;')).toThrow('needs an "-- up" line');
		expect(() => parseMigration('0009_x', '-- up\n\n-- down\nSELECT 1;')).toThrow('each need some SQL');
		expect(() => parseMigration('9_x', '-- up\nSELECT 1;\n-- down\nSELECT 1;')).toThrow('NNNN_snake_case');
	});

	test('roll back, every one, and apply again', async () => {
		const migrator = new Migrator(testDatabase().sql);
		expect((await migrator.status()).pending).toEqual([]);
		const rolledBack: string[] = [];
		for (let name = await migrator.down(); name !== null; name = await migrator.down()) rolledBack.push(name);
		expect(rolledBack).toEqual(MIGRATIONS.map(({ name }) => name).reverse());
		expect(await migrator.up()).toEqual(MIGRATIONS.map(({ name }) => name));
		expect(await migrator.up()).toEqual([]);
	});

	test('say what’s pending read only: everything, where nothing has run yet', async () => {
		const empty = testDatabase().sql;
		const { error } = await empty
			.begin(async (tx) => {
				await tx.unsafe('CREATE SCHEMA nothing_here; SET LOCAL search_path = nothing_here');
				await tx.unsafe('ALTER TABLE core.migrations RENAME TO migrations_hidden');
				expect(await new Migrator(tx as unknown as typeof empty).pending()).toEqual(MIGRATIONS.map(({ name }) => name));
				throw new Error('rollback');
			})
			.tryCatch();
		if (error && error.message !== 'rollback') throw error;
		expect(await new Migrator(empty).pending()).toEqual([]);
	});

	test('apply only after the latest applied: one numbered before it is refused, by name', async () => {
		const late = parseMigration('0002_aaa_late', '-- up\nSELECT 1;\n-- down\nSELECT 1;');
		const migrator = new Migrator(testDatabase().sql, [...MIGRATIONS, late]);
		await expect(migrator.up()).rejects.toThrow(`0002_aaa_late would apply after ${MIGRATIONS.at(-1)?.name}`);
	});

	test('a migration that fails changes nothing', async () => {
		const broken = parseMigration(
			'9999_broken',
			'-- up\nCREATE TABLE half_done (id int);\nSELECT no_such_function();\n-- down\nDROP TABLE half_done;',
		);
		const migrator = new Migrator(testDatabase().sql, [...MIGRATIONS, broken]);
		await expect(migrator.up()).rejects.toThrow();
		const [table] = await testDatabase().sql`SELECT to_regclass('public.half_done') AS name`;
		expect(table.name).toBeNull();
		expect((await migrator.status()).pending).toEqual(['9999_broken']);
	});
});
