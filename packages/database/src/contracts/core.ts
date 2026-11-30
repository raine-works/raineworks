/**
 * The shapes of `core`'s rows, as the queries return them (camelCase).
 *
 * @module contracts/core
 */

/** One entry of the activity log: what admin did. */
export interface ActivityEntry {
	id: string;
	createdAt: Date;
	/** Who did it: the admin's email address. */
	actor: string;
	/** What, dotted: `message.archive`, `announcement.set`, `cache.clear`. */
	action: string;
	targetType: string | null;
	targetId: string | null;
	/** What else the entry says (never a message's text: ids and names only). */
	metadata: Record<string, unknown>;
	requestId: string | null;
	ipAddress: string | null;
	userAgent: string | null;
}

/** What `db.activity.record` takes. */
export type NewActivity = Pick<ActivityEntry, 'actor' | 'action'> &
	Partial<Pick<ActivityEntry, 'targetType' | 'targetId' | 'metadata' | 'requestId' | 'ipAddress' | 'userAgent'>>;

/** A fixed-window counter's state after a bump: how many in the window so far, and when it ends. */
export interface Counter {
	count: number;
	resetAt: Date;
}
