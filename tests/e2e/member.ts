import { randomUUID } from "node:crypto";
import { expect, type BrowserContext, type Page } from "@playwright/test";

// Reuse a read-only test account per worker to respect sign-up rate limits.
let cookies: Awaited<ReturnType<BrowserContext["cookies"]>> | undefined;
export async function signIn(page: Page) {
  if (!cookies) {
    const response = await page.request.post("/api/auth/register", {
      data: { email: randomUUID() + "@example.test", password: "local-test-password", timezone: "Asia/Kolkata" },
    });
    expect(response.ok()).toBeTruthy();
    cookies = await page.context().cookies();
  } else {
    await page.context().addCookies(cookies);
  }
}
