import { expect, test } from "@playwright/test";
import { signIn } from "./member";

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
