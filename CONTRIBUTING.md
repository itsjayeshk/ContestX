# Contributing to ContestX

ContestX tracks programming contests. Contributions to the Android app, website, providers, accessibility, tests and documentation are welcome.

## Link GitHub for the merge check

You can read the code and open a PR without a ContestX account. Before merge, sign in at [ContestX Settings](https://contestx.onrender.com/settings#github) and select **Link GitHub account**. Publish only your own code in a public GitHub Gist named `contestx.txt`, paste its URL in Settings and verify within ten minutes. Delete the Gist after verification. Never share a password, cookie or access token.

The website stores your numeric GitHub ID and reports link status publicly for open PRs. It does not publish your email. Comment `/contestx-check` on your PR after linking. Local development and automated tests should use isolated test accounts.

The check runs when GitHub requests or finishes CI for your PR. If CI needs approval or your branch has conflicts, you can still request the check with the comment below.

### If the linked account check fails

- **Link GitHub** means at least one author of an open PR with this exact commit still needs to link. Use the GitHub account that opened your PR. Never post your verification code in the PR.
- **Verification unavailable** means the service could not complete the check. Wait a minute and retry. You do not need to create another account.
- To retry, post `/contestx-check` as the entire text of a new PR conversation comment. The PR author or repository owner can do this. No new commit is needed.
- If the code expired, generate a fresh code in Settings and update the public Gist before verifying. Delete the Gist after success.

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

Visit http://localhost:3000 and create a local test account to browse the website. GitHub contributions do not require a production account. Keep the development, test and production databases separate; tests truncate the test database.

Create separate empty databases for development, tests and migration checks. Configure DATABASE_URL, TEST_DATABASE_URL and SHADOW_DATABASE_URL accordingly. Set SESSION_SECRET to a new random value of at least 32 characters. Leave DIRECT_URL empty unless you have a separate migration connection. Never use a shared or production database. Tests truncate the test database.

```sh
npm run db:migrate
npm run db:seed:sample
npm run dev
```

Visit http://localhost:3000. To run sync and reminder jobs, start `npm run worker` in another terminal. Keep real delivery keys unset during testing. See the [Android build guide](android/README.md) for mobile changes.

## Add a provider fixture

Provider unit tests never contact a live platform. Each parser is a plain function that takes an already fetched response body and returns normalized contests (see the `NormalizedContest` shape in [lib/providers/types.ts](lib/providers/types.ts#L4-L15)). The network call lives only in the provider wrapper, for example `codechefProvider.fetchContests` in [lib/providers/codechef.ts](lib/providers/codechef.ts#L91-L99), so tests call the parser directly with a saved fixture.

### Worked example: CodeChef

Trace `START215` through three files:

- Parser: [`parseCodeChef`](lib/providers/codechef.ts#L32-L89) in [lib/providers/codechef.ts](lib/providers/codechef.ts), which validates the body with the Zod schemas at the top of that file.
- Fixture: [tests/fixtures/codechef.json](tests/fixtures/codechef.json)
- Test: the "CodeChef adapter" block in [tests/unit/providers.test.ts](tests/unit/providers.test.ts#L37-L49)

The smallest synthetic input that produces this contest, with the fixed clock the test pins (`NOW`) and a 30-day past window, is:

```ts
const NOW = new Date("2026-10-25T00:00:00Z");
const payload = {
  status: "success",
  future_contests: [
    {
      contest_code: "START215",
      contest_name: "Starters 215",
      contest_start_date_iso: "2026-10-29T20:00:00+05:30",
      contest_end_date_iso: "2026-10-29T22:00:00+05:30",
    },
  ],
};

const { contests, skipped } = parseCodeChef(payload, NOW, 30);
```

For this input the parser returns one contest and `skipped` is `0`:

| Field | Expected value | Where it comes from |
| --- | --- | --- |
| `platform` | `"CODECHEF"` | Hardcoded by the parser. |
| `providerContestId` | `"START215"` | The `contest_code`, used as the stable ID. If a provider gave no code, the parser falls back to `fallbackContestKey` (slugged name plus start date). |
| `name` | `"Starters 215"` | `contest_name`, trimmed. |
| `startTime` | `2026-10-29T14:30:00.000Z` | `contest_start_date_iso` converted to UTC: 20:00 at `+05:30` is 14:30 UTC. |
| `durationSeconds` | `7200` | End minus start (22:00 minus 20:00). With no end date, the parser uses `contest_duration` minutes instead: `START216` in the fixture has `"120"` and no end date, and also yields `7200`. |
| `url` | `"https://www.codechef.com/START215"` | Built from `contest_code`. |
| `division` | `null` | The name carries no `Div.` marker. `START216 (Div. 2)` yields `"Div. 2"`. |
| `kind` | `"Starters"` | Set when the name matches `/starters/i`. |
| `source` | `"codechef-contest-list"` | Hardcoded by the parser. |

Entries the parser cannot use do not abort the run. In the full fixture, the entry without a start date is counted in `skipped`, and `PRACTICE` (2009) falls outside the 30-day window measured back from the fixed `NOW`, so it is dropped without being counted as skipped. The test asserts all of this: the kept IDs, the UTC start, the duration, the URL, and `skipped` of `1`.

### Add your own fixture

1. Create `tests/fixtures/<provider>.json` holding the smallest response that exercises the parser. Copy the field names from the Zod schemas in the provider file, keep only the fields the parser reads, and invent the values. Fixtures are loaded only by tests (see [tests/fixtures/README.md](tests/fixtures/README.md)); the app never reads them.
2. Add a test in [tests/unit/providers.test.ts](tests/unit/providers.test.ts) that imports the parser, loads the fixture with the `fixture(name)` helper at the top of that file, and passes a fixed `now` date. Never pass the current date: the past-window cutoff depends on `now`, so an unfixed clock makes the test pass or fail depending on when it runs.
3. Assert the stable fields: `providerContestId`, `startTime.toISOString()`, `durationSeconds`, `url`, and the `skipped` count. Where the parser supports it, also cover a missing field, a timezone offset, and a duplicate entry.
4. Run the focused test from the repository root:

```sh
npm run test:unit -- tests/unit/providers.test.ts
```

### Keep credentials and personal data out of fixtures

- Never paste API keys, tokens, cookies, session secrets, or values from your `.env` into a fixture, a test, a screenshot, or a log. The parser test needs none of them: it calls the parser, not the live `fetchContests` wrapper.
- If you shrink a captured real response down to a fixture, delete every field the parser does not read, and replace user-specific values (usernames, emails, private calendar URLs, account IDs) with placeholders such as `example-user` or `000000`. Invent contest names and codes instead of copying data that belongs to a real person.
- A fixture must pass with the network unplugged and all delivery keys unset. If a live response only works with your personal credentials, that part belongs outside the unit test, not in the fixture.

## Check your change

Apply the migrations to the isolated test database too. For example, in a POSIX shell with TEST_DATABASE_URL exported, run `DIRECT_URL="$TEST_DATABASE_URL" npm run db:migrate`. On PowerShell set `$env:DIRECT_URL` to your local test URL just for the migration and clear it afterwards.

```sh
npm run typecheck
npm test
node --test android/schedule.test.mjs
npm run build
npx playwright install chromium
npm run test:e2e
```

Stop any development server on port 3000 before running browser tests. The browser tests create sample rows and disposable accounts in the development database.

- Provider changes should include sanitized fixtures and tests for missing fields, time zones and duplicates (see [Add a provider fixture](#add-a-provider-fixture)). Respect provider terms and rate limits.
- For UI work, include a screenshot at a narrow width. For Android changes, state the device or emulator API level tested and whether you tested offline use.
- Keep credentials, signing keys, private calendar URLs and user information out of patches, screenshots and logs.

## Submit

Push the branch to your fork and open a pull request against `itsjayeshk/ContestX:main`. Explain what changed, link the issue, and list the checks you actually ran. Use small focused commits. Reviewers may request changes before merging.

Contributions are offered under the [MIT license](LICENSE). Only submit work you have the right to share. Treat others with respect, focus on the change and welcome first-time contributors. See [security reporting](SECURITY.md) for private disclosures.
