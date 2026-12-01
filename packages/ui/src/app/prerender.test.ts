import { describe, expect, test } from 'bun:test';

import { inZone } from '@raineworks/ui/app/prerender';

describe('prerendering a zone’s pages', () => {
	test('loads each at its address in the browser: under the zone’s basepath, if it has one', () => {
		const admin = '/admin';
		expect(inZone(admin, '/')).toBe('/admin/');
		expect(inZone(admin, '/messages')).toBe('/admin/messages');
		expect(inZone('/admin/', '/status')).toBe('/admin/status');
		const root = '/';
		expect(inZone(root, '/')).toBe('/');
		expect(inZone(root, '/work')).toBe('/work');
		expect(inZone(undefined, '/work')).toBe('/work');
	});
});
