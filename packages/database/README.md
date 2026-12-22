# @raineworks/database

The site's PostgreSQL, through Bun's native driver (`bun:sql`): hand-written SQL in typed query namespaces, and
hand-written migrations, embedded as text so the server's binary carries them. How and why:
[docs/database.md](../../docs/database.md).

| Path | What |
| --- | --- |
| `src/client.ts` | `Database` (a namespace per table, `transaction`, `ping`, `close`) and `createDatabase(url)` |
| `src/queries/*.ts` | The only place SQL is written: `cache`, `activity`, `announcements`, `messages`, `sessions`, `settings` |
| `src/contracts/*.ts` | The rows and inputs the queries return and take, and the enum tuples |
| `src/migrations/NNNN_*.sql` | `-- up` / `-- down`, listed in `src/migrations/index.ts` |
| `src/migrator.ts` | `Migrator`: `up`, `down`, `status`, one transaction each, under an advisory lock |
| `src/url.ts` | `databaseUrlSchema`, for every package's settings |
| `src/env.ts` | This package's own settings: `DATABASE_URL` (to migrate) and `TEST_DATABASE_URL` |
| `src/test/*` | The tests' database: made, emptied and migrated once per run (`preload`), `testDatabase()`, `emptyTables()` |
| `scripts/migrate.ts` | `bun run migrate [up \| down \| status]` |

```bash
bun run migrate    # at the root: the development database (packages/database/.env.local)
bun test           # against raineworks_test on the local PostgreSQL (bun run dev:init starts it)
```
