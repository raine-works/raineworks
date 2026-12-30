# @raineworks/api

The typed client for `@raineworks/server`, for the web zones and any other client (a native app, a script): a Hono `hc`
client over the server's `AppType`, so request and response types come from the routes with no codegen.

| Import | What it exports |
| --- | --- |
| `@raineworks/api` | `createApiClient({ url, fetch?, timeoutMs? })` (typed `hc<AppType>` client whose requests time out, an open event stream excepted), `createApiFetch`, `AppType`, `Project`, `DocsPage`, `ApiClient`, `JSONValue` (the type of a response's untyped JSON, an activity entry's `metadata`) |

Web zones don't use this package directly: `@raineworks/ui/lib/api` creates the page's single client and query cache
(see [docs/architecture.md](../../docs/architecture.md)).

```ts
import { createApiClient } from '@raineworks/api';

const api = createApiClient({ url: 'http://localhost:3032' });
const response = await api.api.build.$get({ query: { zone: 'marketing' } });
if (response.ok) console.log(await response.json());
```

The server is imported for its type only, so nothing server-side is bundled. Admin's session is an `HttpOnly` cookie
the browser sends to its own origin, so the client holds nothing for it ([docs/admin.md](../../docs/admin.md)).
