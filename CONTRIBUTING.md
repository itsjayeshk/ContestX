# Contributing to ContestX

ContestX tracks programming contests. Contributions to the Android app, website, providers, accessibility, tests and documentation are welcome.

## Pick a task

Search [open issues](https://github.com/itsjayeshk/ContestX/issues) before starting. For a large change, open a feature request to discuss the behavior first. Small fixes can go straight to a pull request. Good first contributions include adding a provider fixture, improving a keyboard interaction or clarifying the setup guide.

## Run a local copy

Fork the repository and clone **your fork**. Create a topic branch from main. Install Node.js 22 or newer and PostgreSQL 14 or newer. Run these commands in your clone.

```sh
git switch -c fix/short-description
cp .env.example .env
npm ci
```

On Windows PowerShell, the same first run looks like this:

```powershell
git switch -c docs/short-description
if (-not (Test-Path .env)) { Copy-Item .env.example .env } else { Write-Host ".env already exists; keeping it" }
npm ci
```

The `Test-Path` guard keeps an existing `.env` instead of overwriting it. Then edit `.env` as described above: point `DATABASE_URL`, `TEST_DATABASE_URL` and `SHADOW_DATABASE_URL` at separate empty local databases (never a shared or production database), set `SESSION_SECRET` to a new random value of at least 32 characters, and leave `DIRECT_URL` empty unless you have a separate migration connection. Use placeholders only — never commit real credentials. Then migrate, seed and start the site:

```powershell
npm run db:migrate
npm run db:seed:sample
npm run dev
```

Visit http://localhost:3000. Keep the development, test and production databases separate; tests truncate the test database.

Create separate empty databases for development, tests and Prisma's shadow database. Copy `.env.example` to `.env`, point `DATABASE_URL`, `TEST_DATABASE_URL` and `SHADOW_DATABASE_URL` at those databases, set `SESSION_SECRET` to a new random value of at least 32 characters, and leave `DIRECT_URL` empty unless you have a separate migration connection. Never point local commands or tests at production data; tests truncate the test database.

```sh
npm run db:migrate
npm run db:seed:sample
npm run dev
```

Visit http://localhost:3000. To run sync and reminder jobs, start `npm run worker` in another terminal with the same `.env`. To check the Android build, follow the [Android build guide](android/README.md). Keep real delivery keys, signing keys and production database URLs out of local examples, fixtures and screenshots.

## Check your change

Apply the migrations to the isolated test database too. For example, in a POSIX shell with TEST_DATABASE_URL set to the test database, run `DATABASE_URL=$TEST_DATABASE_URL npm run db:migrate:deploy` before `npm test`. Then run the checks that match your change:

```sh
npm run typecheck
npm test
node --test android/schedule.test.mjs
npm run build
npx playwright install chromium
npm run test:e2e
```

Stop any development server on port 3000 before running browser tests. The browser tests write sample rows to the test database and may delete rows there. Keep development, test and production databases separate.

- Provider changes should include sanitized fixtures and tests for missing fields, time zones and duplicate contests.
- For UI work, include a screenshot at a narrow width. For Android changes, state the device or emulator and Android version used.
- Keep credentials, signing keys, private calendar URLs and user information out of patches, screenshots and logs.

## Submit

Push the branch to your fork and open a pull request against `itsjayeshk/ContestX:main`. Explain what changed, how you checked it, and link the issue it closes. By contributing, you agree that your contribution is licensed under the repository's MIT License.

Contributions are offered under the [MIT license](LICENSE). Only submit work you have the right to share.
