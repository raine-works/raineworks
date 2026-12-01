/**
 * Recording what admin did (`core.activity`), in the transaction of the change: `recordActivity(tx, c, …)` inside
 * `db.transaction`, so a change and its entry commit together, or neither does. Who, and the request it came in (its
 * id, address and browser), come from the request; what, to what, and anything else worth keeping, from the caller.
 * Never a message's text: ids and names only.
 *
 * @module lib/activity
 */

import type { ActivityEntry, Database } from '@raineworks/database';
import { clientIp, userAgent } from '@raineworks/server/lib/request';
import type { AdminEnv } from '@raineworks/server/types';
import type { Context } from 'hono';

/** What happened: a dotted action (`message.archive`), and what it happened to. */
export interface ActivityDetails {
	action: string;
	targetType?: string;
	targetId?: string;
	metadata?: Record<string, unknown>;
}

/** Adds an entry for what the signed-in admin did, on `tx` (the change's transaction). */
export function recordActivity(tx: Database, c: Context<AdminEnv>, details: ActivityDetails): Promise<ActivityEntry> {
	return tx.activity.record({
		actor: c.var.admin.email,
		action: details.action,
		targetType: details.targetType ?? null,
		targetId: details.targetId ?? null,
		metadata: details.metadata ?? {},
		requestId: c.var.requestId,
		ipAddress: clientIp(c),
		userAgent: userAgent(c),
	});
}
