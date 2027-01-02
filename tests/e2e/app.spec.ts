import { signIn } from "./member";
// Share this worker's read-only account instead of spending another sign-up slot.
import "./timezone-comparison";
import { readFile } from "node:fs/promises";
import { PLATFORMS } from "../../types/contest";
import { expect, test, type Page } from "@playwright/test";

function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
  return errors;
}

test("landing page answers 'what is next and when'", async ({ page }) => {
  await signIn(page);
  const errors = trackErrors(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Never miss");
  await expect(page.getByText("Next contest").first()).toBeVisible();
  await expect(page.getByRole("timer").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Explore Contests" })).toHaveAttribute("href", "/contests");
  expect(errors).toEqual([]);
});

test("protected pages redirect before loading data and public support pages work", async ({ page }) => {
  for (const path of ["/", "/dashboard", "/contests", "/calendar", "/analytics", "/reminders", "/settings", "/admin"]) {
    await page.goto(path);
    await expect(page).toHaveURL("/login?next=" + encodeURIComponent(path));
    await expect(page.getByLabel("Password")).toBeVisible();
    await expect(page.getByText("Sample E2E Fixture Round")).toHaveCount(0);
  }
  for (const path of ["/login", "/register", "/android-privacy", "/delete-account"]) {
    await page.goto(path);
    await expect(page).toHaveURL(path);
  }
  await signIn(page);
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "This page doesn't exist." })).toBeVisible();
  await expect(page.getByText("Provider health")).toHaveCount(0);
});

