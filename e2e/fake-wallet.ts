import type { Page } from "@playwright/test";
import { toFunctionSelector } from "viem";

export const ACCOUNT = "0x1111111111111111111111111111111111111111";
export const RECIPIENT = "0x2222222222222222222222222222222222222222";
const ARC_MAINNET = "0x13b2";

export type WalletRequest = { method: string; params?: unknown[] };

const ROUTER_ALLOWS_TARGET = toFunctionSelector("allowedTargets(address)");

const word = (value: bigint) => `0x${value.toString(16).padStart(64, "0")}`;

export type FakeChain = (method: string, params?: unknown[]) => unknown;

/** Fixed answers, so a test never depends on a live network. The account holds 100 of everything. */
export function chainAnswer(method: string, params?: unknown[]): unknown {
  switch (method) {
    case "eth_chainId": return ARC_MAINNET;
    case "net_version": return "5042";
    case "eth_blockNumber": return "0x100000";
    case "eth_getBalance": return `0x${(100n * 10n ** 18n).toString(16)}`;
    case "eth_call": {
      const { data } = (params?.[0] ?? {}) as { data?: string };
      return word(data?.startsWith(ROUTER_ALLOWS_TARGET) ? 1n : 100n * 10n ** 6n);
    }
    case "eth_gasPrice": return "0x4a817c800";
    case "eth_maxPriorityFeePerGas": return "0x3b9aca00";
    case "eth_estimateGas": return "0x5208";
    case "eth_getTransactionCount": return "0x1";
    case "eth_getCode": return "0x";
    case "eth_getLogs": return [];
    case "eth_getBlockByNumber": return { number: "0x100000", timestamp: "0x6950a000", baseFeePerGas: "0x4a817c800", hash: word(1n), parentHash: word(2n), transactions: [], gasLimit: "0x1c9c380", gasUsed: "0x0" };
    default: return null;
  }
}

/**
 * Adds a wallet that records every request and presses Reject on anything that signs or sends.
 * A `chain` that answers eth_sendTransaction with a hash makes it press Confirm instead.
 */
export async function installFakeWallet(page: Page, chain: FakeChain = chainAnswer): Promise<() => Promise<WalletRequest[]>> {
  await page.exposeFunction("fakeChainAnswer", (method: string, params?: unknown[]) => chain(method, params));
  await page.addInitScript(({ account }) => {
    const w = window as unknown as { walletRequests: unknown[]; fakeChainAnswer: (method: string, params?: unknown[]) => Promise<unknown> };
    w.walletRequests = [];
    let connected = false;
    const provider = {
      on() {},
      removeListener() {},
      async request({ method, params }: { method: string; params?: unknown[] }) {
        w.walletRequests.push({ method, params });
        if (method === "eth_requestAccounts") connected = true;
        if (method === "eth_requestAccounts" || method === "eth_accounts") return connected ? [account] : [];
        if (/^wallet_(switch|add)EthereumChain$/.test(method)) return null;
        const answer = await w.fakeChainAnswer(method, params);
        if (/send|sign/i.test(method) && !answer) throw Object.assign(new Error("User rejected the request."), { code: 4001 });
        return answer;
      },
    };
    const announce = () => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", {
      detail: Object.freeze({ info: { uuid: "e2e", name: "Test Wallet", icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>", rdns: "test.wallet" }, provider }),
    }));
    window.addEventListener("eip6963:requestProvider", announce);
    announce();
  }, { account: ACCOUNT });
  return () => page.evaluate(() => (window as unknown as { walletRequests: WalletRequest[] }).walletRequests);
}

/** Blocks everything outside the browser and answers the site's own API with fixed values. */
export async function isolate(page: Page, answers: Record<string, unknown> = {}, chain: FakeChain = chainAnswer): Promise<void> {
  await page.route((url) => url.hostname !== "localhost" && url.protocol.startsWith("http"), (route) => route.abort());
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/rpc") {
      type Call = { id: number; method: string; params?: unknown[] };
      const body = route.request().postDataJSON() as Call | Call[];
      const answer = (call: Call) => ({ jsonrpc: "2.0", id: call.id, result: chain(call.method, call.params) });
      return route.fulfill({ json: Array.isArray(body) ? body.map(answer) : answer(body) });
    }
    if (path in answers) return route.fulfill({ json: answers[path] });
    if (path === "/api/auth/me") return route.fulfill({ json: { authenticated: false } });
    if (path === "/api/errors") return route.fulfill({ status: 204 });
    return route.fulfill({ status: 503, json: { error: "not_available_in_test" } });
  });
}
