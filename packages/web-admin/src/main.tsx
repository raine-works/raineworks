/**
 * Entrypoint of the `admin` zone.
 *
 * @module main
 */

import '@raineworks/tools/prototypes';
import { mountZone } from '@raineworks/ui/app/root';
import { router } from '@raineworks/web-admin/router';

await mountZone(router);
