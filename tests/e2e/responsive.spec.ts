import { signIn } from "./member";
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
