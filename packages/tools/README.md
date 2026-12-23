# @raineworks/tools

The shared toolbox: what more than one package needs, so no package hand-rolls its own. Use it whenever it covers the
job, and extend it (with a test here) when it almost does.

| Module | Use for |
| --- | --- |
| `prototypes` | `tryCatch(() => …)` / `promise.tryCatch()` → `{ data, error }` instead of `try/catch`; `array.isEmpty()`, `string.isEmpty()`, `set.isEmpty()`, … |
| `env` | `baseEnvSchema`, `portSchema`, `loadEnvFiles`, `parseEnv`: every package's `lib/env` is built from these (never `process.env` directly); a blank setting is unset, so it gets its default |
| `announcement` | `announcementSchema`, `isAnnouncementHref`, `ANNOUNCEMENT_TONES`, `scheduledAnnouncementSchema`: what an announcement may say and when it may show, shared by the server and admin's form |
| `announcement-schedule` | `showings`, `showingAt`, `upcomingShowings`: when a schedule shows, by its time zone's clock (`Temporal`) |
| `projects` | `featuredProjects`: the featured projects from `GET /api/projects`, the most stars first, shared by Home and the SSH home screen |
| `contact` | `contactSchema`, `contactErrors`, `CONTACT_LIMITS`: the contact form's rules, shared by the server, the site's form and the SSH app's |
| `docs` | `DOCS_SOURCES`, `isDocsProject`, `isDocsPage`, `docsPath`, `docsSourceUrl`, `docsRepoUrl`: the projects whose documentation the site shows, and where |
| `text` | `plural`: "1 project", "3 projects" |
| `zones` | `ZONES`, `zonePublicPath`, `zoneHref`, `resolveZone`, `safeRedirectPath`: the web zones and where they're served |
| `build` | `runFrontendBuildCli` / `buildFrontend`: every zone's `Bun.build` (Tailwind, React Compiler, module preloads, precompression) |
| `build-env` | `buildEnv`: the settings builds read (`RAINEWORKS_VERSION`, `RAINEWORKS_COMMIT`, `OPENTUI_LIBC`) |
| `markdown`, `highlight` | `markdownPlugin`, `renderDoc`, `splitFrontmatter`, `highlight`: Markdown as HTML (release notes at build time), its code coloured |
| `notices` | `collectNotices`, `ALLOWED_LICENSES`, `COPIED_NOTICES`, `STYLE_PACKAGES`: the packages a zone ships and their licences; any but a permissive one (or the fonts' OFL) fails the build |
| `calver`, `version` | `compareVersions`, `nextVersion` (pure, for pages); `buildInfo`, `latestVersion` (build time only): `YEAR.MONTH.N` versions, and the one being built |
| `release`, `images` | `bun run release` and `bun run images` (`release-cli`, `images-cli`): the next version and its note; what each image is built from |
| `http` | MIME types, content-coding negotiation and compression, `Cache-Control` for build outputs |
| `cli` | terminal colours, `cleanBunBuildArtifacts` |

`@raineworks/tools` (the package root) re-exports `cli`, `env`, `http` and `prototypes`; import the rest by path.
