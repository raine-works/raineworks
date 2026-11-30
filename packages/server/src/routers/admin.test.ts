import { beforeEach, describe, expect, test } from 'bun:test';

import { emptyTables, testDatabase } from '@raineworks/database/test/database';
import { database } from '@raineworks/server/lib/db';
import { ORIGIN, sessionFor, testApp } from '@raineworks/server/test/admin';

const { request } = testApp();
let cookie = '';

beforeEach(async () => {
	await emptyTables(testDatabase());
	cookie = await sessionFor('raine@raineworks.com');
});

/** A request as the signed-in admin, from the site (`Origin`), as admin's pages make them. */
const asAdmin = (path: string, options: { method?: string; json?: unknown; headers?: Record<string, string> } = {}) =>
	request(path, { ...options, cookie, headers: { origin: ORIGIN, ...options.headers } });

/** The newest activity entry by `actor`. */
const latestActivity = async (actor = 'raine@raineworks.com') =>
	(await database().activity.list({ limit: 20 })).find((entry) => entry.actor === actor);

const message = (overrides: Partial<{ name: string; email: string; message: string }> = {}) =>
	database().messages.create({ name: 'Ada', email: 'ada@example.com', message: 'Hello', ...overrides });

/** Every admin route, with a body where it takes one. */
const ROUTES: { method: string; path: string; json?: unknown }[] = [
	{ method: 'GET', path: '/api/admin/overview' },
	{ method: 'GET', path: '/api/admin/messages' },
	{ method: 'GET', path: '/api/admin/messages/00000000-0000-7000-8000-000000000000' },
	{ method: 'PATCH', path: '/api/admin/messages/00000000-0000-7000-8000-000000000000', json: { status: 'read' } },
	{ method: 'DELETE', path: '/api/admin/messages/00000000-0000-7000-8000-000000000000' },
	{ method: 'GET', path: '/api/admin/activity' },
	{ method: 'GET', path: '/api/admin/status' },
	{ method: 'POST', path: '/api/admin/caches/docs/clear' },
	{ method: 'GET', path: '/api/admin/announcement' },
	{ method: 'PUT', path: '/api/admin/announcement', json: { text: 'Hi' } },
	{ method: 'DELETE', path: '/api/admin/announcement' },
];

describe('admin', () => {
	test('answers no one who isn’t signed in as an admin, every route', async () => {
		const outsider = await sessionFor('raine@gmail.com');
		for (const { method, path, json } of ROUTES) {
			for (const who of [undefined, outsider]) {
				const response = await request(path, { method, json, cookie: who, headers: { origin: ORIGIN } });
				expect({ method, path, who, status: response.status }).toEqual({ method, path, who, status: 401 });
			}
		}
		expect(await database().messages.counts()).toEqual({ new: 0, read: 0, archived: 0 });
	});

	test('changes nothing for a request that didn’t come from the site, signed in or not', async () => {
		const { id } = await message();
		for (const origin of [undefined, 'https://evil.example', 'http://raineworks.test.evil.example']) {
			const headers: Record<string, string> = origin ? { origin } : {};
			const patch = await request(`/api/admin/messages/${id}`, {
				method: 'PATCH',
				json: { status: 'archived' },
				cookie,
				headers,
			});
			expect({ origin, status: patch.status }).toEqual({ origin, status: 403 });
			const remove = await request(`/api/admin/messages/${id}`, { method: 'DELETE', cookie, headers });
			expect(remove.status).toBe(403);
		}
		expect((await database().messages.find(id))?.status).toBe('new');
	});

	test('is never cached', async () => {
		expect((await asAdmin('/api/admin/overview')).headers.get('cache-control')).toBe('no-store');
		expect((await request('/api/admin/overview')).headers.get('cache-control')).toBe('no-store');
	});
});

