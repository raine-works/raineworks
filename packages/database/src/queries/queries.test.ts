import { beforeEach, describe, expect, setSystemTime, test } from 'bun:test';

import type { AnnouncementInput } from '@raineworks/database';
import { emptyTables, testDatabase } from '@raineworks/database/test/database';

const db = testDatabase();
beforeEach(() => emptyTables(db));

/** Ages a cache row so it's expired, on the database's clock (what every read compares with). */
const expire = (key: string) =>
	db.sql`UPDATE core.cache SET expires_at = NOW() - INTERVAL '1 second' WHERE key = ${key}`;

describe('the cache', () => {
	test('keeps a value until it expires', async () => {
		await db.cache.set('k', { a: 1 }, 60_000);
		expect(await db.cache.get('k')).toEqual({ a: 1 });
		await expire('k');
		expect(await db.cache.get('k')).toBeNull();
	});

	test('hands a one-time value to exactly one of the callers racing for it', async () => {
		await db.cache.set('once', 'value', 60_000);
		const results = await Promise.all(Array.from({ length: 5 }, () => db.cache.consume('once')));
		expect(results.filter((result) => result === 'value')).toHaveLength(1);
		await db.cache.set('stale', 'value', 60_000);
		await expire('stale');
		expect(await db.cache.consume('stale')).toBeNull();
	});

	test('lets exactly one of the callers racing for a key claim it, and claims it again once it has expired', async () => {
		const claims = await Promise.all(Array.from({ length: 5 }, () => db.cache.claim('assertion', true, 60_000)));
		expect(claims.filter(Boolean)).toHaveLength(1);
		await expire('assertion');
		expect(await db.cache.claim('assertion', true, 60_000)).toBe(true);
	});

	test('counts in fixed windows, concurrent bumps never losing a count, and restarts once one ends', async () => {
		const counts = await Promise.all(Array.from({ length: 10 }, () => db.cache.bumpCounter('n', 60_000)));
		expect(counts.map(({ count }) => count).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
		await expire('n');
		expect((await db.cache.bumpCounter('n', 60_000)).count).toBe(1);
	});

	test('sweeps what’s expired, and only that', async () => {
		await db.cache.set('live', 1, 60_000);
		await db.cache.set('dead', 1, 60_000);
		await expire('dead');
		expect(await db.cache.prune()).toBe(1);
		expect(await db.cache.get('live')).toBe(1);
	});
});

describe('the activity log', () => {
	test('records entries, newest first, a page at a time', async () => {
		const actor = `log-${crypto.randomUUID()}@raineworks.com`;
		const first = await db.activity.record({ actor, action: 'message.archive', targetType: 'message', targetId: 'm1' });
		const second = await db.activity.record({
			actor,
			action: 'cache.clear',
			metadata: { cache: 'docs' },
			ipAddress: '203.0.113.7',
		});
		const [newest, next] = await db.activity.list({ limit: 2 });
		expect(newest).toMatchObject({ id: second.id, metadata: { cache: 'docs' }, ipAddress: '203.0.113.7' });
		expect(next?.id).toBe(first.id);
		expect((await db.activity.list({ before: second.id, limit: 1 }))[0]?.id).toBe(first.id);
	});

	test('can’t be changed, deleted or emptied, even by its owner', async () => {
		const entry = await db.activity.record({ actor: 'raine@raineworks.com', action: 'message.delete' });
		await expect(db.sql`UPDATE core.activity SET action = 'x.y' WHERE id = ${entry.id}`).rejects.toThrow('append-only');
		await expect(db.sql`DELETE FROM core.activity WHERE id = ${entry.id}`).rejects.toThrow('append-only');
		await expect(db.sql`TRUNCATE core.activity`).rejects.toThrow('append-only');
	});

	test('takes only dotted actions', async () => {
		await expect(db.activity.record({ actor: 'raine@raineworks.com', action: 'Delete' })).rejects.toThrow();
	});
});

describe('the contact messages', () => {
	test('are stored new, and listed newest first, by state, a page at a time', async () => {
		const first = await db.messages.create({ name: 'Ada', email: 'ada@example.com', message: 'One', ipAddress: '::1' });
		const second = await db.messages.create({ name: 'Grace', email: 'grace@example.com', message: 'Two' });
		expect(first).toMatchObject({ status: 'new', ipAddress: '::1' });
		expect((await db.messages.list()).map(({ id }) => id)).toEqual([second.id, first.id]);
		expect((await db.messages.list({ before: second.id })).map(({ id }) => id)).toEqual([first.id]);
		await db.messages.setStatus(first.id, 'archived');
		expect((await db.messages.list({ status: 'new' })).map(({ id }) => id)).toEqual([second.id]);
		expect((await db.messages.list({ status: 'archived' })).map(({ id }) => id)).toEqual([first.id]);
		expect(await db.messages.counts()).toEqual({ new: 1, read: 0, archived: 1 });
	});

	test('say what state they were in when moved, and nothing when they’re gone', async () => {
		const message = await db.messages.create({ name: 'Ada', email: 'ada@example.com', message: 'Hi' });
		const moved = await db.messages.setStatus(message.id, 'read');
		expect(moved).toMatchObject({ previous: 'new', message: { id: message.id, status: 'read' } });
		expect(await db.messages.remove(message.id)).toMatchObject({ id: message.id });
		expect(await db.messages.setStatus(message.id, 'archived')).toBeNull();
		expect(await db.messages.remove(message.id)).toBeNull();
		expect(await db.messages.find(message.id)).toBeNull();
	});

	test('keep within the form’s limits, whatever writes them', async () => {
		await expect(db.messages.create({ name: '', email: 'ada@example.com', message: 'Hi' })).rejects.toThrow();
		await expect(
			db.messages.create({ name: 'Ada', email: 'ada@example.com', message: 'x'.repeat(5001) }),
		).rejects.toThrow();
	});

	test('count those that came in since a time', async () => {
		await db.messages.create({ name: 'Ada', email: 'ada@example.com', message: 'Hi' });
		expect(await db.messages.countSince(new Date(Date.now() - 60_000))).toBe(1);
		expect(await db.messages.countSince(new Date(Date.now() + 60_000))).toBe(0);
	});
});

describe('the admin sessions', () => {
	const tokenHash = (fill: string) => fill.repeat(64);

	test('are found by their token’s hash until they expire', async () => {
		const session = await db.sessions.create({
			tokenHash: tokenHash('a'),
			email: 'raine@raineworks.com',
			name: 'Raine',
			expiresAt: new Date(Date.now() + 60_000),
		});
		expect(await db.sessions.findActive(tokenHash('a'))).toMatchObject({
			id: session.id,
			email: 'raine@raineworks.com',
		});
		expect(await db.sessions.findActive(tokenHash('b'))).toBeNull();
		await db.sql`UPDATE admin_sessions SET expires_at = NOW() - INTERVAL '1 second'`;
		expect(await db.sessions.findActive(tokenHash('a'))).toBeNull();
		expect(await db.sessions.prune()).toBe(1);
	});

	test('end when signed out', async () => {
		await db.sessions.create({
			tokenHash: tokenHash('c'),
			email: 'raine@raineworks.com',
			name: null,
			expiresAt: new Date(Date.now() + 60_000),
		});
		expect(await db.sessions.remove(tokenHash('c'))).toBe(true);
		expect(await db.sessions.remove(tokenHash('c'))).toBe(false);
	});

	test('store only a hash: anything else as the token is refused', async () => {
		await expect(
			db.sessions.create({
				tokenHash: 'the-token-itself',
				email: 'raine@raineworks.com',
				name: null,
				expiresAt: new Date(),
			}),
		).rejects.toThrow();
	});
});

describe('announcements', () => {
	const once = {
		text: 'Hi',
		tone: 'info',
		href: null,
		linkText: null,
		startsAt: null,
		endsAt: null,
		repeat: null,
		repeatDays: [],
		repeatUntil: null,
		timeZone: 'UTC',
	} satisfies AnnouncementInput;
	const weekly = {
		...once,
		tone: 'warning',
		href: '/projects',
		linkText: 'See',
		startsAt: '2027-03-14T02:30',
		endsAt: '2027-03-14T17:00',
		repeat: 'weekly',
		repeatDays: [1, 7],
		repeatUntil: '2027-06-30',
		timeZone: 'America/Denver',
	} satisfies AnnouncementInput;

	test('keep what they say and their wall-clock times as written, newest first', async () => {
		const first = await db.announcements.create(once, 'raine@raineworks.com');
		expect(first).toMatchObject({ ...once, updatedBy: 'raine@raineworks.com' });
		const second = await db.announcements.create(weekly, 'raine@raineworks.com');
		expect(second).toMatchObject(weekly);
		expect((await db.announcements.list()).map(({ id }) => id)).toEqual([second.id, first.id]);

		expect(await db.announcements.update(first.id, weekly, 'ada@raineworks.com')).toMatchObject({
			...weekly,
			id: first.id,
			createdAt: first.createdAt,
			updatedBy: 'ada@raineworks.com',
		});
		expect(await db.announcements.remove(first.id)).toMatchObject({ id: first.id });
		expect(await db.announcements.remove(first.id)).toBeNull();
		expect(await db.announcements.update(first.id, once, 'ada@raineworks.com')).toBeNull();
	});

	test('refuse a schedule that can’t be', async () => {
		for (const broken of [
			{ ...once, repeat: 'daily' as const },
			{ ...weekly, repeatDays: [] },
			{ ...weekly, repeatDays: [8] },
			{ ...weekly, endsAt: weekly.startsAt },
			{ ...once, repeatUntil: '2027-06-30' },
		]) {
			expect(async () => db.announcements.create(broken, 'raine@raineworks.com')).toThrow();
		}
	});
});

describe('the site settings', () => {
	test('are set, replaced and unset, saying who set them', async () => {
		expect(await db.settings.get('announcement')).toBeNull();
		await db.settings.set('announcement', { text: 'One' }, 'raine@raineworks.com');
		const replaced = await db.settings.set('announcement', { text: 'Two' }, 'ada@raineworks.com');
		expect(replaced).toMatchObject({ value: { text: 'Two' }, updatedBy: 'ada@raineworks.com' });
		expect(await db.settings.remove('announcement')).toBe(true);
		expect(await db.settings.get('announcement')).toBeNull();
	});
});

// Reads compare with the database's clock, never this process's: moving this one changes nothing.
test('expiry follows the database’s clock, not the process’s', async () => {
	await emptyTables(db);
	await db.cache.set('clock', 1, 60_000);
	setSystemTime(new Date(Date.now() + 3_600_000));
	expect(await db.cache.get('clock')).toBe(1);
	setSystemTime();
});
