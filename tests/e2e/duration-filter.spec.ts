import { expect, test } from "@playwright/test";
import { signIn } from "./member";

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
