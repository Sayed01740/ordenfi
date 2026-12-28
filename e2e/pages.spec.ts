import { expect, test } from "@playwright/test";
import { isolate } from "./fake-wallet";

for (const path of ["/", "/app", "/analytics", "/docs", "/docs/quick-start", "/invoice", "/receipt", "/welcome", "/errors"]) {
  test(`${path} loads without a crash`, async ({ page }) => {
    const crashes: string[] = [];
    page.on("pageerror", (error) => crashes.push(error.message));
    await isolate(page);
    expect((await page.goto(path))?.status()).toBe(200);
    await expect(page.getByRole("heading").first()).toBeVisible();
    expect(crashes).toEqual([]);
  });
}

test("a crash in the page is reported once, without private values", async ({ page }) => {
  await isolate(page);
  const reports: string[] = [];
  page.on("request", (request) => { if (request.url().endsWith("/api/errors")) reports.push(request.postData() ?? ""); });
  await page.goto("/docs");
  await page.waitForLoadState("networkidle");
  const secret = "ab".repeat(32);
  await page.evaluate((key) => { for (let i = 0; i < 3; i++) setTimeout(() => { throw new Error(`boom 0x${key}`); }, 0); }, secret);
  await expect.poll(() => reports.length).toBe(1);
  expect(reports[0]).toContain("boom");
  expect(reports[0]).not.toContain(secret);
});
