import { describe, expect, test } from 'bun:test';

import { clientIp } from '@raineworks/server/lib/request';
import { Hono } from 'hono';

/** The address `clientIp` reads from a request with `headers`, trusting the proxy as `trust` says. */
async function ipFrom(headers: Record<string, string>, trust: 'none' | 'true' | 'cloudflare'): Promise<string | null> {
	const app = new Hono().get('/', (c) => c.json({ ip: clientIp(c, trust) }));
	const response = await app.request('http://raineworks.test/', { headers });
	return ((await response.json()) as { ip: string | null }).ip;
}

describe('the client’s address', () => {
	test('ignores forwarding headers unless told the proxy in front writes them: a client can write any', async () => {
		const spoofed = { 'x-forwarded-for': '203.0.113.9', 'cf-connecting-ip': '203.0.113.9' };
		// No socket in a test request: no address at all, rather than the one the client claimed.
		expect(await ipFrom(spoofed, 'none')).toBeNull();
	});

	test('behind a proxy, is the hop the proxy added (the last), never one the client put before it', async () => {
		expect(await ipFrom({ 'x-forwarded-for': '198.51.100.1, 203.0.113.9' }, 'true')).toBe('203.0.113.9');
		expect(await ipFrom({ 'x-forwarded-for': '2001:db8::1' }, 'true')).toBe('2001:db8::1');
	});

	test('behind Cloudflare, is its header’s, and only that', async () => {
		expect(await ipFrom({ 'cf-connecting-ip': '203.0.113.7', 'x-forwarded-for': '198.51.100.1' }, 'cloudflare')).toBe(
			'203.0.113.7',
		);
	});

	test('is none at all when the header that should say it is missing or isn’t an address', async () => {
		expect(await ipFrom({}, 'true')).toBeNull();
		expect(await ipFrom({ 'x-forwarded-for': 'not-an-ip' }, 'true')).toBeNull();
		expect(await ipFrom({ 'cf-connecting-ip': '203.0.113.7; DROP' }, 'cloudflare')).toBeNull();
	});
});