describe('admin’s messages', () => {
	test('lists them newest first, by state, a page at a time, with the counts', async () => {
		const first = await message({ name: 'One' });
		const second = await message({ name: 'Two' });
		const third = await message({ name: 'Three' });
		await database().messages.setStatus(first.id, 'archived');

		const page = await (await asAdmin('/api/admin/messages?limit=1')).json();
		expect(page.messages.map((m: { id: string }) => m.id)).toEqual([third.id]);
		expect(page.next).toBe(third.id);
		expect(page.counts).toEqual({ new: 2, read: 0, archived: 1 });
		const next = await (await asAdmin(`/api/admin/messages?limit=1&before=${page.next}`)).json();
		expect(next.messages[0].id).toBe(second.id);

		const newOnes = await (await asAdmin('/api/admin/messages?status=new')).json();
		expect(newOnes.messages.map((m: { name: string }) => m.name)).toEqual(['Three', 'Two']);
		expect(newOnes.next).toBeNull();
		expect((await asAdmin('/api/admin/messages?status=deleted')).status).toBe(400);
	});

	test('moves one, recording who did it, from what to what, in the request it came in', async () => {
		const { id } = await message();
		const response = await asAdmin(`/api/admin/messages/${id}`, {
			method: 'PATCH',
			json: { status: 'archived' },
			headers: { 'x-request-id': 'req-archive-0001' },
		});
		expect(response.status).toBe(200);
		expect(response.headers.get('x-request-id')).toBe('req-archive-0001');
		expect((await response.json()).message).toMatchObject({ id, status: 'archived' });
		expect(await latestActivity()).toMatchObject({
			action: 'message.archive',
			targetType: 'message',
			targetId: id,
			metadata: { from: 'new', to: 'archived' },
			requestId: 'req-archive-0001',
		});
	});

	test('records nothing when a message is already in the state asked for', async () => {
		const { id } = await message();
		await database().messages.setStatus(id, 'read');
		const before = (await database().activity.list({ limit: 100 })).length;
		expect((await asAdmin(`/api/admin/messages/${id}`, { method: 'PATCH', json: { status: 'read' } })).status).toBe(
			200,
		);
		expect((await database().activity.list({ limit: 100 })).length).toBe(before);
	});

	test('deletes one, recording who it was from but never what it said', async () => {
		const { id } = await message({ email: 'grace@example.com', message: 'Something private' });
		expect((await asAdmin(`/api/admin/messages/${id}`, { method: 'DELETE' })).status).toBe(200);
		expect(await database().messages.find(id)).toBeNull();
		const entry = await latestActivity();
		expect(entry).toMatchObject({ action: 'message.delete', targetId: id, metadata: { from: 'grace@example.com' } });
		expect(JSON.stringify(entry)).not.toContain('Something private');
	});

	test('says a message that isn’t there is a 404, and an id that isn’t one a 400', async () => {
		const missing = '00000000-0000-7000-8000-000000000000';
		expect((await asAdmin(`/api/admin/messages/${missing}`)).status).toBe(404);
		expect(
			(await asAdmin(`/api/admin/messages/${missing}`, { method: 'PATCH', json: { status: 'read' } })).status,
		).toBe(404);
		expect((await asAdmin(`/api/admin/messages/${missing}`, { method: 'DELETE' })).status).toBe(404);
		expect((await asAdmin('/api/admin/messages/1; DROP TABLE contact_messages')).status).toBe(400);
	});
});

