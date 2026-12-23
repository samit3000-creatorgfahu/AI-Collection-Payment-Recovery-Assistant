# Optional synthetic company service

Use a separate development project. Apply the migration in migrations/ to an empty schema. RLS and revoked grants prevent direct browser access. The company function uses Auth's user endpoint to validate a bearer token before any database access, then resolves the role from lab_members. The function handles JWT verification itself. Never expose a privileged key to Vite.

Bundle from the repository root with:

```sh
npx --no-install esbuild supabase/functions/company/index.ts --bundle --platform=neutral --format=esm --minify --outfile=/tmp/company.js
```

Deploy that bundle as the company Edge Function with its own auth check. Configure VITE_LAB_URL and VITE_LAB_PUBLISHABLE in the private build environment using only the project URL and publishable key. When omitted the cloud section is hidden.

Provision a verified test identity in Auth. A project administrator must insert its verified UUID and an explicit authority (collector, finance, manager or admin) into public.lab_members using the dashboard. Each account has an independent small synthetic run. Use minimum necessary access. No signup grants membership. No real customer records should be entered. Server-side simulation advances by one or seven days. Commands require the current revision and approval fingerprint. Refresh on conflicts. Credentials and access tokens are not persisted by the app. Sign in again after session expiry.
