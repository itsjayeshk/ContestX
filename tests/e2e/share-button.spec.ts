import { expect, test } from "@playwright/test";

const TEST_PATH = "/login?next=%2Fcontests#section";
const EXPECTED_TITLE = "ContestX";
const EXPECTED_TEXT = "Track upcoming coding contests and never miss a round.";

test.describe("Share ContestX footer button", () => {
  test("invokes native Web Share API with privacy-safe homepage URL", async ({ page }) => {
    await page.addInitScript(() => {
      const calls: ShareData[] = [];
      (window as unknown as { __shareCalls: ShareData[] }).__shareCalls = calls;
      const writeCalls: string[] = [];
      (window as unknown as { __clipboardCalls: string[] }).__clipboardCalls = writeCalls;

      Object.defineProperty(navigator, "share", {
        configurable: true,
        writable: true,
        value: async (data: ShareData) => {
          calls.push(data);
        },
      });
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        writable: true,
        value: {
          writeText: async (text: string) => {
            writeCalls.push(text);
          },
        },
      });
    });

    await page.goto(TEST_PATH);
    await page.getByRole("contentinfo").getByRole("button", { name: "Share ContestX" }).click();

    const origin = new URL(page.url()).origin;
    const shareCalls = await page.evaluate(
      () => (window as unknown as { __shareCalls: ShareData[] }).__shareCalls,
    );
    const clipboardCalls = await page.evaluate(
      () => (window as unknown as { __clipboardCalls: string[] }).__clipboardCalls,
    );

    expect(shareCalls).toHaveLength(1);
    expect(shareCalls[0]).toEqual({
      title: EXPECTED_TITLE,
      text: EXPECTED_TEXT,
      url: `${origin}/`,
    });
    expect(clipboardCalls).toHaveLength(0);
  });

  test("silently ignores AbortError cancellation without toast or clipboard fallback", async ({ page }) => {
    await page.addInitScript(() => {
      let shareAttempts = 0;
      const writeCalls: string[] = [];
      Object.defineProperty(window, "__shareAttempts", { get: () => shareAttempts });
      (window as unknown as { __clipboardCalls: string[] }).__clipboardCalls = writeCalls;

      Object.defineProperty(navigator, "share", {
        configurable: true,
        writable: true,
        value: async () => {
          shareAttempts += 1;
          throw new DOMException("User cancelled share", "AbortError");
        },
      });
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        writable: true,
        value: {
          writeText: async (text: string) => {
            writeCalls.push(text);
          },
        },
      });
    });

    await page.goto(TEST_PATH);
    await page.getByRole("contentinfo").getByRole("button", { name: "Share ContestX" }).click();

    await expect.poll(() => page.evaluate(() => (window as unknown as { __shareAttempts: number }).__shareAttempts)).toBe(1);
    const clipboardCalls = await page.evaluate(
      () => (window as unknown as { __clipboardCalls: string[] }).__clipboardCalls,
    );
    expect(clipboardCalls).toHaveLength(0);
    await expect(page.getByText("Link copied to clipboard")).toHaveCount(0);
    await expect(page.getByRole("textbox", { name: "Share ContestX URL" })).toHaveCount(0);
  });

  test("falls back to clipboard and shows success toast when native share is unavailable", async ({ page }) => {
    await page.addInitScript(() => {
      const writeCalls: string[] = [];
      (window as unknown as { __clipboardCalls: string[] }).__clipboardCalls = writeCalls;

      Object.defineProperty(navigator, "share", {
        configurable: true,
        writable: true,
        value: undefined,
      });
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        writable: true,
        value: {
          writeText: async (text: string) => {
            writeCalls.push(text);
          },
        },
      });
    });

    await page.goto(TEST_PATH);
    await page.getByRole("contentinfo").getByRole("button", { name: "Share ContestX" }).click();

    const origin = new URL(page.url()).origin;
    await expect(page.getByText("Link copied to clipboard")).toBeVisible();
    const clipboardCalls = await page.evaluate(
      () => (window as unknown as { __clipboardCalls: string[] }).__clipboardCalls,
    );
    expect(clipboardCalls).toEqual([`${origin}/`]);
  });

  test("falls back to clipboard when native share rejects with a non-AbortError", async ({ page }) => {
    await page.addInitScript(() => {
      const writeCalls: string[] = [];
      (window as unknown as { __clipboardCalls: string[] }).__clipboardCalls = writeCalls;

      Object.defineProperty(navigator, "share", {
        configurable: true,
        writable: true,
        value: async () => {
          throw new Error("Share failed");
        },
      });
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        writable: true,
        value: {
          writeText: async (text: string) => {
            writeCalls.push(text);
          },
        },
      });
    });

    await page.goto(TEST_PATH);
    await page.getByRole("contentinfo").getByRole("button", { name: "Share ContestX" }).click();

    const origin = new URL(page.url()).origin;
    await expect(page.getByText("Link copied to clipboard")).toBeVisible();
    const clipboardCalls = await page.evaluate(
      () => (window as unknown as { __clipboardCalls: string[] }).__clipboardCalls,
    );
    expect(clipboardCalls).toEqual([`${origin}/`]);
  });

  test("shows selectable manual URL fallback when clipboard is unavailable and allows dismiss", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "share", {
        configurable: true,
        writable: true,
        value: undefined,
      });
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        writable: true,
        value: undefined,
      });
    });

    await page.goto(TEST_PATH);
    await page.getByRole("contentinfo").getByRole("button", { name: "Share ContestX" }).click();

    const origin = new URL(page.url()).origin;
    const input = page.getByRole("textbox", { name: "Share ContestX URL" });
    await expect(input).toBeVisible();
    await expect(input).toHaveValue(`${origin}/`);
    await expect(page.getByText(/Select and copy the URL manually/i)).toBeVisible();
    await expect(page.getByText("Link copied to clipboard")).toHaveCount(0);

    await expect(input).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Dismiss share URL" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(input).toHaveCount(0);
    await expect(page.getByRole("contentinfo").getByRole("button", { name: "Share ContestX" })).toBeFocused();
  });

  test("activates with Enter and Space keys", async ({ page }) => {
    await page.addInitScript(() => {
      const calls: ShareData[] = [];
      (window as unknown as { __shareCalls: ShareData[] }).__shareCalls = calls;
      Object.defineProperty(navigator, "share", {
        configurable: true,
        writable: true,
        value: async (data: ShareData) => {
          calls.push(data);
        },
      });
    });

    await page.goto(TEST_PATH);
    const button = page.getByRole("contentinfo").getByRole("button", { name: "Share ContestX" });
    await button.focus();
    await expect(button).toBeFocused();

    await page.keyboard.press("Enter");
    await expect.poll(() => page.evaluate(() => (window as unknown as { __shareCalls: ShareData[] }).__shareCalls.length)).toBe(1);

    await page.keyboard.press("Space");
    await expect.poll(() => page.evaluate(() => (window as unknown as { __shareCalls: ShareData[] }).__shareCalls.length)).toBe(2);
  });

  for (const width of [360, 1440]) {
    test(`footer has no horizontal overflow and share button is visible at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(TEST_PATH);

      const button = page.getByRole("contentinfo").getByRole("button", { name: "Share ContestX" });
      await expect(button).toBeVisible();
      await expect(button).toBeInViewport({ ratio: 1 });

      const [scrollWidth, innerWidth] = await page.evaluate(() => [
        document.documentElement.scrollWidth,
        window.innerWidth,
      ]);
      expect(scrollWidth).toBeLessThanOrEqual(innerWidth);
    });
  }
});