describe('admin’s announcement', () => {
	test('is set, shown on the site at once, and cleared, each recorded', async () => {
		expect(await (await request('/api/announcement')).json()).toEqual({ announcement: null });
		const set = await asAdmin('/api/admin/announcement', {
			method: 'PUT',
			json: { text: '  HA Slate is out.  ', href: '/projects/ha-slate', tone: 'success' },
		});
		expect(set.status).toBe(200);
		expect(await latestActivity()).toMatchObject({
			action: 'announcement.set',
			metadata: { text: 'HA Slate is out.' },
		});

		const shown = await request('/api/announcement');
		expect(shown.headers.get('cache-control')).toBe('public, max-age=30');
		const { announcement } = await shown.json();
		expect(announcement).toMatchObject({
			text: 'HA Slate is out.',
			href: '/projects/ha-slate',
			tone: 'success',
			linkText: null,
		});
		expect(announcement.id).toBeString();

		const admin = await (await asAdmin('/api/admin/announcement')).json();
		expect(admin.announcement).toMatchObject({ updatedBy: 'raine@raineworks.com' });

		const changed = await asAdmin('/api/admin/announcement', { method: 'PUT', json: { text: 'Something else.' } });
		expect(changed.status).toBe(200);
		const { announcement: next } = await (await request('/api/announcement')).json();
		expect(next.id).not.toBe(announcement.id);

		expect(await (await asAdmin('/api/admin/announcement', { method: 'DELETE' })).json()).toEqual({ cleared: true });
		expect(await latestActivity()).toMatchObject({ action: 'announcement.clear' });
		expect(await (await request('/api/announcement')).json()).toEqual({ announcement: null });
		expect(await (await asAdmin('/api/admin/announcement', { method: 'DELETE' })).json()).toEqual({ cleared: false });
	});

	test('links only to the site or over https, and stays a line', async () => {
		for (const json of [
			{ text: 'x', href: 'javascript:alert(1)' },
			{ text: 'x', href: 'http://example.com' },
			{ text: 'x', href: '//evil.example' },
			{ text: 'Line one\nLine two' },
			{ text: '' },
			{ text: 'x'.repeat(201) },
		]) {
			const response = await asAdmin('/api/admin/announcement', { method: 'PUT', json });
			expect({ json, status: response.status }).toEqual({ json, status: 400 });
		}
		expect(await (await request('/api/announcement')).json()).toEqual({ announcement: null });
	});
});

describe('admin’s status, caches and activity', () => {
	test('says what’s running', async () => {
		const status = await (await asAdmin('/api/admin/status')).json();
		expect(status.database).toMatchObject({ ok: true });
		expect(status.server.environment).toBe('test');
		expect(status.zones.map((zone: { zone: string }) => zone.zone)).toContain('marketing');
		expect(status.caches.map((cache: { name: string }) => cache.name)).toEqual(['projects', 'docs', 'articles']);
	});

	test('clears a cache it knows, recorded, and refuses one it doesn’t', async () => {
		expect(await (await asAdmin('/api/admin/caches/docs/clear', { method: 'POST' })).json()).toEqual({
			cleared: 'docs',
		});
		expect(await latestActivity()).toMatchObject({ action: 'cache.clear', targetId: 'docs' });
		expect((await asAdmin('/api/admin/caches/everything/clear', { method: 'POST' })).status).toBe(400);
	});

	test('lists what admin did, newest first, a page at a time', async () => {
		await asAdmin('/api/admin/caches/docs/clear', { method: 'POST' });
		await asAdmin('/api/admin/caches/projects/clear', { method: 'POST' });
		const page = await (await asAdmin('/api/admin/activity?limit=1')).json();
		expect(page.activity[0]).toMatchObject({
			action: 'cache.clear',
			targetId: 'projects',
			actor: 'raine@raineworks.com',
		});
		const next = await (await asAdmin(`/api/admin/activity?limit=1&before=${page.next}`)).json();
		expect(next.activity[0]).toMatchObject({ targetId: 'docs' });
	});

	test('the dashboard has the counts, the announcement and the latest activity', async () => {
		await message();
		await asAdmin('/api/admin/announcement', { method: 'PUT', json: { text: 'Hi' } });
		const overview = await (await asAdmin('/api/admin/overview')).json();
		expect(overview.messages).toEqual({ new: 1, read: 0, archived: 0, thisWeek: 1 });
		expect(overview.announcement).toMatchObject({ text: 'Hi' });
		expect(overview.activity[0]).toMatchObject({ action: 'announcement.set' });
	});
});
