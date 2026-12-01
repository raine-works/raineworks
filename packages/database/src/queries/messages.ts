/**
 * `contact_messages`: what people sent through the contact form, newest first, by state.
 *
 * @module queries/messages
 */

import type {
	ContactMessage,
	MessageCounts,
	MessageStatus,
	NewContactMessage,
} from '@raineworks/database/contracts/site';
import { type BunSql, first, pageSize } from '@raineworks/database/queries/common';

const COLUMNS = (sql: BunSql) => sql`
	id, created_at AS "createdAt", updated_at AS "updatedAt", name, email::text AS email, message, status,
	host(ip_address) AS "ipAddress", user_agent AS "userAgent"
`;

/** The contact messages' queries, bound to `sql`. */
export function createMessageQueries(sql: BunSql) {
	return {
		/** Stores a message, `new`; resolves to it. */
		async create(input: NewContactMessage): Promise<ContactMessage> {
			const [row] = await sql<ContactMessage[]>`
				INSERT INTO contact_messages (name, email, message, ip_address, user_agent)
				VALUES (${input.name}, ${input.email}, ${input.message}, ${input.ipAddress ?? null}::inet, ${input.userAgent ?? null})
				RETURNING ${COLUMNS(sql)}
			`;
			if (!row) throw new Error('The message wasn’t stored.');
			return row;
		},

		/** One message, or `null`. */
		async find(id: string): Promise<ContactMessage | null> {
			return first(await sql<ContactMessage[]>`SELECT ${COLUMNS(sql)} FROM contact_messages WHERE id = ${id}::uuid`);
		},

		/**
		 * The newest first, `limit` at a time (at most 100): in one state, or every state with `status` unset; older
		 * than the message `before` when it's given.
		 */
		async list(options: { status?: MessageStatus; before?: string; limit?: number } = {}): Promise<ContactMessage[]> {
			const status = options.status ?? null;
			const before = options.before ?? null;
			return sql<ContactMessage[]>`
				SELECT ${COLUMNS(sql)} FROM contact_messages
				WHERE (${status}::message_status IS NULL OR status = ${status}::message_status)
					AND (${before}::uuid IS NULL OR id < ${before}::uuid)
				ORDER BY id DESC
				LIMIT ${pageSize(options.limit)}
			`;
		},

		/** Moves a message to `status`; resolves to it as it was before (`previous`) and is now, or `null` when it's gone. */
		async setStatus(
			id: string,
			status: MessageStatus,
		): Promise<{ message: ContactMessage; previous: MessageStatus } | null> {
			const row = first(
				await sql<(ContactMessage & { previous: MessageStatus })[]>`
					UPDATE contact_messages AS m SET status = ${status}::message_status
					FROM (SELECT id, status AS previous FROM contact_messages WHERE id = ${id}::uuid FOR UPDATE) AS old
					WHERE m.id = old.id
					RETURNING old.previous, m.id, m.created_at AS "createdAt", m.updated_at AS "updatedAt", m.name,
						m.email::text AS email, m.message, m.status, host(m.ip_address) AS "ipAddress", m.user_agent AS "userAgent"
				`,
			);
			if (!row) return null;
			const { previous, ...message } = row;
			return { message, previous };
		},

		/** Deletes a message; resolves to it, or `null` when it was already gone. */
		async remove(id: string): Promise<ContactMessage | null> {
			return first(
				await sql<ContactMessage[]>`DELETE FROM contact_messages WHERE id = ${id}::uuid RETURNING ${COLUMNS(sql)}`,
			);
		},

		/** How many there are in each state (every state listed, `0` where there are none). */
		async counts(): Promise<MessageCounts> {
			const rows = await sql<{ status: MessageStatus; count: number }[]>`
				SELECT status, COUNT(*)::int AS count FROM contact_messages GROUP BY status
			`;
			const counts: MessageCounts = { new: 0, read: 0, archived: 0 };
			for (const { status, count } of rows) counts[status] = count;
			return counts;
		},

		/** How many arrived since `since`. */
		async countSince(since: Date): Promise<number> {
			const [row] = await sql<{ count: number }[]>`
				SELECT COUNT(*)::int AS count FROM contact_messages WHERE created_at >= ${since}
			`;
			return row?.count ?? 0;
		},
	};
}
