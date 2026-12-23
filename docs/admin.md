# Admin

The back office at `/admin` (`@raineworks/web-admin`, served by `@raineworks/server` from `/api/admin`): the contact
form's messages, the announcements on the site's pages, the activity log, and the site's status and caches.
Only an account at `@raineworks.com` signs in, through Google Workspace with SAML 2.0. Its data is in PostgreSQL
([database.md](database.md)).

---

## What it does

| Page | What |
| --- | --- |
| Dashboard (`/admin/`) | New messages, this week's, archived; the announcement on the site and the next one due; the latest activity |
| Messages (`/admin/messages`) | The contact form's messages by state (new, read, archived), newest first. A message opens on its own page, which marks it read; from there: reply in Gmail (or the device's mail app, or copy the address), archive (or move back to the inbox), mark new, delete after confirming |
| Announcements (`/admin/announcements`) | Notices for every page of the site: each one's text, tone (news, good news, heads-up) and optional link (a page of the site, or `https:`), previewed as the site shows it, and [when it shows](#announcements). Each is a banner under the header of each page, dismissible per visitor |
| Activity (`/admin/activity`) | Everything done in admin: who, what, when, and the request's id. Append-only |
| Status (`/admin/status`) | Each zone's build, the server, the database, what's set up (SAML, X), and clearing the caches of GitHub's projects and docs and X's articles |

Every change admin makes writes an activity entry in the same transaction as the change. A message's activity
entries never hold what it said.

### Announcements

An announcement shows **from** a date and time (or at once), **until** one, when it comes off by itself (or until it's
deleted), and can **repeat**: daily, weekly on chosen days, monthly or yearly, for as long each time as the first,
for good or until a last day.

- **Its times are wall-clock ones** in the writer's time zone, stored as such (`timestamp`, with the zone beside it):
  "Mondays at 9:00" stays at 9:00 when the clocks change. One on the 31st shows on a shorter month's last day.
- **One shows at a time:** the one that came on last. A scheduled one takes over from a standing one, which comes back
  when it's done; until then admin's list says it's **Behind another**.
- **Nothing runs on a timer.** `GET /api/announcement` works out which one is on from the schedules each time it's
  asked (`lib/announcements`, `@raineworks/tools/announcement-schedule`), keeping the rows 30 seconds. Browsers and
  caches may keep the answer 30 seconds too, but never past the announcement's end: one comes off on time, and can come
  on up to 30 seconds late for someone who just asked. A page left open asks again when its announcement ends.
- **Dismissing** remembers one showing: a repeating one shows again the next time, and so does one whose words change.
  Moving when it ends doesn't show it again.
- **One that's over stays in the list** until it's deleted: change its times to use it again.

The site's one announcement from before there could be several (the `announcement` setting) is moved in with the rest as
the server starts (`adoptLegacyAnnouncement`), to stay until it's deleted.

## Signing in

1. `GET /api/auth/saml/sign-in?redirect=/admin/…` sends the browser to Google with a new SAML request. Its id is kept
   in the database (ten minutes).
2. Google signs the person in and posts its signed response to `POST /api/auth/saml/acs`.
3. The server accepts the response only if it is:
   - signed by the certificate in `SAML_IDP_CERT` (the assertion, at least);
   - issued by `SAML_IDP_ENTITY_ID`, for this site (its audience), and within its validity window;
   - a reply to a request this site made, its id claimed atomically, so no response is accepted twice, even across
     replicas;
   - an assertion never seen before, its id remembered atomically until it expires;
   - for an address at `ADMIN_EMAIL_DOMAIN`: exactly that domain, never a subdomain or a lookalike.

   A response Google sends unasked (its app tile in the Google apps menu, or "Test SAML login") is never trusted. The
   server answers it by starting a sign-in of its own (step 1), which Google answers at once for someone already
   signed in to it: the tile signs in, a moment later, through a response the site asked for.
4. It then starts a session and goes back to `redirect`, which must be a path in admin (anything else goes to
   `/admin/`). A response it refuses goes back to the sign-in page saying why; the details are logged, never shown.

**The session** is a random 32-byte token in a cookie that is `HttpOnly`, `SameSite=Lax`, `Secure` and `__Host-`
over HTTPS, and lasts `ADMIN_SESSION_HOURS` (12). Only the token's SHA-256 is stored, so a copy of the table signs no
one in. Every admin request checks the session again, and that its address is still allowed.