test("contest explorer filters, searches and switches layout", async ({ page }) => {
  await signIn(page);
  const errors = trackErrors(page);
  await page.goto("/contests");
  await page.getByLabel("Search contests by name").fill("E2E Fixture");
  await expect(page.getByRole("link", { name: "Sample E2E Fixture Round" })).toBeVisible();
  await expect(page).toHaveURL(/q=E2E/);
  await page.getByRole("button", { name: "LeetCode" }).click();
  await expect(page.getByText("Nothing matches these filters")).toBeVisible();
  await page.getByRole("button", { name: "Reset filters" }).click();
  await page.getByRole("radio", { name: "Grid" }).click();
  await expect(page.getByRole("article").first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("exports only the filtered contests as CSV", async ({ page }) => {
  await signIn(page);
  await page.goto("/contests?q=E2E");
  const button = page.getByRole("button", { name: "Export CSV" });
  const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
  expect(download.suggestedFilename()).toBe("contestx-contests.csv");
  const rows = (await readFile(await download.path(), "utf8")).trimEnd().split("\r\n");
  expect(rows).toHaveLength(2);
  expect(rows[1]).toMatch(/^Codeforces,Sample E2E Fixture Round,.+Z,.+Z,https:\/\/codeforces\.com\/contests$/);
  await page.getByLabel("Search contests by name").fill("no contest has this name");
  await expect(button).toBeDisabled();
});

// Keep this read-only contest test with the shared member fixture in this file.
// A separate spec/worker can otherwise consume another limited sign-up slot.
test("contest poster exports a local PNG and the matching public text", async ({ page }) => {
  await signIn(page);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/contests");
  const trigger = page.getByRole("button", { name: "Share poster for Sample E2E Fixture Round" });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Share contest poster" });
  const preview = dialog.getByRole("img");
  await expect(preview).toBeVisible();
  await expect(preview).toHaveAttribute("src", /^data:image\/png;base64,/);
  const text = await dialog.getByLabel("Shareable text").inputValue();
  expect(text).toContain("Sample E2E Fixture Round");
  expect(text).toContain("Asia/Kolkata (UTC+05:30)");
  expect(text).toContain("SAMPLE DATA");
  await expect(preview).toHaveAttribute("alt", text);
  await dialog.getByRole("button", { name: "Copy text" }).click();
  await expect(dialog.getByText("Text copied.", { exact: true })).toBeVisible();
  expect((await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n")).toBe(text);
  const downloading = page.waitForEvent("download");
  await dialog.getByRole("link", { name: "Download PNG" }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe("contestx-poster.png");
  const file = await readFile((await download.path())!);
  expect(file.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  await download.saveAs(test.info().outputPath("sample-contest-poster.png"));
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: test.info().outputPath("contest-poster-390px.png") });
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();

  // If canvas cannot export, the same public text remains available to select.
  await page.evaluate(() => { HTMLCanvasElement.prototype.toDataURL = () => "data:,"; });
  await trigger.click();
  await expect(dialog.getByText("Image export is unavailable.", { exact: false })).toBeVisible();
  await expect(dialog.getByLabel("Shareable text")).toHaveValue(text);
  await expect(dialog.getByRole("link", { name: "Download PNG" })).toHaveCount(0);
});

test("comparison survives filters and layout changes and supports keyboard removal", async ({ page }) => {
  await signIn(page);
  const bookmarkWrites: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/api/bookmarks") && request.method() === "POST") bookmarkWrites.push(request.url());
  });
  await page.goto("/contests");
  // Use the seeded round to supply four distinct choices without changing the database.
  await page.route("**/api/contests", async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    const sample = data.contests.find((c: { id: string }) => c.id === "e2e-sample");
    // In the test account's Asia/Kolkata timezone this round crosses midnight.
    const contests = ["Alpha", "Beta", "Gamma", "Delta"].map((name) => ({
      ...sample, id: name, name, url: `https://example.test/rounds/${name}`,
      startTime: "2099-01-05T17:30:00.000Z", endTime: "2099-01-05T19:30:00.000Z",
    }));
    await route.fulfill({ response, json: { ...data, contests } });
  });
  await page.getByRole("button", { name: "Reload" }).click();
  const toggle = (name: string) => page.getByRole("checkbox", { name: `Compare ${name}` });
  const summary = page.getByRole("heading", { name: /Compare contests/ });
  const comparison = page.getByRole("region", { name: "Contest comparison" });
  const cards = comparison.getByRole("article");
  await toggle("Alpha").check();
  await expect(cards).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await toggle("Beta").press("Space");
  await expect(summary).toContainText("2 of 3");
  await expect(toggle("Beta")).toBeFocused();
  await expect(toggle("Beta")).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(cards).toHaveCount(2);
  const alpha = comparison.getByRole("article", { name: "Alpha" });
  await expect(alpha).toContainText("Codeforces");
  await expect(alpha).toContainText("Upcoming");
  await expect(alpha).toContainText("2h");
  await expect(alpha.locator("time")).toHaveText([/5 Jan.*23:00 IST/, /6 Jan.*01:00 IST/]);
  await expect(alpha.getByRole("link")).toHaveAttribute("href", "https://example.test/rounds/Alpha");
  const search = page.getByRole("searchbox", { name: "Search contests by name" });
  await search.fill("Alpha");
  await expect(toggle("Beta")).toHaveCount(0);
  await expect(cards).toHaveCount(2);
  await expect(summary).toContainText("2 of 3");
  await search.clear();
  await expect(toggle("Beta")).toBeChecked();
  await page.getByRole("radio", { name: "Grid" }).click();
  await expect(toggle("Alpha")).toBeChecked();
  await toggle("Gamma").check();
  await expect(cards).toHaveCount(3);
  const positions = () => cards.evaluateAll((items) => items.map((item) => item.getBoundingClientRect().top));
  expect(new Set(await positions()).size).toBe(1);
  await expect(toggle("Delta")).toBeDisabled();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(new Set(await positions()).size).toBe(3);
  expect(await comparison.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await expect(toggle("Gamma")).toBeChecked();
  await page.getByRole("button", { name: "Remove Beta from comparison" }).press("Enter");
  await expect(summary).toBeFocused();
  await expect(toggle("Beta")).not.toBeChecked();
  await toggle("Delta").check();
  await page.getByRole("button", { name: "Clear all", exact: true }).press("Space");
  await expect(summary).toBeFocused();
  await expect(summary).toContainText("0 of 3");
  await expect(cards).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: /^Compare /, checked: true })).toHaveCount(0);
  expect(bookmarkWrites).toEqual([]);
});

