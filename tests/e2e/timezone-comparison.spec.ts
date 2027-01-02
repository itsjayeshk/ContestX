import { signIn } from "./member";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { expect, test } from "@playwright/test";

test("timezone comparison supports keyboard use, persistence and responsive screenshots", async ({ page }) => {
  const id = randomUUID();
  const start = new Date("2026-11-01T05:30:00Z");
  const end = new Date("2026-11-01T06:30:00Z");
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query(
      `INSERT INTO "Contest" ("id","platform","providerContestId","name","url","startTime","durationSeconds","endTime","source","isSample","updatedAt")
       VALUES ($1,'CODEFORCES',$1,'Timezone DST Fall-back Round','https://codeforces.com/contests',$2,3600,$3,'sample-seed',true,now())`,
      [id, start, end],
    );
    await signIn(page);
    await page.goto("/calendar");

    const agenda = page.getByRole("radio", { name: "Agenda" });
    if (await agenda.getAttribute("aria-checked") !== "true") await agenda.click();
    const jumpDate = page.getByLabel("Jump to date");
    await jumpDate.fill("2026-11-01");
    await jumpDate.press("Enter");
    await page.getByRole("button", { name: /Timezone DST Fall-back Round/ }).click();

  const dialog = page.getByRole("dialog");
  const addZone = dialog.getByRole("combobox", { name: "Add a timezone to compare" });
  const availableZone = async (name: string) => addZone.locator("option").evaluateAll((options, target) => {
    const option = options.find((item) => {
      const value = (item as HTMLOptionElement).value;
      return value.includes(target as string);
    }) as HTMLOptionElement | undefined;
    return option ? { value: option.value, label: option.textContent ?? "" } : null;
  }, name);
  const chooseByKeyboard = async (name: string) => {
    const choice = await availableZone(name);
    expect(choice).not.toBeNull();
    if (!choice) throw new Error("Expected timezone option was not found");
    const label = choice.label.trim();
    const row = dialog.getByRole("article", { name: label + " contest times" });
    const countBeforeAdd = await dialog.getByRole("article").count();
    await addZone.focus();
    // Typeahead selects the option. Enter here opens Chromium's native picker
    // and consumes the next Tab instead of moving focus to Add timezone.
    await addZone.pressSequentially(label);
    await expect(addZone).toHaveValue(choice.value);
    await expect(row).toHaveCount(0);
    await expect(addZone).toBeFocused();
    await page.keyboard.press("Tab");
    const addButton = dialog.getByRole("button", { name: /^(Add timezone|Maximum three added)$/ });
    await expect(addButton).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(addButton).toBeFocused();
    await expect(row).toBeVisible();
    await expect(dialog.getByRole("article")).toHaveCount(countBeforeAdd + 1);
  };

  await chooseByKeyboard("Asia/Kat");
  const kathmandu = dialog.getByRole("article", { name: /Asia\/Kat.*contest times/ });
  await expect(kathmandu).toContainText("UTC+05:45");
  const newYork = dialog.getByRole("article", { name: /America\/New York contest times/ });
  await chooseByKeyboard("America/New_York");
  await expect(newYork).toContainText("01:30 UTC-04:00");
  await expect(newYork).toContainText("01:30 UTC-05:00");
  await expect(newYork).toContainText("Elapsed duration 1h");
  await page.screenshot({ path: test.info().outputPath("timezone-comparison-desktop.png"), fullPage: true });

  await page.keyboard.press("Tab");
  const removeKathmandu = dialog.getByRole("button", { name: /Remove Asia\/Kat/ });
  await expect(removeKathmandu).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(kathmandu).toHaveCount(0);
  await expect(addZone).toBeFocused();
  await expect(newYork).toBeVisible();

  await chooseByKeyboard("Asia/Tokyo");
  await chooseByKeyboard("Europe/London");
  const maxButton = dialog.getByRole("button", { name: "Maximum three added" });
  await expect(maxButton).toBeFocused();
  await expect(maxButton).toHaveAttribute("aria-disabled", "true");
  await expect(addZone).toBeDisabled();

    await page.reload();
    const reloadedAgenda = page.getByRole("radio", { name: "Agenda" });
    if (await reloadedAgenda.getAttribute("aria-checked") !== "true") await reloadedAgenda.click();
    const reloadedJump = page.getByLabel("Jump to date");
    await reloadedJump.fill("2026-11-01");
    await reloadedJump.press("Enter");
    await page.getByRole("button", { name: /Timezone DST Fall-back Round/ }).click();
    const restoredDialog = page.getByRole("dialog");
    await expect(restoredDialog.getByRole("article")).toHaveCount(4);
    await expect(restoredDialog.getByRole("article", { name: /Asia\/Tokyo contest times/ })).toBeVisible();
    await expect(restoredDialog.getByRole("article", { name: /Europe\/London contest times/ })).toBeVisible();
    const mobileNewYork = restoredDialog.getByRole("article", { name: /America\/New York contest times/ });
    await expect(mobileNewYork).toContainText("01:30 UTC-04:00");
    await expect(mobileNewYork).toContainText("01:30 UTC-05:00");
    await expect(mobileNewYork).toContainText("Elapsed duration 1h");
    await page.setViewportSize({ width: 390, height: 844 });
    await mobileNewYork.scrollIntoViewIfNeeded();
    const mobileRowBounds = await mobileNewYork.boundingBox();
    expect(mobileRowBounds).not.toBeNull();
    if (!mobileRowBounds) throw new Error("New York comparison row is not rendered");
    expect(mobileRowBounds.y).toBeGreaterThanOrEqual(0);
    expect(mobileRowBounds.y + mobileRowBounds.height).toBeLessThanOrEqual(844);
    await page.screenshot({ path: test.info().outputPath("timezone-comparison-mobile.png") });
    const [scrollWidth, viewportWidth] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    expect(scrollWidth).toBeLessThanOrEqual(viewportWidth);
  } finally {
    try {
      await client.query('DELETE FROM "Contest" WHERE "id" = $1', [id]);
    } finally {
      await client.end();
    }
  }
});

