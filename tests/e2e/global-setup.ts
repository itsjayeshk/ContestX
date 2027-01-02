import "dotenv/config";
import pg from "pg";

const DAY = 86_400_000;

/** Ensure there are upcoming contests to interact with. They are labelled sample rows. */
export default async function globalSetup() {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  // For tests that need a known local time: a Monday in India, 09:30 to 11:30, after the other round.
  const monday = new Date(Math.floor(Date.now() / DAY) * DAY + 4 * 3600_000);
  monday.setUTCDate(monday.getUTCDate() + 7 + ((8 - monday.getUTCDay()) % 7));
  const samples = [
    ["e2e-sample", "CODEFORCES", "sample-e2e-fixture", "Sample E2E Fixture Round", "https://codeforces.com/contests", new Date(Date.now() + 3 * DAY)],
    ["e2e-monday", "CODECHEF", "sample-e2e-monday", "Sample Monday Morning Round", "https://www.codechef.com/contests", monday],
  ] as const;
  for (const [id, platform, contestId, name, url, start] of samples) {
    await client.query(
      `INSERT INTO "Contest" ("id","platform","providerContestId","name","url","startTime","durationSeconds","endTime","source","isSample","updatedAt")
       VALUES ($1,$2,$3,$4,$5,$6,7200,$7,'sample-seed',true,now())
       ON CONFLICT ("platform","providerContestId") DO UPDATE SET "startTime"=$6,"endTime"=$7,"state"='SCHEDULED'`,
      // As text, because pg writes a Date in the local time of this computer and the columns are UTC.
      [id, platform, contestId, name, url, start.toISOString(), new Date(start.getTime() + 7200_000).toISOString()],
    );
  }
  await client.end();
}
