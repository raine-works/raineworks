/**
 * Builds the `admin` zone with `Bun.build` (Tailwind, React Compiler), every page prerendered (`src/prerender.tsx`):
 * each is admin's frame, its content loaded once the browser knows who's signed in. `--watch` rebuilds on change,
 * `@raineworks/ui` included; `@raineworks/server` serves `dist/` at the zone's basepath (`/admin`).
 *
 * @module scripts/build
 */

import { join } from 'node:path';

import { runFrontendBuildCli } from '@raineworks/tools/build';
import { zonePublicPath } from '@raineworks/tools/zones';
import { SITE_URL } from '@raineworks/ui/lib/brand';

const packageDir = join(import.meta.dir, '..');

await runFrontendBuildCli({
	name: 'web-admin',
	packageDir,
	publicPath: zonePublicPath('admin'),
	// `@raineworks/ui` is bundled in, so an edit there rebuilds this too.
	watchDirs: [join(packageDir, '../ui/src')],
	prerender: { entry: join(packageDir, 'src/prerender.tsx'), siteUrl: SITE_URL },
});