test("comparison selections survive closing and reopening when storage writes fail", async ({ page }) => {
  await signIn(page);
  await page.addInitScript(() => {
    const originalSetItem = Storage.prototype.setItem;
    originalSetItem.call(localStorage, "contestx:calendar:comparison-timezones:v1", JSON.stringify(["Europe/London"]));
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === "contestx:calendar:comparison-timezones:v1") throw new DOMException("Storage blocked", "QuotaExceededError");
      return originalSetItem.call(this, key, value);
    };
  });
  await page.goto("/calendar");
  const agenda = page.getByRole("radio", { name: "Agenda" });
  if (await agenda.getAttribute("aria-checked") !== "true") await agenda.click();
  await page.getByRole("button", { name: /Sample E2E Fixture Round/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("article", { name: /Europe\/London contest times/ })).toBeVisible();
  const selector = dialog.getByRole("combobox", { name: "Add a timezone to compare" });
  const value = await selector.locator("option").evaluateAll((options) => {
    const option = options.find((item) => /Asia\/(?:Katmandu|Kathmandu)/.test((item as HTMLOptionElement).value)) as HTMLOptionElement | undefined;
    return option?.value ?? "";
  });
  expect(value).not.toBe("");
  await selector.selectOption(value);
  await dialog.getByRole("button", { name: "Add timezone" }).click();
  await expect(dialog.getByRole("article", { name: /Asia\/(?:Katmandu|Kathmandu).*contest times/ })).toBeVisible();
  await dialog.getByRole("button", { name: "Close details" }).click();
  await page.getByRole("button", { name: /Sample E2E Fixture Round/ }).click();
  const reopenedDialog = page.getByRole("dialog");
  await expect(reopenedDialog.getByRole("article", { name: /Europe\/London contest times/ })).toBeVisible();
  await expect(reopenedDialog.getByRole("article", { name: /Asia\/(?:Katmandu|Kathmandu).*contest times/ })).toBeVisible();
});

