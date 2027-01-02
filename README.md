# ContestX

[Website](https://contestx.onrender.com) · [Android](android/README.md) · [Contribute](CONTRIBUTING.md) · [Report a bug](https://github.com/itsjayeshk/ContestX/issues/new/choose) · [MIT license](LICENSE)

ContestX is an open-source contest tracker for the web and Android. Sign in or create an account on the website to browse upcoming rounds, compare start times, save contests and schedule reminders. You can fork, modify, self-host and redistribute it under the MIT license. Keep the copyright and license notice with copies or substantial portions.

**Android** includes offline schedules, optional sign-in with your website account, synchronized bookmarks, phone alarms, event sharing and calendar shortcuts. Guest bookmarks and local alarms remain on the phone. The Account tab opens the dashboard, full contest explorer, analytics, calendar, reminders and settings inside the app.

The web pages, contest API and individual calendar downloads require a session. Sign-in, registration, privacy, deletion instructions and health checks remain accessible. Subscribed calendars still use their private feed token. Android can fall back to public platform schedules when signed out.

**New here?** Start with the [contributor guide](CONTRIBUTING.md) or [browse issues](https://github.com/itsjayeshk/ContestX/issues). Send security reports privately as described in [SECURITY.md](SECURITY.md).


One calendar for **LeetCode, Codeforces, CodeChef, AtCoder, DMOJ, HackerRank and Kattis** contests, with reminders that schedule themselves.

A background worker collects contest schedules from all seven platforms every ~20 minutes, keeps them up to date (new rounds, moved start times, cancellations), and sends each user reminders at the times they chose (24 h, 1 h, 30 m, 15 m, 5 m before) by **email**, **browser push** and **in-app** notification. Nothing depends on a browser tab being open.

This is a contest discovery and notification product, not a judge.

---

## Contents

- [Quick start](#quick-start)
- [Architecture](#architecture)
- [Contest sources](#contest-sources)
- [How reminders work](#how-reminders-work)
- [Weekly availability](#weekly-availability)
- [Notification providers](#notification-providers)
- [Deployment](#deployment)
- [Testing](#testing)
- [Project layout](#project-layout)
- [Status and known limits](#status-and-known-limits)

---

## Quick start

Requirements: Node 22+, PostgreSQL 14+.

```bash
npm install                      # also runs `prisma generate`
cp .env.example .env             # then fill in SESSION_SECRET (and optionally email/push keys)
npx prisma migrate deploy        # create tables
npm run dev                      # web app on http://localhost:3000
npm run worker                   # in a second terminal: sync + reminder worker
```

Check that live fetching works from your network:

```bash
npm run sync:once
# LEETCODE    SUCCESS  fetched=4 new=4 ...
# CODEFORCES  SUCCESS  fetched=37 new=37 ...
# CODECHEF    SUCCESS  fetched=9 new=9 ...
```

Registration creates regular users only. Verify ownership of each existing account before listing it in `ADMIN_EMAILS` and running `npm run db:seed` manually.

### Contributor account check

1. Deploy migration `20270102_contributor_link` with `npm run db:migrate` before starting the updated app. User links are initially empty. Existing roles and passwords are unchanged.
2. After deployment, follow [the contributor steps](CONTRIBUTING.md#link-github-for-the-merge-check). A public Gist proves ownership once. The server stores the numeric GitHub ID and clears the temporary challenge after verification. Deleting the ContestX account removes this link.
3. GitHub Actions authenticates with a short-lived OIDC token. The server accepts only the contributor workflow on main in this repository. No shared secret is required. The trusted workflow uses its built-in GitHub token to identify all authors of open PRs sharing a commit and checks their numeric IDs together. It never checks out contributor code. If self-hosting, update the repository and origin in the workflow and the matching identity claims in lib/workflow-identity.ts.
4. On an existing PR, the owner or author can comment `/contestx-check`. Confirm the status appears on its current commit. In GitHub Settings → Rules → Rulesets, require the status `ContestX / linked account` from GitHub Actions for main. Enable only after the endpoint is live and the check has run. This rule is separate from the CI tests.

The status describes the author when the check ran. Recheck after an account deletion or identity change. It does not grant repository access or replace code review.

**Sample data (development only).** `npm run db:seed:sample` inserts a handful of contests named "Sample …". They are stored with `isSample = true`, carry a *Sample data* badge everywhere in the UI, are excluded from calendar feeds and analytics, and the script refuses to run when `NODE_ENV=production`. Remove them with `npm run db:seed:sample -- --remove`.

### Useful commands

| Command | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Next.js web app |
| `npm run worker` | Long-running worker: contest sync + reminder delivery |
| `npm run sync:once` | Fetch all seven platforms once and print the result |
| `npm run typecheck` | TypeScript, no emit |
| `npm test` | Unit + integration tests (Vitest) |
| `npm run test:e2e` | Browser tests (Playwright) against a running server |
| `npm run vapid:generate` | Create Web Push keys |
| `npm run db:migrate` | `prisma migrate deploy` |

---

## Architecture

```
               ┌──────────────── Next.js (App Router) ─────────────────┐
 browser ────▶ │ pages: / /dashboard /contests /calendar /analytics    │
               │        /reminders /settings /login /register /admin   │
               │ API:   auth, bookmarks, preferences, push, ics feed,  │
               │        health, cron/tick, admin/sync                  │
               └───────────────────────────┬───────────────────────────┘
                                           │ Prisma (pg adapter, UTC)
                                     ┌─────▼─────┐
                                     │ PostgreSQL│  all state lives here
                                     └─────▲─────┘
                                           │
               ┌───────────────────────────┴───────────────────────────┐
               │ worker (npm run worker)  — or POST /api/cron/tick     │
               │  every 30 s: reconcile reminders → dispatch due ones  │
               │  every 20 min: sync providers (lease-protected)       │
               └──┬──────────────┬──────────────┬─────────────┬────────┘
                  │              │              │             │
            Codeforces API   CodeChef list   LeetCode GQL   Resend / Web Push
```

- **Next.js 16 (App Router) + TypeScript**, Tailwind CSS v4, Radix primitives styled in the shadcn pattern, Motion for UI animation, React Three Fiber + Drei for the landing scene, Recharts for analytics, Zod for every input.
- **PostgreSQL + Prisma 7** (driver adapter, no Rust query engine at runtime). Every connection is forced to `timezone=UTC`; timestamps are stored in UTC and converted only for display.
- **Auth**: email + password (scrypt), random 256-bit session tokens in an `HttpOnly; SameSite=Lax` cookie, only the token's SHA-256 is stored. State-changing API calls also reject cross-origin `Origin` headers. Login and registration are rate limited.
- **No secrets reach the client.** The only public key is the VAPID *public* key, which is designed to be public.

### Data model (prisma/schema.prisma)

| Model | Purpose | Key constraints |
|---|---|---|
| `User`, `Session` | accounts, sessions | unique email, unique calendar token |
| `Contest` | normalized contest | **unique (platform, providerContestId)**; `scheduleVersion` bumps when the start time moves |
| `ContestBookmark` | saved contests | PK (user, contest) |
| `ReminderPreference` | defaults: on/off, scope, offsets, platforms, channels | unique user |
| `UserContestPreference` | per-contest exclude / custom offsets | PK (user, contest) |
| `ScheduledReminder` | one row per user × contest × offset × channel × schedule version | **unique on all five** (idempotency) |
| `NotificationDelivery` | every delivery attempt and its result; in-app inbox | **unique (reminder, attempt)** |
| `ProviderSyncLog` | each sync: status, counts, attempts, error | |
| `PushSubscription` | browser push endpoints | unique endpoint |
| `WorkerHeartbeat` | worker liveness + job leases | |

The initial migration is `prisma/migrations/0001_init/migration.sql`.

---

## Contest sources

Each platform has its own adapter in `lib/providers/`, all producing the same normalized shape (provider ID, platform, name, UTC start, duration in seconds, URL, division/kind, source). Providers run independently: one failing never blocks the others.

| Platform | Source | Notes |
|---|---|---|
| Codeforces | `GET https://codeforces.com/api/contest.list?gym=false` | Official, documented API. Codeforces asks for at most one call per 2 s; we make one call per sync. |
| CodeChef | `GET https://www.codechef.com/api/list/contests/all?...` | No documented public API. This is the public, unauthenticated JSON that codechef.com/contests itself loads. |
| LeetCode | `POST https://leetcode.com/graphql` with the `upcomingContests` query | No documented public API. This is the public, unauthenticated GraphQL query the LeetCode site uses. |

We send a descriptive `User-Agent` (add your contact via `PROVIDER_CONTACT`), poll at most every 10 minutes (default 20), never log in, never bypass rate limits or access controls. **CodeChef's and LeetCode's endpoints are not official APIs and can change or be restricted without notice; review each site's terms before deploying publicly.** If either breaks, the adapter fails loudly, keeps the last good data and shows it as stale. An aggregator such as clist.by (API key required) could be added as another adapter.

Sync rules (`lib/sync/sync-provider.ts`):

- **Deduplicate** by (platform, provider contest ID); when a platform gives no ID, a deterministic `name-slug@date` key is used.
- **Changed start time** → `previousStartTime`, `scheduleChangedAt`, `scheduleVersion + 1`. The UI shows "Moved from …"; pending reminders are recalculated.
- **Removed contests**: an upcoming contest is marked cancelled only after it is missing from **two consecutive successful** syncs.
- **Failures** (network, 429, 5xx) retry with exponential backoff and jitter; 4xx and malformed responses fail immediately. A failed fetch is logged as `FAILED` and **never** treated as an empty schedule. An empty answer while upcoming contests are known is logged as `PARTIAL` and removes nothing.
- A database **lease** stops two workers syncing the same platform at once.
- Finished contests older than `PAST_CONTEST_RETENTION_DAYS` are pruned.

Freshness is shown on every contest page and in `/admin`; a platform is stale after three missed sync intervals.

---

## How reminders work

1. **Reconcile** (`lib/reminders/reconcile.ts`), every tick and whenever a user changes something: for every upcoming, non-cancelled contest that matches the user's platforms, scope (all contests or saved only) and exclusions, ensure one `ScheduledReminder` per offset × enabled channel exists. Channels the server can't deliver (no email provider credentials, no VAPID keys, no subscribed browser) are not scheduled. Offsets that have already passed when a contest is announced are skipped rather than sent late. Stale pending rows are cancelled; previously cancelled rows are revived.
2. **Claim** (`lib/reminders/dispatch.ts`): one SQL statement moves due rows to `PROCESSING` using `FOR UPDATE SKIP LOCKED`, so concurrent workers never take the same reminder. Rows stuck in `PROCESSING` for 5 minutes (crashed worker) are reclaimed.
3. **Check before sending**: contest not cancelled, schedule version unchanged, contest not started, user's preferences still allow it, and no successful delivery already recorded for this reminder.
4. **Send** through the channel, then **record** a `NotificationDelivery` row per attempt.
5. **Retry** transient failures (network, 429, 5xx) up to 5 attempts with backoff, never past the contest start; permanent failures are marked `FAILED` and shown in `/reminders` and `/admin`.

Why this survives the hard cases:

- **Restarts / redeploys**: all state is in Postgres; the worker loop only decides when to look. A reminder that came due during downtime is sent on the next tick, or recorded as skipped if the contest already started.
- **Duplicate workers**: `SKIP LOCKED` claiming, a unique key on reminders, a unique key on (reminder, attempt), lock-owner checks on every state change, and an `Idempotency-Key: reminder-<id>` header on Resend requests.
- **Rescheduled contests**: reminders are keyed on `scheduleVersion`; old pending rows are cancelled and new ones created.
- **DST**: offsets are subtracted from UTC instants; local wall time is only computed for display (see the DST tests).

Honest limits: if the worker crashes after a push service accepted a message but before the result was recorded, that one push can be sent again after the lock expires (email retries use provider-specific idempotency keys within provider retention limits). "Accepted by provider" is not the same as "read by the user": inbox placement and device delivery are outside our control, so the UI says *accepted* or *sent to push service*, not *delivered*.

Calendar: each user has a private, rotatable **iCal feed** (`/api/calendar/feed/<token>.ics`) with alarms at their reminder times. It works with Google Calendar ("From URL"), Apple Calendar and Outlook, and every contest has an "Add to Google Calendar" link and an `.ics` download. Two-way Google Calendar sync via OAuth is not implemented.

---

## Weekly availability

**All contests → Weekly availability** hides every contest that is not completely inside the hours you have free. A weekday can have several windows. An end before the start is on the next day, an end of 00:00 is midnight, and windows that overlap or touch count as one. An empty time or the same time twice is an error, and that window is ignored until it is corrected. For 24 hours there is **All day**.

- **The whole contest counts**, from start to end, and exact edges fit: 20:00 to 22:00 is inside a window of 20:00 to 22:00. A contest of several days needs days that are free all along.
- **Timezone**: the windows are local times in the IANA timezone chosen next to them, even when the page shows times in another one.
- **Clock changes**: a contest fits when, at every moment of it, a clock in that timezone shows a time inside the windows (`lib/availability.ts`). An hour that is *skipped* is never on the clock, so it needs no window, and a window inside it is not open at all that day. An hour that is *repeated* counts both times, so 01:00 to 02:00 is two real hours that night.
- **Private**: the hours are kept in this browser (`localStorage`), separately for every account. They stay after signing out, and the panel says so next to **Reset availability**, but another account on the same device starts without them. **Reset availability** removes them, and so does deleting the account in this browser. They are not sent to the server and not part of the URL, shared links or analytics. If they cannot be read, because they are broken, from a newer version or in a timezone this browser does not know, the filter is off.

---

## Notification providers

### Email

Choose the same provider on the web service and any separate worker. The default is Resend. Never put API keys in Git, Android or NEXT_PUBLIC variables.

#### Brevo with an individually verified address

1. In [Brevo sender settings](https://help.brevo.com/hc/en-us/articles/208836149-Create-a-new-sender-From-name-and-From-email), verify a sending address you control. Confirm transactional email access is active. Free mailbox providers can affect deliverability and Brevo may rewrite the sender.
2. Set EMAIL_PROVIDER=brevo, BREVO_SENDER_EMAIL to the verified address alone and BREVO_API_KEY to a private Brevo API key. Redeploy. No SMTP port is required.
3. Send a test from Settings. Separately turn on automatic reminders and Email, choose platforms and future reminder times, and save. Check the queued email count, Reminders history and Brevo transactional logs. Check spam if the provider accepted an email but it never appeared.
4. Keep the worker or minute scheduler running. New reminders have two minutes of grace. Existing queued emails can survive a delayed tick for up to ten minutes before expiring, and never send after the contest starts. Brevo deduplicates matching request keys for 30 minutes.

#### Resend

1. Create an account at resend.com and verify a sending domain (DNS records).
2. Create an API key with sending access.
3. Set `RESEND_API_KEY` and `EMAIL_FROM` (e.g. `ContestX <reminders@yourdomain.com>`; the domain must be verified).
4. Restart web and worker, then use **Settings → Send test email**. The result is logged on the Reminders page.

Without credentials for the selected provider the email channel shows "not configured" and no email reminders are scheduled.

### Browser push (Web Push / VAPID)

1. `npm run vapid:generate`
2. Set `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` (`mailto:you@domain`). Rebuild the web app; the public key is inlined at build time.
3. In **Settings**, click **Allow notifications in this browser**, then **Send test notification**.

Push needs HTTPS in production (localhost is allowed for development). On iOS it only works after adding the site to the home screen (iOS 16.4+). Expired subscriptions (404/410) are removed automatically.

---

## Deployment

You need three things: the **web app**, a **PostgreSQL** database, and a **persistent worker**.

### Docker Compose (single host)

```bash
cp .env.example .env   # set SESSION_SECRET, APP_URL, email/push keys
docker compose up --build -d
```

Runs Postgres, `web` (runs migrations, then `next start`) and `worker` from the same image.

### Platform-as-a-service (Railway, Render, Fly.io, …)

- **Web service**: build `npm ci && npm run build`, start `npx prisma migrate deploy && npm start`.
- **Background worker** (same repo, same env): start `npm run worker`. Run at least one; more are safe.
- **Postgres**: managed instance; set `DATABASE_URL`.

### Serverless web (e.g. Vercel) without a long-running process

Deploy the web app, then call the tick endpoint every minute from any scheduler (Vercel Cron, GitHub Actions, cron-job.org, a cloud scheduler):

```bash
curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://your-app/api/cron/tick
```

The endpoint does one sync-if-due + reconcile + dispatch and is safe to call alongside a worker. A per-minute schedule means reminders can arrive up to a minute late.

### Health

`GET /api/health` returns 200 when the database is reachable and reports worker heartbeat age and provider freshness (`status: "degraded"` when the worker is down or a provider is stale). Point an uptime monitor at it. Logs are structured JSON (pino) on stdout.

---

## Testing

```bash
npm run typecheck
npm test                     # unit + integration (needs TEST_DATABASE_URL, a DB it may TRUNCATE)
npm run build && npm run test:e2e
```

- **Unit** (`tests/unit`): provider parsers against recorded response shapes (`tests/fixtures`, never loaded by the app), retry/backoff, timezone and DST handling, filters, weekly availability, calendar math, streaks, iCal output.
- **Integration** (`tests/integration`, real Postgres): sync create/update/reschedule/cancel/failure/empty-response/lease; reminder reconcile, idempotency, overrides, exclusions; dispatch exactly-once under three concurrent workers, retry with backoff, permanent failure, skip after start, crash recovery without resend, reschedule during send.
- **E2E** (`tests/e2e`, Playwright): landing, navigation, explorer filters/search, weekly availability with the keyboard only, guest gating, register → settings → scheduled reminders → exclude → bookmark, calendar views and detail panel, Ctrl+K search, health, and no horizontal overflow on phones. Set `PW_CHROMIUM_PATH` to use a specific Chromium build.

---

## Project layout

```
app/                     pages and API routes
components/
  layout/                navbar, search dialog, footer, logo
  hero/                  3D orbital scene (lazy, WebGL fallback) and landing hero
  dashboard/             stats, featured next contest, upcoming list, next reminders
  contests/              card/row, filters, explorer, reminder and calendar actions
  calendar/              month / week / agenda views and detail panel
  analytics/             Recharts dashboards
  reminders/, settings/, auth/, admin/, ui/
lib/
  providers/             codeforces.ts, codechef.ts, leetcode.ts, http.ts (retry)
  sync/                  sync engine
  reminders/             reconcile.ts, dispatch.ts
  notify/                email (Resend), push (web-push), templates
  jobs/tick.ts           one unit of background work (worker + cron endpoint)
  auth/, time.ts, calendar.ts, ics.ts, streaks.ts, participation.ts
prisma/                  schema, migration, seeds
worker/                  index.ts (long-running), sync-once.ts
types/contest.ts         client-safe shared types
tests/                   unit, integration, e2e, fixtures
```

---

## Status and known limits

See the [CI runs](https://github.com/itsjayeshk/ContestX/actions) for checks on each revision. Verify provider availability and real delivery on your deployment.

- Email and push were exercised up to the provider boundary (configuration checks, error paths, retries); sending real mail needs your Resend key and verified domain.
- CodeChef participation history has no usable public source, so analytics cover Codeforces and LeetCode only. Weekly activity uses Codeforces submissions.
- "Registration status" isn't shown: platforms don't expose it without your login, so cards link to the registration page instead.
- Two-way Google Calendar sync (OAuth) is not built; the subscribable iCal feed covers the same need read-only.
- Login rate limiting is per process; put a shared limiter in front if you run several web instances.
