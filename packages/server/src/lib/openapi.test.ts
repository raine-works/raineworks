import { describe, expect, test } from 'bun:test';

import { api } from '@raineworks/server/app';
import { generateSpec, tagOf } from '@raineworks/server/lib/openapi';
import { Hono } from 'hono';

/** The parts of the document these tests read. */
interface Spec {
	openapi: string;
	info: { title: string; version: string };
	tags: { name: string }[];
	paths: Record<
		string,
		Record<
			string,
			{
				operationId?: string;
				summary?: string;
				tags?: string[];
				parameters?: { name: string; in: string; required?: boolean; schema: { enum?: string[] } }[];
				requestBody?: { content: Record<string, { schema: JsonSchema }> };
				responses: Record<
					string,
					{ description: string; content?: Record<string, { schema: JsonSchema }>; headers?: Record<string, unknown> }
				>;
			}
		>
	>;
}
interface JsonSchema {
	type?: string;
	required?: string[];
	properties?: Record<
		string,
		JsonSchema & { maxLength?: number; const?: unknown; enum?: unknown[]; description?: string }
	>;
}

const spec = (await generateSpec(new Hono().route('/api', api) as never, '2026.11.1 (abc1234)')) as unknown as Spec;

describe('the OpenAPI document', () => {
	test('is OpenAPI 3.1, versioned, with every /api route tagged by where it sits', () => {
		expect(spec.openapi).toStartWith('3.1');
		expect(spec.info).toMatchObject({ title: 'raineworks API', version: '2026.11.1 (abc1234)' });
		expect(Object.keys(spec.paths).sort()).toEqual([
			'/api/admin/activity',
			'/api/admin/announcements',
			'/api/admin/announcements/{id}',
			'/api/admin/caches/{cache}/clear',
			'/api/admin/messages',
			'/api/admin/messages/{id}',
			'/api/admin/overview',
			'/api/admin/status',
			'/api/announcement',
			'/api/articles',
			'/api/auth/saml/acs',
			'/api/auth/saml/metadata',
			'/api/auth/saml/sign-in',
			'/api/auth/session',
			'/api/auth/sign-out',
			'/api/build',
			'/api/contact',
			'/api/docs/{project}',
			'/api/projects',
		]);
		expect(spec.tags.map(({ name }) => name)).toEqual([
			'Admin',
			'Announcement',
			'Articles',
			'Auth',
			'Build',
			'Contact',
			'Docs',
			'Projects',
		]);
		expect(spec.paths['/api/contact']?.post?.tags).toEqual(['Contact']);
		expect(tagOf('/api/contact/{id}')).toBe('Contact');
	});

	test('every operation has an id, a summary, and documents every response with its body', () => {
		for (const [path, item] of Object.entries(spec.paths)) {
			for (const [method, operation] of Object.entries(item)) {
				expect(operation.operationId, `${method} ${path}`).toBeString();
				expect(operation.summary, `${method} ${path}`).toBeString();
				for (const [status, response] of Object.entries(operation.responses)) {
					const where = `${method} ${path} ${status}`;
					expect(response.description, where).not.toBeEmpty();
					// A redirect has no body: it says where it goes. Everything else has a body, JSON unless it can't be.
					if (status.startsWith('3')) expect(response.headers?.Location, where).toBeDefined();
					else expect(Object.values(response.content ?? {})[0]?.schema, where).toBeDefined();
				}
			}
		}
	});

	test('every route documents the 500 anything it throws becomes', () => {
		for (const [path, item] of Object.entries(spec.paths)) {
			for (const [method, operation] of Object.entries(item)) {
				expect(Object.keys(operation.responses), `${method} ${path}`).toContain('500');
			}
		}
	});

	test('every admin route says it needs a signed-in admin, and every one that changes something, the site’s origin', () => {
		for (const [path, item] of Object.entries(spec.paths)) {
			if (!path.startsWith('/api/admin/')) continue;
			for (const [method, operation] of Object.entries(item)) {
				expect(Object.keys(operation.responses), `${method} ${path}`).toContain('401');
				if (method !== 'get') expect(Object.keys(operation.responses), `${method} ${path}`).toContain('403');
			}
		}
	});

	test('only a route a browser navigates to redirects, and only SAML’s metadata isn’t JSON', () => {
		for (const [path, item] of Object.entries(spec.paths)) {
			for (const [method, operation] of Object.entries(item)) {
				for (const [status, response] of Object.entries(operation.responses)) {
					if (status.startsWith('3')) expect(path, `${method} ${path} ${status}`).toStartWith('/api/auth/saml/');
					const types = Object.keys(response.content ?? {});
					if (path !== '/api/auth/saml/metadata') {
						for (const type of types) expect(type, `${method} ${path} ${status}`).toBe('application/json');
					}
				}
			}
		}
	});

	test('the contact form’s request body is the shared schema, its limits included', () => {
		const body = spec.paths['/api/contact']?.post?.requestBody?.content['application/json']?.schema;
		expect(body?.required?.sort()).toEqual(['email', 'message', 'name']);
		expect(body?.properties?.name?.maxLength).toBe(200);
		expect(body?.properties?.email?.maxLength).toBe(320);
		expect(body?.properties?.message?.maxLength).toBe(5000);
		expect(Object.keys(spec.paths['/api/contact']?.post?.responses ?? {}).sort()).toEqual([
			'202',
			'400',
			'413',
			'429',
			'500',
		]);
	});

	test('an error is documented as the body every refusal shares, with its exact code', () => {
		const tooLarge = spec.paths['/api/contact']?.post?.responses['413']?.content?.['application/json']?.schema;
		const error = tooLarge?.properties?.error;
		expect(error?.required?.sort()).toEqual(['code', 'message']);
		expect(error?.properties?.code?.const).toBe('payload_too_large');
	});

	test('the build route documents its query and its answer', () => {
		const get = spec.paths['/api/build']?.get;
		expect(get?.parameters).toEqual([
			expect.objectContaining({
				name: 'zone',
				in: 'query',
				required: true,
				schema: expect.objectContaining({ enum: ['marketing', 'admin'] }),
			}),
		]);
		const answer = get?.responses['200']?.content?.['application/json']?.schema;
		expect(Object.keys(answer?.properties ?? {}).sort()).toEqual(['build', 'commit', 'version']);
	});
});
