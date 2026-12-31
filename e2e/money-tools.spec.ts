import { expect, test, type Page } from "@playwright/test";
import { ACCOUNT, installFakeWallet, isolate, RECIPIENT, type WalletRequest } from "./fake-wallet";

const EURC = "0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c1";

/** The price answer and the "build this swap" answer share one address, so this holds both. */
const KYBER_QUOTE = {
  code: 0,
  data: {
    data: "0xe21fd0e9",
    amountOut: "2600000",
    routerAddress: "0x6131B5fae19EA4f9D964eAc0408E4408b66337b5",
    routeSummary: { tokenIn: "0x3600000000000000000000000000000000000000", amountIn: "3000000", amountInUsd: "3", tokenOut: EURC, amountOut: "2600000", amountOutUsd: "3", gas: "200000", gasUsd: "0.01", route: [[{ exchange: "uniswap-v3" }]] },
  },
};

const CIRCLE_FEES = [
  { finalityThreshold: 1000, minimumFee: 1, forwardFee: { low: 20_000, med: 20_000, high: 20_000 } },
  { finalityThreshold: 2000, minimumFee: 0, forwardFee: { low: 20_000, med: 20_000, high: 20_000 } },
];

const asksToMoveMoney = (calls: WalletRequest[]) => calls.filter(({ method }) => /send|sign/i.test(method));

async function open(page: Page, answers?: Record<string, unknown>) {
  const crashes: string[] = [];
  page.on("pageerror", (error) => crashes.push(error.message));
  await isolate(page, answers);
  const walletCalls = await installFakeWallet(page);
  await page.goto("/app");
  await expect(page.getByLabel("Amount to pay")).toBeVisible();
  return { crashes, walletCalls };
}

async function connect(page: Page) {
  await page.getByRole("tabpanel").getByRole("button", { name: /^Connect wallet/ }).click();
  await page.getByRole("button", { name: /Test Wallet/ }).click();
  await expect(page.getByText("100 USDC available").first()).toBeVisible();
}

test("every money tool opens and nothing asks the wallet to sign @phone", async ({ page }) => {
  const { crashes, walletCalls } = await open(page);
  await connect(page);
  const tabs = page.getByRole("tablist", { name: "Money tools" }).getByRole("tab");
  await expect(tabs).toHaveCount(8);
  for (const tab of await tabs.all()) {
    await tab.click();
    await expect(tab).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tabpanel")).toBeVisible();
  }
  expect(asksToMoveMoney(await walletCalls())).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  expect(crashes).toEqual([]);
});