test("refresh updates a rescheduled round and drops cancelled or removed selections", async ({ page }) => {
  await signIn(page);
  await page.goto("/contests");
  const response = await page.request.get("/api/contests");
  const data = await response.json();
  const sample = data.contests.find((c: { id: string }) => c.id === "e2e-sample");
  const [alpha, beta, gamma] = ["Alpha", "Beta", "Gamma"].map((name) => ({
    ...sample, id: name, name, url: `https://example.test/rounds/${name}`,
  }));
  let contests = [alpha, beta, gamma];
  await page.route("**/api/contests", (route) => route.fulfill({ json: { ...data, contests } }));
  const reload = page.getByRole("button", { name: "Reload contest list" });
  const panel = page.getByRole("region", { name: "Contest comparison" });
  const toggle = (name: string) => page.getByRole("checkbox", { name: `Compare ${name}` });
  await reload.click();
  for (const round of contests) await toggle(round.name).check();
  await expect(panel.getByRole("link")).toHaveCount(3);

  const moved = {
    ...alpha, url: "https://example.test/new-round", durationSeconds: 5400,
    startTime: "2099-02-01T10:00:00Z", endTime: "2099-02-01T11:30:00Z",
  };
  contests = [moved, { ...beta, cancelled: true }, gamma];
  await reload.click();
  const card = panel.getByRole("article", { name: "Alpha" });
  await expect(card.getByRole("link")).toHaveAttribute("href", moved.url);
  await expect(card.locator("time")).toHaveText([/1 Feb.*15:30 IST/, /1 Feb.*17:00 IST/]);
  await expect(card).toContainText("1h 30m");
  await expect(panel).toContainText("2 of 3");
  await expect(toggle("Beta")).toHaveCount(0);
  await expect(page.locator(`a[href="${alpha.url}"], a[href="${beta.url}"]`)).toHaveCount(0);
  await page.getByRole("radio", { name: "Grid" }).click();
  await expect(page.getByRole("article", { name: "Beta" })).toContainText("Cancelled");
  await expect(page.locator(`a[href="${beta.url}"]`)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add Beta to calendar" })).toHaveCount(0);

  contests = [moved];
  await reload.click();
  await expect(panel).toContainText("1 of 3");
  await expect(page.locator(`a[href="${gamma.url}"]`)).toHaveCount(0);
  await expect(toggle("Alpha")).toBeChecked();

  // Restoring the feed must not silently reselect a previously dropped round.
  contests = [moved, beta, gamma];
  await reload.click();
  await expect(toggle("Beta")).not.toBeChecked();
  await expect(toggle("Gamma")).not.toBeChecked();
  await expect(panel).toContainText("1 of 3");
});

test("shared filters survive switching to sign-up and logout revokes feed access", async ({ page }) => {
  const path = "/contests?q=E2E";
  const api = page.request;
  expect((await api.get("/api/contests/e2e-sample/ics")).status()).toBe(401);
  expect((await api.post("/api/timezone", { data: { timezone: "UTC" } })).status()).toBe(401);
  await page.goto(path);
  await page.getByRole("main").getByRole("link", { name: "Create an account" }).click();
  await expect(page.getByRole("heading", { name: "Create your account." })).toBeVisible();
  await page.getByLabel("Email").fill("shared-" + Date.now() + "@example.test");
  await page.getByLabel("Password").fill("a-long-test-password");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(path);
  await expect(page.getByRole("link", { name: "Sample E2E Fixture Round" })).toBeVisible();
  expect((await api.get("/api/contests/e2e-sample/ics")).status()).toBe(200);
  await api.post("/api/auth/logout");
  expect((await api.get("/api/contests")).status()).toBe(401);
});

test("sign-in preserves internal return links and ignores outside destinations", async ({ page }) => {
  await page.goto("/login?next=" + encodeURIComponent("https://example.org/"));
  const register = page.getByRole("main").getByRole("link", { name: "Create an account" });
  await expect(register).toHaveAttribute("href", "/register");
  await page.goto("/register?next=" + encodeURIComponent("/contests?q=E2E"));
  await page.getByRole("main").getByRole("link", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/login?next=" + encodeURIComponent("/contests?q=E2E"));
});

test("register, set reminder defaults, and see scheduled reminders", async ({ page }) => {
  const errors = trackErrors(page);
  const email = `e2e-${Date.now()}@example.test`;
  await page.goto("/register");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("a-long-test-password");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/settings/);

  // Choose 24h + 1h + 15m and save.
  await page.getByRole("button", { name: "24 hours before" }).click();
  await page.getByRole("button", { name: "Save reminder settings" }).click();
  await expect(page.getByText("Reminder settings saved")).toBeVisible();

  await page.goto("/reminders");
  const row = page.getByRole("listitem").filter({ hasText: "Sample E2E Fixture Round" });
  await expect(row).toBeVisible();
  await expect(row).toContainText("1d before");
  await expect(row).toContainText("1h before");

  // Exclude this contest; its reminders disappear.
  await row.getByRole("button", { name: /Cancel reminders/ }).click();
  await expect(page.getByText("Reminders cancelled for this contest")).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Sample E2E Fixture Round" })).toHaveCount(0);

  // Bookmark from the explorer and see it under saved contests.
  await page.goto("/contests?q=E2E");
  await page.getByRole("button", { name: /Save Sample E2E Fixture Round/ }).click();
  await expect(page.getByText("Contest saved")).toBeVisible();
  await page.goto("/reminders");
  await expect(page.getByRole("region", { name: /Saved contests/ }).getByText("Sample E2E Fixture Round")).toBeVisible();
  expect(errors).toEqual([]);
});

test("calendar switches views and opens the detail panel", async ({ page }) => {
  await signIn(page);
  await page.goto("/calendar");
  await page.getByRole("radio", { name: "Agenda" }).click();
  await page.getByRole("button", { name: /Sample E2E Fixture Round/ }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Sample E2E Fixture Round" })).toBeVisible();
  await expect(dialog.getByRole("link", { name: /Open on Codeforces/ })).toHaveAttribute("href", "https://codeforces.com/contests");
  await page.keyboard.press("Escape");
  await page.getByRole("radio", { name: "Week" }).click();
  await page.getByRole("radio", { name: "Month" }).click();
  await expect(page.getByRole("grid")).toBeVisible();
});

test("calendar date jump validates input and focuses days in month and week views", async ({ page }) => {
  await signIn(page);
  await page.goto("/calendar");
  const date = page.getByLabel("Jump to date");
  const month = page.getByRole("radio", { name: "Month" });
  const leetcode = page.getByRole("button", { name: "LeetCode" });
  await leetcode.click();
  const originalMonth = await page.getByRole("grid").getAttribute("aria-label");

  await date.fill("2027-02-29");
  await date.press("Enter");
  await expect(page.getByText("Enter a valid date in YYYY-MM-DD format.")).toBeVisible();
  await expect(date).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByRole("grid")).toHaveAttribute("aria-label", originalMonth!);

  await date.fill("2096-02-29");
  await date.press("Enter");
  await expect(page.getByRole("grid", { name: "February 2096" })).toBeVisible();
  await expect(page.getByRole("gridcell", { name: /29 February, 0 contests/ })).toBeFocused();
  await expect(month).toHaveAttribute("aria-checked", "true");
  await expect(leetcode).toHaveAttribute("aria-pressed", "true");
  await expect(date).toHaveAttribute("aria-invalid", "false");

  // Same-month and repeated jumps must focus again even without a remount.
  await date.fill("2096-02-28");
  await date.press("Enter");
  const day = page.getByRole("gridcell", { name: /28 February, 0 contests/ });
  await expect(day).toBeFocused();
  await date.press("Enter");
  await expect(day).toBeFocused();

  const week = page.getByRole("radio", { name: "Week" });
  await week.click();
  await date.fill("2097-01-01");
  await date.press("Enter");
  await expect(page.getByRole("heading", { name: /1 January, 0 contests/ })).toBeFocused();
  await expect(week).toHaveAttribute("aria-checked", "true");
  await expect(leetcode).toHaveAttribute("aria-pressed", "true");
});

test("search dialog opens with Ctrl+K", async ({ page }) => {
  await signIn(page);
  await page.goto("/dashboard");
  await page.keyboard.press("Control+k");
  await page.getByPlaceholder("Find a contest").fill("Fixture");
  await expect(page.getByRole("option", { name: /Sample E2E Fixture Round/ })).toBeVisible();
});

test("health endpoint reports database status", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.database).toBe("ok");
  expect(body.providers.map((p: { platform: string }) => p.platform).sort()).toEqual([...PLATFORMS].sort());
});

// Reuse the shared member fixture so this test does not consume another signup slot.
test("duration combines with search and platform and survives a shared URL", async ({ page }) => {
  await signIn(page);
  await page.goto("/contests?q=E2E&platform=CODEFORCES");
  const duration = page.getByRole("combobox", { name: "Maximum duration" });
  await expect(duration).toHaveValue("any");
  await expect(page.getByRole("link", { name: "Sample E2E Fixture Round" })).toBeVisible();

  await duration.selectOption("1h");
  await expect(page.getByText("Nothing matches these filters")).toBeVisible();
  await expect(page).toHaveURL(/duration=1h/);
  const sharedUrl = page.url();
  await page.goto(sharedUrl);
  await expect(duration).toHaveValue("1h");
  await expect(page.getByLabel("Search contests by name")).toHaveValue("E2E");
  await expect(page.getByRole("button", { name: "Codeforces" })).toHaveAttribute("aria-pressed", "true");

  await duration.selectOption("2h");
  await expect(page.getByRole("link", { name: "Sample E2E Fixture Round" })).toBeVisible();
  await duration.selectOption("any");
  await expect(page).not.toHaveURL(/duration=/);
});
