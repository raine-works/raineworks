# @raineworks/server

The Hono server: the probes, the JSON API, and every web zone, served from one origin. Production is a single
standalone binary with every zone embedded, run from a distroless image. How it fits together:
[docs/architecture.md](../../docs/architecture.md#the-server).

| Path | What |
| --- | --- |
| `src/main.ts` | Process entry (and the binary's): `Bun.serve`, graceful shutdown |
| `src/app.ts` | `createApp()`: headers, `/api`, the zones; `AppType` for `@raineworks/api`. Its module comment lists every route |
| `src/index.ts` | The public entry: `createApp`, `AppType` (zones `import type` only) |
| `src/lib/env.ts` | Settings, parsed with Zod (`.env.example`): `PORT`, `HOST`, `WEB_DIST`, `SHUTDOWN_DRAIN_MS`, `X_BEARER_TOKEN` (Raine's articles; off without it), the database's, admin's and SAML's ([docs/admin.md](../../docs/admin.md#deploying)) |
| `src/lib/spa.ts` | Serves the zones: embedded or from disk, each prerendered page at its path and the 404 page with its status (deep links fall back to `index.html`; a page that's off is the 404), precompression, ETags, the build stamp; `zoneBuild` |
| `src/lib/shutdown.ts` | SIGTERM: `/readyz` fails for the drain, then the server stops and requests finish |
| `src/routers/health.ts` | `/healthz`, `/readyz` |
| `src/routers/build.ts` | `GET /api/build?zone=`: the build a zone serves, for pages' update check |
| `src/routers/articles.ts` | `GET /api/articles`: Raine's articles on X, or `{ enabled: false }` without `X_BEARER_TOKEN` |
| `src/lib/x.ts` | The articles from the X API: the account looked up once, then only posts newer than the newest seen, an hour apart; the last list served while X is down |
| `src/lib/rss.ts` | The articles as RSS 2.0, for `GET /feed.xml` (only with `X_BEARER_TOKEN`) |
| `src/routers/contact.ts` | `POST /api/contact`: the contact form (validated, stored for admin, rate limited by address) |
| `src/routers/auth.ts` | `/api/auth`: signing in to admin with SAML (sign-in, ACS, metadata), the session, signing out ([docs/admin.md](../../docs/admin.md)) |
| `src/routers/admin.ts` | `/api/admin`: messages, activity, status, caches; every change recorded in the activity log |
| `src/routers/admin-announcements.ts` | `/api/admin/announcements`, part of `admin.ts`'s router: the announcements and when each shows |
| `src/routers/announcement.ts` | `GET /api/announcement`: the notice on every page of the site now (kept 30 seconds at most) |
| `src/lib/announcements.ts` | Which announcement is on now: of those due, the one that came on last |
| `src/middleware/admin.ts` | `requireAdmin`: a signed-in admin (401), the site's own origin for a change (403), `no-store` |
| `src/lib/saml.ts` | The SAML service provider (`@node-saml/node-saml`): signed, in reply to this site's request, never replayed |
| `src/lib/session.ts` | Admin's sessions: a token in a `__Host-` HttpOnly cookie, only its hash stored; `isAdminEmail` |
| `src/lib/db.ts` | The database (`@raineworks/database`) as the server's login; `migrate()` as the owner on start |
| `src/lib/activity.ts` | `recordActivity(tx, c, …)`: an activity entry in the change's own transaction |
| `src/lib/rate-limit.ts` | Per-address limits, counted in the database (shared across replicas): 429 with `Retry-After` |
| `src/lib/request.ts` | The client's address (as `TRUST_PROXY_HEADERS` says to read it) and browser |
| `src/test/admin.ts`, `src/test/saml-idp.ts` | Tests' admin sessions, and an identity provider signing real assertions with a key made per run |
| `src/routers/projects.ts` | `GET /api/projects`: the repositories tagged `raineworks` on GitHub, for the project cards and the SSH app |
| `src/lib/github.ts` | The projects from GitHub (repositories tagged `raineworks`): one request for every repository, kept ten minutes, the last list served while GitHub is down |
| `src/routers/docs.ts` | `GET /api/docs/<project>?page=`: a project's documentation page, rendered, with the navigation its index gives |
| `src/lib/docs.ts` | The docs from the project's repository on GitHub (raw files of its docs folder, only names `@raineworks/tools/docs` allows): cached five minutes, a missing page a minute, bounded, the last copy served while GitHub is down |
| `src/lib/docs-render.ts` | A docs page's Markdown as HTML (no raw HTML, comments stripped), its title, its links (to site routes, GitHub or out) and images, and the index's navigation |
| `src/lib/validate.ts` | `validate(target, schema)`: Zod at the boundary, a 400 `invalid_request`, and the request documented |
| `src/lib/openapi.ts` | The OpenAPI document (`GET /api/openapi.json`): `jsonResponse`, `errorResponse`, `invalidRequest` for each route's `describeRoute`; tagging; the version |
| `scripts/openapi.ts` | `bun run openapi [--out api.json]`: the same document, from the routes alone |
| `scripts/build.ts` | `bun run build`: every zone, then `dist/server` with them embedded (`--skip-web` reuses the zones' builds) |
| `Dockerfile` | The image: built on `oven/bun:1.4.4`, run on distroless; `VERSION` / `GIT_SHA` build args stamp it |

```bash
bun run dev           # NODE_ENV=development, watching src/ (the root's `bun run dev` builds the zones too)
bun run build         # → dist/server
bun run docker:build  # → raineworks-server:latest
bun test              # routes through createApp().request(), against the test database (docs/database.md#tests)
```
