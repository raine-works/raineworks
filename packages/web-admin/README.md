# @raineworks/web-admin

The `admin` zone at `/admin`: the back office for whoever signs in with a raineworks account. What it does, signing
in, and deploying it: [docs/admin.md](../../docs/admin.md). How a zone is built: [docs/frontend.md](../../docs/frontend.md).

| Path | What |
| --- | --- |
| `src/router.tsx` | Its pages (the module comment lists them), each `noindex` and out of the sitemap |
| `src/components/admin-shell.tsx` | The frame: header, navigation, who's signed in; the way to sign in for anyone who isn't |
| `src/routes/*.tsx` | The dashboard, the messages and a message, the announcements, activity, status, sign-in |
| `src/components/announcement-form.tsx` | Writing or changing an announcement: what it says, when it shows, and its preview |
| `src/lib/announcements.ts` | The form's draft, what's wrong with it, and a schedule in words |
| `src/lib/admin.ts` | Each page's query through the typed client, and the words and links pages share |

Every page is prerendered as the frame and asks the server who's signed in in the browser: nothing of admin's is in
its HTML. The server decides what anyone may do; nothing here is a check. Used on phones too: check every page at
375px wide.

```bash
bun run dev    # at the root: then http://127.0.0.1:3032/admin, signed in as ADMIN_DEV_EMAIL
```
