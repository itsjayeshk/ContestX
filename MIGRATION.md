# Moving ContestX to Supabase

Use an empty dedicated PostgreSQL database. Render can connect over IPv4 using the Supabase session pooler on port 5432. Use UTC and SSL. Keep the database password, session secret, VAPID keys and API credentials in private environment settings only.

1. Take an encrypted backup. Confirm the source migrations match this repository. Disable the Supabase Data API if this project only serves Prisma. Download the Supabase CA from Database Settings and point NODE_EXTRA_CA_CERTS at the local PEM file when running the transfer.
2. Set SOURCE_DATABASE_URL to the external source URI and TARGET_DATABASE_URL to the session pooler URI. URL-encode special characters in passwords. Set EXPECT_CONTEST_ID to an ID from the live public schedule to guard against copying the wrong database.
3. Run `node scripts/copy-contestx.mjs` from the repository root. This checks the exact table list, schema history, empty destination and row digests. By default it rolls back all target work. No private data is printed.
4. During a maintenance window pause application writes and scheduled jobs. Run `node scripts/copy-contestx.mjs --commit` once. It creates the source schema, copies the 12 tables including Prisma history, enables row-level security and revokes client access. Only the database owner or a suitable server role should have access.
5. Change DATABASE_URL on Render and any separate workers to the verified Supabase URI. Set DIRECT_URL to the session or direct URI for migrations, or leave it unset to reuse DATABASE_URL. Do not put database credentials into Android or NEXT_PUBLIC variables. Preserve existing session and notification secrets.
6. Build with `npm ci && npm run build`. Start with `npm run db:migrate && npm start`. Apply the enum migration before a worker sync. Keep either the worker or the existing authenticated minute scheduler running. The cron route records successful heartbeats.
7. Check /api/health, /api/contests, sign-in, bookmarks, calendar exports and reminders. Retain the old database for rollback. If any writes occurred after the snapshot, reconcile them before switching. After new writes reach Supabase, reconcile the databases before rolling back.

The four additional sources are opt-in for account notifications. Existing reminder preferences stay intact. Monitor free-tier storage and inactivity. The migration script intentionally refuses to overwrite a populated destination.
