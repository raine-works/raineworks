/**
 * The site's announcement: a short notice admin sets, shown on every page of the site (`web-marketing`'s banner) until
 * it's cleared. Its rules, shared by the server (`PUT /api/admin/announcement`, `GET /api/announcement`) and admin's
 * form, so the two never disagree on what's valid.
 *
 * @module announcement
 */

import { safeRedirectPath } from '@raineworks/tools/zones';
import { z } from 'zod';

/** What an announcement is about, which sets how it looks: news, good news, or a heads-up. Never the brand colour. */
export const ANNOUNCEMENT_TONES = ['info', 'success', 'warning'] as const;

/** One of {@link ANNOUNCEMENT_TONES}. */
export type AnnouncementTone = (typeof ANNOUNCEMENT_TONES)[number];

/** The most each part takes: a line or two on a phone, and a button's worth of link text. */
export const ANNOUNCEMENT_LIMITS = { text: 200, linkText: 40, href: 500 } as const;

/** Where an announcement may link: a page of this site (`/projects/ha-slate`), or anywhere over `https:`. */
export function isAnnouncementHref(href: string): boolean {
	if (href.startsWith('/')) return safeRedirectPath(href) === href;
	return URL.canParse(href) && new URL(href).protocol === 'https:';
}

/** An announcement as admin sets it. */
export const announcementSchema = z
	.object({
		text: z
			.string()
			.trim()
			.min(1, 'Write the announcement.')
			.max(ANNOUNCEMENT_LIMITS.text, `Keep it to ${ANNOUNCEMENT_LIMITS.text} characters.`)
			.refine((text) => !/\p{Cc}/u.test(text), 'Keep it to one line.')
			.meta({ description: 'What it says: a line or two.', examples: ['HA Slate’s first release is out.'] }),
		tone: z
			.enum(ANNOUNCEMENT_TONES)
			.default('info')
			.meta({ description: 'What it’s about, which sets how it looks.', examples: ['info'] }),
		href: z
			.string()
			.trim()
			.max(ANNOUNCEMENT_LIMITS.href, 'That link is too long.')
			.refine(isAnnouncementHref, 'Link to a page of the site (starting with /) or an https:// address.')
			.nullable()
			.default(null)
			.meta({ description: 'Where its link goes, if it has one.', examples: ['/projects/ha-slate'] }),
		linkText: z
			.string()
			.trim()
			.max(ANNOUNCEMENT_LIMITS.linkText, `Keep the link’s text to ${ANNOUNCEMENT_LIMITS.linkText} characters.`)
			.nullable()
			.default(null)
			.meta({ description: 'Its link’s text; “Read more” when it has a link and no text.', examples: ['See it'] }),
	})
	.meta({ description: 'An announcement for every page of the site.' });

/** An announcement, valid. */
export type Announcement = z.infer<typeof announcementSchema>;
