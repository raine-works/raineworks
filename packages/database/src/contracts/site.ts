/**
 * The shapes of the site's rows (`public`), as the queries return them (camelCase), and their enum types' values.
 *
 * @module contracts/site
 */

/** A contact message's states, in `message_status`'s order (`0003_site`). */
export const MESSAGE_STATUSES = ['new', 'read', 'archived'] as const;

/** A contact message's state: `new` until it's opened, then `read`, `archived` once dealt with. */
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

/** A message sent through the contact form. */
export interface ContactMessage {
	id: string;
	createdAt: Date;
	updatedAt: Date;
	name: string;
	email: string;
	message: string;
	status: MessageStatus;
	ipAddress: string | null;
	userAgent: string | null;
}

/** What `db.messages.create` takes. */
export type NewContactMessage = Pick<ContactMessage, 'name' | 'email' | 'message'> &
	Partial<Pick<ContactMessage, 'ipAddress' | 'userAgent'>>;

/** How many messages there are in each state. */
export type MessageCounts = Record<MessageStatus, number>;

/** Someone signed in to admin. Never the token: only its hash is stored, and it isn't read back. */
export interface AdminSession {
	id: string;
	createdAt: Date;
	email: string;
	name: string | null;
	expiresAt: Date;
	lastSeenAt: Date;
	ipAddress: string | null;
	userAgent: string | null;
}

/** What `db.sessions.create` takes. */
export type NewAdminSession = Pick<AdminSession, 'email' | 'name' | 'expiresAt'> &
	Partial<Pick<AdminSession, 'ipAddress' | 'userAgent'>> & {
		/** The token's SHA-256, hex. */
		tokenHash: string;
	};

/** A site setting: its JSON value (validated by whoever reads it), and who set it when. */
export interface SiteSetting {
	key: string;
	value: unknown;
	updatedAt: Date;
	updatedBy: string;
}

/** An announcement's tones, in `announcement_tone`'s order (`0005_announcements`). */
export const ANNOUNCEMENT_TONES = ['info', 'success', 'warning'] as const;

/** How often an announcement repeats, in `announcement_repeat`'s order (`0005_announcements`). */
export const ANNOUNCEMENT_REPEATS = ['daily', 'weekly', 'monthly', 'yearly'] as const;

/** What `db.announcements.create` and `update` take: what it says, and when it shows. */
export interface AnnouncementInput {
	text: string;
	tone: (typeof ANNOUNCEMENT_TONES)[number];
	href: string | null;
	linkText: string | null;
	/** By the clock in `timeZone`, to the minute (`2027-01-04T09:00`); `null` shows it at once. */
	startsAt: string | null;
	/** The same, when it comes off; `null` keeps it until it's deleted. */
	endsAt: string | null;
	repeat: (typeof ANNOUNCEMENT_REPEATS)[number] | null;
	/** A weekly one's days, 1 (Monday) to 7 (Sunday); none for any other. */
	repeatDays: number[];
	/** The last day a showing may start (`2027-06-30`); `null` repeats for good. */
	repeatUntil: string | null;
	timeZone: string;
}

/** An announcement for every page of the site, and who last changed it when. */
export interface StoredAnnouncement extends AnnouncementInput {
	id: string;
	createdAt: Date;
	updatedAt: Date;
	updatedBy: string;
}
