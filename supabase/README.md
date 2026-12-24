# Optional synthetic company service

Use a separate development project. Apply the migration in migrations/ to an empty schema. RLS and revoked grants prevent direct browser access. The company function uses Auth's user endpoint to validate a bearer token before any database access, then resolves the role from lab_members. The function handles JWT verification itself. Never expose a privileged key to Vite.

Bundle from the repository root with:

```sh
npx --no-install esbuild supabase/functions/company/index.ts --bundle --platform=neutral --format=esm --minify --outfile=/tmp/company.js
```

Deploy that bundle as the company Edge Function with its own auth check. Configure VITE_LAB_URL and VITE_LAB_PUBLISHABLE in the private build environment using only the project URL and publishable key. When omitted the cloud section is hidden.

Provision a verified test identity in Auth. A project administrator must insert its verified UUID and an explicit authority (collector, finance, manager or admin) into public.lab_members using the dashboard. Each account has an independent small synthetic run. Use minimum necessary access. No signup grants membership. No real customer records should be entered. Server-side simulation advances by one or seven days. Commands require the current revision and approval fingerprint. Refresh on conflicts. Credentials and access tokens are not persisted by the app. Sign in again after session expiry.

## Overnight mode

The second migration installs pg_cron and pg_net. A lightweight database check runs every five minutes. Only explicitly enrolled members can run. Add a row to lab_private.clock for an existing test member with its user_id and the project's HTTPS company function endpoint. The initial run is due immediately. Each succeeding tick advances a single simulated day at the top of each hour from 22:00 through 06:00 in Asia/Jerusalem. The schedule follows local clock hours, so the count can vary when clocks change. No worker persists in a browser. Keep the provider on Free.

The Edge Function verifies user tokens via Auth or claims an expiring single-use database ticket. The scheduler can only start a synthetic company and advance one day. It cannot submit an approval. A stale revision rolls back both snapshot and schedule updates. The dispatcher retries at most three times per slot, then defers to the next slot. The database audit and clock timestamps are the evidence of actual progress. Server timeouts or a paused provider can delay progress.

Open /?night=1 and sign into the server panel. The report keeps 36 scheduled runs, groups the latest overnight shift and lists current requests independently. Opening a case shows correspondence and proof. Use the pause button to disable scheduled work for this member. Manual browser simulations and financial assumptions stay separate. All mail, transactions and staff are synthetic.
