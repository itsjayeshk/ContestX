import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { signIn } from "./member";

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
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(text);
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
