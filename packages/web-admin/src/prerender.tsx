/**
 * Renders the admin zone's pages at build time (`scripts/build.ts`, `@raineworks/ui/app/prerender`): each is admin's
 * frame with its content still to load (no one is signed in at build time), and the 404.
 *
 * @module prerender
 */

import { prerenderZone } from '@raineworks/ui/app/prerender';
import { router } from '@raineworks/web-admin/router';

export const prerender = prerenderZone(router);
