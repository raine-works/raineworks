import { describe, expect, test } from 'bun:test';

import { announcementSchema, isAnnouncementHref } from '@raineworks/tools/announcement';

describe('the announcement’s rules', () => {
	test('trim it, and fill in what’s left out', () => {
		expect(announcementSchema.parse({ text: '  HA Slate is out.  ' })).toEqual({
			text: 'HA Slate is out.',
			tone: 'info',
			href: null,
			linkText: null,
		});
	});

	test('link only to a page of the site or over https', () => {
		for (const href of ['/projects/ha-slate', '/admin?x=1#y', 'https://github.com/raine-works']) {
			expect({ href, ok: isAnnouncementHref(href) }).toEqual({ href, ok: true });
		}
		for (const href of [
			'javascript:alert(1)',
			'JaVaScRiPt:alert(1)',
			'http://example.com',
			'//evil.example',
			'/\\evil.example',
			'/\tevil',
			'data:text/html,x',
			'mailto:x@example.com',
			'relative/path',
		]) {
			expect({ href, ok: isAnnouncementHref(href) }).toEqual({ href, ok: false });
		}
	});

	test('keep it to a line or two, in a tone that isn’t the brand’s', () => {
		expect(announcementSchema.safeParse({ text: 'x'.repeat(201) }).success).toBe(false);
		expect(announcementSchema.safeParse({ text: 'One\nTwo' }).success).toBe(false);
		expect(announcementSchema.safeParse({ text: 'x', tone: 'brand' }).success).toBe(false);
		expect(announcementSchema.safeParse({ text: 'x', linkText: 'y'.repeat(41) }).success).toBe(false);
	});
});
