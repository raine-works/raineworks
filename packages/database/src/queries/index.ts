/**
 * Every query namespace. SQL is written only here (and, inside this package, by the migrator and the tests).
 *
 * @module queries/index
 */

export { createActivityQueries } from '@raineworks/database/queries/activity';
export { createAnnouncementQueries } from '@raineworks/database/queries/announcements';
export { createCacheQueries } from '@raineworks/database/queries/cache';
export { type BunSql, first, MAX_PAGE, pageSize } from '@raineworks/database/queries/common';
export { createMessageQueries } from '@raineworks/database/queries/messages';
export { createSessionQueries } from '@raineworks/database/queries/sessions';
export { createSettingQueries } from '@raineworks/database/queries/settings';
