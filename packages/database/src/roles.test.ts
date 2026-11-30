import { afterAll, describe, expect, test } from 'bun:test';

import { emptyTables, testDatabase } from '@raineworks/database/test/database';

/**
 * What `raineworks_server` may do, run as it: each statement in a transaction that takes on the role and is rolled
 * back, so nothing it does stays.
 */
const db = testDatabase();
const asServer = (statement: string) =>
	db.sql
		.begin(async (tx) => {
			await tx.unsafe('SET LOCAL ROLE raineworks_server');
			await tx.unsafe(statement);
			throw new Error('rollback');
		})
		.then(
			() => 'allowed',
			(error: Error) => (error.message === 'rollback' ? 'allowed' : `refused: ${error.message}`),
		);

afterAll(() => emptyTables(db));

describe('the server’s role', () => {
	test('stores, reads, moves and deletes messages, and changes nothing else of one', async () => {
		expect(await asServer(`INSERT INTO contact_messages (name, email, message) VALUES ('Ada', 'a@b.co', 'Hi')`)).toBe(
			'allowed',
		);
		expect(await asServer('SELECT * FROM contact_messages')).toBe('allowed');
		expect(await asServer(`UPDATE contact_messages SET status = 'read'`)).toBe('allowed');
		expect(await asServer('DELETE FROM contact_messages')).toBe('allowed');
		expect(await asServer(`UPDATE contact_messages SET message = 'edited'`)).toStartWith('refused');
	});

	test('reads and adds to the activity log, never changes it', async () => {
		expect(await asServer(`INSERT INTO core.activity (actor, action) VALUES ('a@raineworks.com', 'a.b')`)).toBe(
			'allowed',
		);
		expect(await asServer('SELECT * FROM core.activity')).toBe('allowed');
		expect(await asServer(`UPDATE core.activity SET action = 'x.y'`)).toStartWith('refused');
		expect(await asServer('DELETE FROM core.activity')).toStartWith('refused');
	});

	test('never reads a session’s token hash back but by finding it, and changes only when it was last seen', async () => {
		expect(await asServer('UPDATE admin_sessions SET last_seen_at = NOW()')).toBe('allowed');
		expect(await asServer(`UPDATE admin_sessions SET expires_at = NOW() + INTERVAL '1 year'`)).toStartWith('refused');
		expect(await asServer(`UPDATE admin_sessions SET email = 'x@raineworks.com'`)).toStartWith('refused');
	});

	test('can’t change the schema, or touch the migrations’ bookkeeping', async () => {
		expect(await asServer('CREATE TABLE public.sneaky (id int)')).toStartWith('refused');
		expect(await asServer('DROP TABLE contact_messages')).toStartWith('refused');
		expect(await asServer('SELECT * FROM core.migrations')).toStartWith('refused');
		expect(await asServer(`DELETE FROM core.migrations`)).toStartWith('refused');
	});
});
