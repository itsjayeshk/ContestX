import { signIn } from "./member";
import { randomUUID } from "node:crypto";
import pg from "pg";
import "dotenv/config";
import { expect, test } from "@playwright/test";

for (const path of ["/", "/dashboard", "/contests", "/calendar", "/analytics", "/settings"]) {
  test(`no horizontal overflow on ${path}`, async ({ page }) => {
    await signIn(page);
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const [scroll, inner] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    expect(scroll).toBeLessThanOrEqual(inner);
  });
}

test("guests can use both 404 links at 360px", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/missing-contest-link");
  const main = page.getByRole("main");
  const dashboard = main.getByRole("link", { name: "Go to dashboard" });
  const contests = main.getByRole("link", { name: "Explore contests" });
  await expect(dashboard).toHaveAttribute("href", "/dashboard");
  await expect(contests).toHaveAttribute("href", "/contests");
  await expect(dashboard).toBeInViewport({ ratio: 1 });
  await expect(contests).toBeInViewport({ ratio: 1 });
  await dashboard.press("Tab");
  await expect(contests).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/login\?next=%2Fcontests$/);
});

test("weekly availability fits a 320px screen", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await signIn(page);
  await page.goto("/contests");
  await page.getByRole("button", { name: "Weekly availability" }).tap();
  const panel = page.getByRole("region", { name: "Weekly availability" });
  const wednesday = panel.getByRole("group", { name: "Wednesday" });
  await wednesday.getByRole("button", { name: "Add hours" }).tap();
  await wednesday.getByLabel("To").fill("01:00");
  await expect(wednesday.getByText("Ends on Thursday.")).toBeVisible();
  await wednesday.getByLabel("To").fill("18:00");
  await expect(wednesday.getByRole("alert")).toBeVisible();
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  for (const control of await panel.locator("button, input, select").all()) {
    const bounds = (await control.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(320);
  }
});

test("mobile menu navigates", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("dialog").getByRole("link", { name: "Calendar" }).click();
  await expect(page).toHaveURL(/\/calendar/);
  await expect(page.getByRole("radio", { name: "Agenda" })).toHaveAttribute("aria-checked", "true");
});

test.describe("calendar date jump", () => {
  // The browser's timezone is deliberately different from the member calendar.
  test.use({ timezoneId: "America/Los_Angeles" });

  test("keyboard jump focuses an empty agenda day and keeps the calendar timezone", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await signIn(page);
    const id = randomUUID();
    const year = new Date().getUTCFullYear() + 1;
    const start = new Date(Date.UTC(year, 11, 31, 20));
    const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    try {
      await client.query(
        `INSERT INTO "Contest" ("id","platform","providerContestId","name","url","startTime","durationSeconds","endTime","source","isSample","updatedAt")
         VALUES ($1,'CODEFORCES',$1,'Sample timezone jump round','https://codeforces.com/contests',$2,3600,$3,'sample-seed',true,now())`,
        [id, start, new Date(start.getTime() + 3600_000)],
      );
      await page.goto("/calendar");
      const agenda = page.getByRole("radio", { name: "Agenda" });
      await expect(agenda).toHaveAttribute("aria-checked", "true");
      await expect(page.getByText(/Times in Asia\/Kolkata/)).toBeVisible();
      const codeforces = page.getByRole("button", { name: "Codeforces", exact: true });
      await codeforces.click();
      const date = page.getByLabel("Jump to date");
      await date.fill(`${year + 1}-01-01`);
      await date.press("Tab");
      await expect(page.getByRole("button", { name: "Go", exact: true })).toBeFocused();
      await page.keyboard.press("Enter");
      const localDay = page.getByRole("region", { name: /1 January/ });
      await expect(localDay.getByRole("heading")).toBeFocused();
      await expect(localDay.getByRole("button", { name: /Sample timezone jump round/ })).toBeVisible();

      await date.fill(`${year}-12-31`);
      await date.press("Enter");
      const emptyDay = page.getByRole("region", { name: /31 December/ });
      await expect(emptyDay.getByRole("heading")).toBeFocused();
      await expect(emptyDay.getByText("No contests on this date.")).toBeVisible();
      await expect(localDay.getByRole("button", { name: /Sample timezone jump round/ })).toBeVisible();
      await expect(agenda).toHaveAttribute("aria-checked", "true");
      await expect(codeforces).toHaveAttribute("aria-pressed", "true");
      const [scroll, inner] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
      expect(scroll).toBeLessThanOrEqual(inner);
      await page.screenshot({ path: test.info().outputPath("calendar-date-jump-360px.png") });
    } finally {
      try {
        await client.query('DELETE FROM "Contest" WHERE "id" = $1', [id]);
      } finally {
        await client.end();
      }
    }
  });
});
