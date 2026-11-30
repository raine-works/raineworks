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