test("send: reviews first, sends the exact amount to the exact address, and survives Reject @phone", async ({ page }) => {
  const { crashes, walletCalls } = await open(page);
  await connect(page);
  await page.getByRole("tab", { name: "Send" }).click();
  const panel = page.getByRole("tabpanel", { name: "Send" });

  await panel.getByLabel("Amount (USDC)").fill("1.25");
  await panel.getByLabel("Recipient address").fill("0x1234");
  await page.getByRole("button", { name: /Review payment/ }).click();
  await expect(panel.getByRole("alert")).toContainText("full 0x address");

  await panel.getByLabel("Recipient address").fill(RECIPIENT);
  await page.getByRole("button", { name: /Review payment/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(`Send 1.25 USDC to ${RECIPIENT}`);
  expect(asksToMoveMoney(await walletCalls())).toEqual([]);

  await dialog.getByRole("button", { name: "Confirm" }).click();
  await expect(panel.getByRole("alert")).toContainText(/cancelled|rejected/i);
  const [sent, ...more] = asksToMoveMoney(await walletCalls());
  expect(more).toEqual([]);
  expect(sent.method).toBe("eth_sendTransaction");
  const tx = sent.params?.[0] as { from: string; value: string; data: string };
  expect(tx.from.toLowerCase()).toBe(ACCOUNT);
  expect(BigInt(tx.value)).toBe(1_250_000_000_000_000_000n);
  expect(tx.data).toContain(RECIPIENT.slice(2));
  await expect(page.getByRole("button", { name: /Review payment/ })).toBeEnabled();
  expect(crashes).toEqual([]);
});

test("swap: shows the quote first, then holds the wallet to the minimum shown", async ({ page }) => {
  const { crashes, walletCalls } = await open(page, { "/api/kyberswap/route": KYBER_QUOTE });
  await connect(page);
  await expect(page.getByLabel("Amount to pay")).toHaveValue("");
  await page.getByLabel("Amount to pay").fill("3");
  await page.getByRole("button", { name: /Get quote/ }).click();
  const panel = page.getByRole("tabpanel");
  await expect(panel).toContainText("2.6");
  await expect(panel).toContainText("2.574"); // 1% slippage
  expect(asksToMoveMoney(await walletCalls())).toEqual([]);

  await panel.getByRole("button", { name: /^Swap →/ }).click();
  await expect.poll(async () => asksToMoveMoney(await walletCalls()).length).toBe(1);
  const [sent] = asksToMoveMoney(await walletCalls());
  expect(sent.method).toBe("eth_sendTransaction");
  const { data } = sent.params?.[0] as { data: string };
  expect(data).toContain((2_574_000).toString(16).padStart(64, "0"));
  expect(data.toLowerCase()).toContain(EURC.slice(2).toLowerCase());
  await expect(panel).toContainText(/cancelled|rejected/i);
  expect(crashes).toEqual([]);
});

test("swap: says so when no price is available, and reports it", async ({ page }) => {
  await open(page);
  await connect(page);
  const report = page.waitForRequest("**/api/errors");
  await page.getByLabel("Amount to pay").fill("3");
  await page.getByRole("button", { name: /Get quote/ }).click();
  await expect(page.getByRole("tabpanel")).toContainText("No live Auto-Router quote available");
  expect((await report).postDataJSON()).toMatchObject({ source: "quote", path: "/app" });
});

test("bridge: reviews the route, then stops cleanly when the wallet rejects", async ({ page }) => {
  const { crashes, walletCalls } = await open(page, { "/api/circle/iris": CIRCLE_FEES });
  await connect(page);
  await page.getByRole("tab", { name: "Bridge" }).click();
  await page.getByLabel("Bridge amount").fill("2");
  await page.getByRole("button", { name: "Review bridge" }).click();
  const dialog = page.getByRole("dialog", { name: "Review bridge" });
  for (const text of ["2USDC", "Arc Mainnet", "Base", "Automatic mint"]) await expect(dialog).toContainText(text);
  expect(asksToMoveMoney(await walletCalls())).toEqual([]);

  await dialog.getByRole("button", { name: "Continue in wallet" }).click();
  await expect(page.getByRole("tabpanel").getByRole("alert")).toBeVisible();
  const [burn, ...more] = asksToMoveMoney(await walletCalls());
  expect(more).toEqual([]);
  expect(burn.method).toBe("eth_sendTransaction");
  const { data } = burn.params?.[0] as { data: string };
  expect(data).toContain((2_000_000 + 20_000 + 200).toString(16).padStart(64, "0")); // 2 USDC plus Circle's fee
  expect(data).toContain((6).toString(16).padStart(64, "0")); // Base's Circle domain
  expect(data).toContain(ACCOUNT.slice(2));
  await expect(page.getByRole("button", { name: "Review bridge" })).toBeEnabled();
  expect(crashes).toEqual([]);
});

test("unified balance: spending is limited by the Circle Gateway balance, not the wallet", async ({ page }) => {
  const { crashes, walletCalls } = await open(page);
  await page.route("https://gateway-api.circle.com/v1/balances", (route) =>
    route.fulfill({
      headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" },
      json: { token: "USDC", balances: [{ domain: 26, depositor: ACCOUNT, balance: "12.5" }] },
    }),
  );
  await connect(page);
  await page.getByRole("tab", { name: /Unified Balance/ }).click();
  const tool = page.getByRole("tabpanel");
  await tool.getByRole("button", { name: "Spend" }).click();
  await expect(tool.getByText(/^12\.50* USDC$/)).toBeVisible();
  await tool.getByLabel("Amount in USDC").fill("50");
  await tool.getByLabel("Recipient address").fill(RECIPIENT);
  await expect(tool.getByText(/Your Circle Gateway balance is 12\.50 USDC/)).toBeVisible();
  await expect(tool.getByRole("button", { name: /Review spend/ })).toBeDisabled();
  await tool.getByLabel("Amount in USDC").fill("5");
  await expect(tool.getByRole("button", { name: /Review spend/ })).toBeEnabled();
  expect(asksToMoveMoney(await walletCalls())).toEqual([]);
  expect(crashes).toEqual([]);
});

test("buy USDC: opens Circle in a new window or on the page", async ({ page }) => {
  const { crashes } = await open(page, {
    "/api/circle/onramp/session": { sessionId: "s1", sessionToken: "t1", expiresAt: new Date(Date.now() + 1_800_000).toISOString() },
  });
  await page.context().route("https://onramp.arc.io/**", (route) => route.fulfill({ contentType: "text/html", body: "<h1>Circle test page</h1>" }));
  await page.route("https://onramp.arc.io/**", (route) => route.fulfill({ contentType: "text/html", body: "<h1>Circle test page</h1>" }));
  await connect(page);
  await page.getByRole("tab", { name: /Buy USDC/ }).click();
  const tool = page.getByRole("tabpanel");
  await expect(tool.getByText(/Not available in some countries/)).toBeVisible();

  const opening = page.waitForEvent("popup");
  await tool.getByRole("button", { name: "Buy USDC" }).click();
  const popup = await opening;
  await expect(popup.getByRole("heading", { name: "Circle test page" })).toBeVisible();
  await expect(tool.getByText("Circle Onramp opened in a secure window.")).toBeVisible();
  await popup.close();

  await tool.getByRole("button", { name: "Inline" }).click();
  await tool.getByRole("button", { name: "Buy USDC" }).click();
  await expect(tool.frameLocator("iframe").getByRole("heading", { name: "Circle test page" })).toBeVisible();
  expect((await tool.locator("iframe").boundingBox())!.height).toBeGreaterThan(600);
  expect(crashes).toEqual([]);
});
