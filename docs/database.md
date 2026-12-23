# Database

The site's PostgreSQL (18), through Bun's native driver (`bun:sql`), in `@raineworks/database`: hand-written SQL in
typed query namespaces, hand-written migrations. No ORM. Rules are in [AGENTS.md](../AGENTS.md#data-layer); what admin
does with it is in [admin.md](admin.md).

---

## What's in it

| Table | What | Kept |
| --- | --- | --- |
| `contact_messages` | What people sent through the contact form (the site's and the SSH app's), with the address and browser it came from | Until admin deletes it |
| `admin_sessions` | Who's signed in to admin: the session token's SHA-256 (never the token), who, until when | Swept once expired |
| `announcements` | The notices for the site's pages: what each says, when it shows (wall-clock times and their time zone), who changed it last | Until admin deletes it |
| `site_settings` | What admin sets for the site, by key, as JSON its reader validates. None now: its one key, `announcement`, moved to `announcements` | Until changed |
| `core.activity` | What admin did: who, what, to what, in which request. **Append-only**: never changed, deleted or swept | For good |
| `core.cache` | Expiring key/value rows: rate limits, SAML's request and assertion ids | Swept once expired |
| `core.migrations` | Which migrations are applied (the migrator's own) | — |

Expired sessions and cache rows are swept whenever someone signs in to admin (`lib/session.startSession`): signing
in is rare, but regular enough to keep both small. There's no scheduler in the server.

## Using it

```ts
import { database } from '@raineworks/server/lib/db';

const messages = await database().messages.list({ status: 'new' });         // read: the pool
await database().transaction(async (tx) => {                                // a change and its activity entry:
	await tx.messages.setStatus(id, 'archived');                             // one transaction, both or neither
	await recordActivity(tx, c, { action: 'message.archive', targetType: 'message', targetId: id });
});
await database().cache.bumpCounter(`rate:contact:${ip}`, 10 * 60_000);      // a rate limit's count, atomically
```

`Database` (`src/client.ts`) binds every namespace (`activity`, `announcements`, `cache`, `messages`, `sessions`, `settings`) to one
handle; inside `transaction`, `tx` has the same namespaces bound to the transaction. Every connection runs in UTC.

```
packages/database/
  src/migrations/NNNN_name.sql   -- up / -- down; listed in src/migrations/index.ts (embedded as text)
  src/migrator.ts                Migrator: up, down, status (under an advisory lock); pending (read only)
  src/client.ts                  Database, createDatabase
  src/contracts/*.ts             row and input shapes, enum tuples
  src/queries/*.ts               create<Name>Queries(sql): the only place SQL is written
  src/test/database.ts           the tests' database: made, emptied and migrated once per run
  scripts/migrate.ts             bun run migrate [up | down | status]
```

### Adding a table

1. A migration, `src/migrations/NNNN_name.sql` (the next number), listed in `src/migrations/index.ts`: the table, its
   triggers, and **its grants to `raineworks_server`** (there are no default privileges: an ungranted table is out of
   the server's reach). `migrator.test.ts` fails on a file that isn't listed.
2. Its shapes in `src/contracts/`, its queries in `src/queries/` (registered on `Database`), aliasing columns to
   camelCase.
3. Tests against the test database, next to the queries, and its role's grants in `src/roles.test.ts`.

### Conventions

- snake_case, plural tables; `uuid PRIMARY KEY DEFAULT uuidv7()` (time-ordered, so `ORDER BY id DESC` is newest first
  and a page continues from the last id); `timestamptz`; `citext` for addresses.
- `updated_at` kept by `core.attach_updated_at_trigger`: queries never set it.
- What's append-only gets `core.attach_append_only_trigger` (no update, delete or truncate, even by the owner) and no
  `UPDATE` / `DELETE` grant.
- Enum-like columns are PostgreSQL enums matching their tuple in `contracts/` in order (`message_status` ↔
  `MESSAGE_STATUSES`).
- One-time values are claimed in one statement (`cache.consume`, `DELETE … RETURNING`; `cache.claim`, an insert that
  only wins once): never read, then delete.
- A JSON value is bound as text and cast (`${JSON.stringify(value)}::text::jsonb`): Bun binds a string cast straight to
  `jsonb` as a JSON string.

## Migrations

```bash
bun run migrate          # apply what's pending to DATABASE_URL (packages/database/.env.local), as its owner
bun run migrate status   # what's applied, and what's pending
bun run migrate down     # roll back the latest
```

- Each runs in one transaction with its bookkeeping row: one that fails changes nothing.
- An advisory lock serialises runners, so two servers starting at once apply each migration once.
- Each waits at most 5 seconds for a lock, failing rather than stalling the site's queries behind it.
- A pending migration numbered before the latest applied is refused by name: renumber it after the latest.
- A shipped migration is never edited: fix forward with a new one. Migrations hold schema, never data.
- The tests roll every migration back and apply them again (`migrator.test.ts`), so a broken `-- down` fails.

In production the server applies pending migrations as it starts, as the owner (`DATABASE_MIGRATE_URL`), before it
serves anything. Without `DATABASE_MIGRATE_URL` it migrates nothing: it only asks, read-only and as its own login,
whether any are pending (`Migrator.pending`), and warns when they are. The migrations are imported as text, so the standalone binary carries them.

## Roles

The server connects as a login of its own, granted the `raineworks_server` role (`0002_roles`), never as the owner:

| | `raineworks_server` may |
| --- | --- |
| `contact_messages` | read, add, delete; change only `status` |
| `admin_sessions` | read, add, delete; change only `last_seen_at` |
| `announcements` | read, add, delete; change anything but its id, `created_at` and `updated_at` (its trigger keeps that) |
| `site_settings` | read, add, change, delete |
| `core.activity` | read and add, never change |
| `core.cache` | everything |
| `core.migrations` | read, never change (`0004_migrations_read`) |
| anything else | nothing: no schema changes |

`0002_roles` refuses a `raineworks_server` role that already exists with more power (a superuser, `BYPASSRLS`,
`CREATEROLE`, `CREATEDB`): roles belong to the cluster, not the database. `src/roles.test.ts` runs as the role and
checks each grant, and that nothing beyond them works. The owner (whoever runs migrations) keeps everything else.
[admin.md](admin.md#deploying) has making the login.

## Tests

Tests run against a real PostgreSQL: `raineworks_test` on the local one from `.docker/compose.yaml`
(`bun run dev:init` starts it), CI's a service container in the same place. `TEST_DATABASE_URL`
(`packages/database/.env.test`) says where; a database whose name doesn't end in `_test` is refused. Each package
that touches the database preloads `@raineworks/database/test/preload` (its `bunfig.toml`): once per test run, the
database is made if it's missing, emptied and migrated. Tests empty the tables they use with `emptyTables()`
(`core.activity` can't be emptied: tests find their entries by actor).
