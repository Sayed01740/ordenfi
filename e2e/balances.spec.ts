import { expect, test, type Page } from "@playwright/test";
import { ACCOUNT, chainAnswer, installFakeWallet, isolate, RECIPIENT, type FakeChain } from "./fake-wallet";

const EURC = "0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c1";
const HASH = `0x${"ab".repeat(32)}`;
const NODE_BEHIND_MS = 700; // Arc nodes can answer from the previous block
const word = (value: number) => `0x${value.toString(16).padStart(64, "0")}`;

const QUOTE = {
  code: 0,
  data: {
    data: "0xe21fd0e9",
    amountOut: "2600000",
    routerAddress: "0x6131B5fae19EA4f9D964eAc0408E4408b66337b5",
    routeSummary: { tokenIn: "0x3600000000000000000000000000000000000000", amountIn: "3000000", amountInUsd: "3", tokenOut: EURC, amountOut: "2600000", amountOutUsd: "3", gas: "200000", gasUsd: "0.01", route: [[{ exchange: "uniswap-v3" }]] },
  },
};
const FEES = [1000, 2000].map((finalityThreshold) => ({ finalityThreshold, minimumFee: 1, forwardFee: { low: 20_000, med: 20_000, high: 20_000 } }));

/** Opens the app with 100 of each token; the balances change shortly after the wallet sends. */
async function open(page: Page, after: { usdc: number; eurc: number }) {
  let sentAt = 0;
  const held = () => (sentAt && Date.now() - sentAt > NODE_BEHIND_MS ? after : { usdc: 100, eurc: 100 });
  const chain: FakeChain = (method, params) => {
    const call = params?.[0] as { to?: string; data?: string } | undefined;
    if (method === "eth_sendTransaction") {
      sentAt ||= Date.now();
      return HASH;
    }
    if (method === "eth_getBalance") return `0x${(BigInt(held().usdc * 1e6) * 10n ** 12n).toString(16)}`;
    if (method === "eth_call" && call?.data?.startsWith("0x70a08231")) {
      return word((call.to?.toLowerCase() === EURC.toLowerCase() ? held().eurc : held().usdc) * 1e6);
    }
    if (method === "eth_getTransactionReceipt" && sentAt) {
      return { transactionHash: HASH, status: "0x1", blockNumber: "0x100000", blockHash: word(1), transactionIndex: "0x0", from: ACCOUNT, to: ACCOUNT, logs: [], logsBloom: `0x${"0".repeat(512)}`, gasUsed: "0x5208", cumulativeGasUsed: "0x5208", effectiveGasPrice: "0x4a817c800", type: "0x2", contractAddress: null };
    }
    return chainAnswer(method, params);
  };
  await isolate(page, { "/api/kyberswap/route": QUOTE, "/api/circle/iris": FEES }, chain);
  await page.route(/^https:\/\/[^/]*arc\.io\//, (route) => {
    const { id, method, params } = route.request().postDataJSON();
    return route.fulfill({ json: { jsonrpc: "2.0", id, result: chain(method, params) }, headers: { "access-control-allow-origin": "*" } });
  });
  await page.route("**/api/balances**", (route) => route.fulfill({ json: { balances: [{ amount: String(held().usdc) }] } }));
  await installFakeWallet(page, chain);
  await page.goto("/app");
  await page.getByRole("tabpanel").getByRole("button", { name: /^Connect wallet/ }).click();
  await page.getByRole("button", { name: /Test Wallet/ }).click();
  await expect(page.getByText("100 USDC available").first()).toBeVisible();
  return async () => {
    await expect.poll(() => sentAt, { intervals: [50] }).toBeGreaterThan(0);
    return { timeout: 6_000 }; // well before the 15 second background check
  };
}

test("swap: both balances change by themselves", async ({ page }) => {
  const sent = await open(page, { usdc: 97, eurc: 102.6 });
  await page.getByLabel("Amount to pay").fill("3");
  await page.getByRole("button", { name: /Get quote/ }).click();
  const panel = page.getByRole("tabpanel");
  await panel.getByRole("button", { name: /^Swap →/ }).click();
  const soon = await sent();
  await expect(panel).toContainText("97 USDC available", soon);
  await expect(panel).toContainText(/Balance: 102\.6\s*EURC/, soon);
});

test("send: the balance changes by itself", async ({ page }) => {
  const sent = await open(page, { usdc: 98.75, eurc: 100 });
  await page.getByRole("tab", { name: "Send" }).click();
  const panel = page.getByRole("tabpanel", { name: "Send" });
  await panel.getByLabel("Amount (USDC)").fill("1.25");
  await panel.getByLabel("Recipient address").fill(RECIPIENT);
  await page.getByRole("button", { name: /Review payment/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Confirm" }).click();
  await expect(panel).toContainText("98.75 USDC available", await sent());
});

test("bridge: the balance changes as soon as the funds leave Arc", async ({ page }) => {
  const sent = await open(page, { usdc: 98, eurc: 100 });
  await page.getByRole("tab", { name: "Bridge" }).click();
  await page.getByLabel("Bridge amount").fill("2");
  await page.getByRole("button", { name: "Review bridge" }).click();
  await page.getByRole("dialog", { name: "Review bridge" }).getByRole("button", { name: "Continue in wallet" }).click();
  await expect(page.getByRole("tabpanel")).toContainText("98 USDC available", await sent());
});

test("Kona shows the status of her own transactions, not of ones made by hand", async ({ page }) => {
  await open(page, { usdc: 98.75, eurc: 100 });
  await page.getByRole("tab", { name: "Send" }).click();
  const panel = page.getByRole("tabpanel", { name: "Send" });
  await panel.getByLabel("Amount (USDC)").fill("1.25");
  await panel.getByLabel("Recipient address").fill(RECIPIENT);
  await page.getByRole("button", { name: /Review payment/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Confirm" }).click();
  await expect(panel).toContainText("98.75 USDC available");

  const kona = page.locator("#workspace-assistant");
  await page.getByRole("button", { name: "Ask Kona" }).click();
  await expect(kona.getByPlaceholder("Message Kona…")).toBeVisible();
  await expect(kona.getByText("Transaction status", { exact: true })).toHaveCount(0);

  await kona.getByPlaceholder("Message Kona…").fill(`Send 1 USDC to ${RECIPIENT}`);
  await kona.getByRole("button", { name: "Send message" }).click();
  await kona.locator("summary", { hasText: "Transaction status" }).click();
  await expect(kona.getByRole("region", { name: "Transaction receipt" })).toContainText("1 USDC · Arc Mainnet");
});