test("comparison selections survive closing and reopening when storage reads and writes fail", async ({ page }) => {
  await signIn(page);
  await page.addInitScript(() => {
    const originalGetItem = Storage.prototype.getItem;
    const originalSetItem = Storage.prototype.setItem;
    Storage.prototype.getItem = function (key: string) {
      if (key === "contestx:calendar:comparison-timezones:v1") throw new DOMException("Storage blocked", "SecurityError");
      return originalGetItem.call(this, key);
    };
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === "contestx:calendar:comparison-timezones:v1") throw new DOMException("Storage blocked", "QuotaExceededError");
      return originalSetItem.call(this, key, value);
    };
  });
  await page.goto("/calendar");
  const agenda = page.getByRole("radio", { name: "Agenda" });
  if (await agenda.getAttribute("aria-checked") !== "true") await agenda.click();
  await page.getByRole("button", { name: /Sample E2E Fixture Round/ }).click();
  const dialog = page.getByRole("dialog");
  const selector = dialog.getByRole("combobox", { name: "Add a timezone to compare" });
  const value = await selector.locator("option").evaluateAll((options) => {
    const option = options.find((item) => /Asia\/(?:Katmandu|Kathmandu)/.test((item as HTMLOptionElement).value)) as HTMLOptionElement | undefined;
    return option?.value ?? "";
  });
  expect(value).not.toBe("");
  await selector.selectOption(value);
  await dialog.getByRole("button", { name: "Add timezone" }).click();
  await dialog.getByRole("button", { name: "Close details" }).click();
  await page.getByRole("button", { name: /Sample E2E Fixture Round/ }).click();
  await expect(page.getByRole("dialog").getByRole("article", { name: /Asia\/(?:Katmandu|Kathmandu).*contest times/ })).toBeVisible();
});

test("a failed storage read does not write fallback preferences until the user changes them", async ({ page }) => {
  await signIn(page);
  await page.addInitScript(() => {
    const originalGetItem = Storage.prototype.getItem;
    const originalSetItem = Storage.prototype.setItem;
    const key = "contestx:calendar:comparison-timezones:v1";
    originalSetItem.call(localStorage, key, JSON.stringify(["Europe/London"]));
    Object.defineProperty(window, "__readSavedComparison", { value: () => originalGetItem.call(localStorage, key) });
    let comparisonWrites = 0;
    Object.defineProperty(window, "__comparisonWrites", { get: () => comparisonWrites });
    Storage.prototype.getItem = function (key: string) {
      if (key === "contestx:calendar:comparison-timezones:v1") throw new DOMException("Storage blocked", "SecurityError");
      return originalGetItem.call(this, key);
    };
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === "contestx:calendar:comparison-timezones:v1") comparisonWrites++;
      return originalSetItem.call(this, key, value);
    };
  });
  await page.goto("/calendar");
  const agenda = page.getByRole("radio", { name: "Agenda" });
  if (await agenda.getAttribute("aria-checked") !== "true") await agenda.click();
  await page.getByRole("button", { name: /Sample E2E Fixture Round/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("article", { name: /Europe\/London contest times/ })).toHaveCount(0);
  const comparison = dialog.getByRole("region", { name: "Compare timezones" });
  await expect(comparison).toHaveAttribute("data-storage-ready", "true");
  await expect.poll(() => page.evaluate(() => (window as unknown as { __comparisonWrites: number }).__comparisonWrites)).toBe(0);
  await expect.poll(() => page.evaluate(() => (window as unknown as { __readSavedComparison: () => string | null }).__readSavedComparison())).toBe(JSON.stringify(["Europe/London"]));

  await dialog.getByRole("button", { name: "Close details" }).click();
  await page.getByRole("button", { name: /Sample E2E Fixture Round/ }).click();
  const reopenedDialog = page.getByRole("dialog");
  const reopenedComparison = reopenedDialog.getByRole("region", { name: "Compare timezones" });
  await expect(reopenedComparison).toHaveAttribute("data-storage-ready", "true");
  await expect(reopenedDialog.getByRole("article", { name: /Europe\/London contest times/ })).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => (window as unknown as { __comparisonWrites: number }).__comparisonWrites)).toBe(0);
  await expect.poll(() => page.evaluate(() => (window as unknown as { __readSavedComparison: () => string | null }).__readSavedComparison())).toBe(JSON.stringify(["Europe/London"]));

  const selector = reopenedDialog.getByRole("combobox", { name: "Add a timezone to compare" });
  const tokyo = await selector.locator("option").evaluateAll((options) => {
    const option = options.find((item) => (item as HTMLOptionElement).value === "Asia/Tokyo") as HTMLOptionElement | undefined;
    return option?.value ?? "";
  });
  expect(tokyo).toBe("Asia/Tokyo");
  await selector.selectOption(tokyo);
  await reopenedDialog.getByRole("button", { name: "Add timezone" }).click();
  await expect(reopenedDialog.getByRole("article", { name: /Asia\/Tokyo contest times/ })).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __comparisonWrites: number }).__comparisonWrites)).toBe(1);
  await expect.poll(() => page.evaluate(() => (window as unknown as { __readSavedComparison: () => string | null }).__readSavedComparison())).toBe(JSON.stringify(["Asia/Tokyo"]));
});