**Changes** (anything but `GET`) also need the site's own `Origin` (`PUBLIC_URL`): with `SameSite=Lax`, another site
can't make a signed-in browser change anything. Admin's answers are never cached (`no-store`).

**Rate limits**, by the client's address, in the database (shared across replicas): signing in 20 times in 10 minutes,
the contact form 5; posting to the ACS shares signing in's limit. Behind a proxy, set `TRUST_PROXY_HEADERS` so the address is the client's, not the proxy's. The
SSH app sends its messages through the same `POST /api/contact`, so everyone messaging over SSH shares the SSH
server's address, and its one limit (on top of the SSH app's own, a message a minute per session).

### Without SAML

Without the three `SAML_IDP_*` settings, signing in says it isn't set up. In development (`NODE_ENV=development`) with
`ADMIN_DEV_EMAIL` set (`packages/server/.env.example` sets `dev@raineworks.com`), signing in signs in as that address
at once, with no identity provider. The server refuses to start with `ADMIN_DEV_EMAIL` set in production.

## Setting up Google Workspace

In the [Google Admin console](https://admin.google.com): **Apps → Web and mobile apps → Add app → Add custom SAML
app**.

1. **App details:** name it `raineworks admin`.
2. **Google identity provider details:** copy the **SSO URL** (`SAML_IDP_SSO_URL`) and **Entity ID**
   (`SAML_IDP_ENTITY_ID`), and download the **certificate** (`SAML_IDP_CERT`: the PEM, or its base64 body on one line).
3. **Service provider details:**
   - ACS URL: `https://raineworks.com/api/auth/saml/acs`
   - Entity ID: `https://raineworks.com/api/auth/saml/metadata`
   - Name ID format: `EMAIL`; Name ID: **Basic Information → Primary email**
   - Signed response: either (the assertion is signed either way, and that's what's checked).
4. **Attribute mapping** (optional, for the name admin shows): First name → `firstName`, Last name → `lastName`.
5. **User access:** turn the app on for everyone, or the organisational unit that should have admin.

`GET /api/auth/saml/metadata` serves the site's own metadata once SAML is set up, if you'd rather upload it.

## Deploying

Admin needs a PostgreSQL 18 database and the settings below on the server (`packages/server/src/lib/env.ts`). In
Dokploy, create a PostgreSQL service for it; its user is the database's owner.

| Setting | What |
| --- | --- |
| `DATABASE_URL` | The database, as the server's own login (below). **Required** |
| `DATABASE_MIGRATE_URL` | The same database as its owner: pending migrations are applied as the server starts |
| `PGMAX_POOL` | The most connections the server opens to the database: 10 (the default), up to 100 |
| `PUBLIC_URL` | `https://raineworks.com` (the default): SAML's addresses, and the origin changes must come from |
| `TRUST_PROXY_HEADERS` | `true` behind Dokploy's Traefik (the client's address is the last `X-Forwarded-For` hop), or `cloudflare` behind Cloudflare. Only when that proxy is the only way in |
| `SAML_IDP_SSO_URL`, `SAML_IDP_ENTITY_ID`, `SAML_IDP_CERT` | From Google (above): all three, or none |
| `ADMIN_EMAIL_DOMAIN` | Who may sign in: `raineworks.com` (the default) |
| `ADMIN_SESSION_HOURS` | How long a session lasts: 12 (the default) |

**The server's login.** The server connects as a login of its own, never the owner. Make it once, as the owner
(Dokploy's terminal for the database), before the first deploy. The migrations then grant its role what it needs:

```sql
CREATE ROLE raineworks_server NOLOGIN;
CREATE ROLE raineworks_server_login LOGIN PASSWORD '<a new password>' IN ROLE raineworks_server;
```

Then set `DATABASE_URL` to `postgres://raineworks_server_login:<password>@<internal host>:5432/<database>` and
`DATABASE_MIGRATE_URL` to the owner's (Dokploy's internal connection URL for the database), and deploy. Use passwords
of letters and digits only (`openssl rand -hex 32`): they go inside a URL. A setting left blank (Dokploy passes one
it has no value for as empty) counts as unset.

**Backups.** The messages and the activity log are only in this database: turn on Dokploy's scheduled backups for it.
