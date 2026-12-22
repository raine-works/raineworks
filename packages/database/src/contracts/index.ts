/**
 * Every row and input shape `@raineworks/database` returns and takes.
 *
 * @module contracts/index
 */

export type { ActivityEntry, Counter, NewActivity } from '@raineworks/database/contracts/core';
export {
	type AdminSession,
	ANNOUNCEMENT_REPEATS,
	ANNOUNCEMENT_TONES,
	type AnnouncementInput,
	type ContactMessage,
	MESSAGE_STATUSES,
	type MessageCounts,
	type MessageStatus,
	type NewAdminSession,
	type NewContactMessage,
	type SiteSetting,
	type StoredAnnouncement,
} from '@raineworks/database/contracts/site';
