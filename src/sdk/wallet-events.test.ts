import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rawWalletProvider, setActiveProvider, getActiveProvider } from "@/sdk/active-wallet";
import type { InjectedProvider } from "@/sdk/wallet-adapter";
import { forgetSite, siteWasRemoved, watchWallet } from "@/sdk/wallet-events";

/** Like MetaMask, its event methods live on the class, so a spread copy loses them. */
class FakeWallet {
  handlers: Record<string, Array<(...args: unknown[]) => void>> = {};
  answers: Record<string, unknown> = {};
  request = vi.fn(async ({ method }: { method: string; params?: unknown }) => {
    if (!(method in this.answers)) throw new Error("Unsupported");
    return this.answers[method];
  });
  on(event: string, handler: (...args: unknown[]) => void) { (this.handlers[event] ??= []).push(handler); }
  removeListener(event: string, handler: (...args: unknown[]) => void) {
    this.handlers[event] = (this.handlers[event] ?? []).filter((item) => item !== handler);
  }
  emit(event: string, value: unknown) { [...(this.handlers[event] ?? [])].forEach((handler) => handler(value)); }
}

const page = new EventTarget();
let wallet: FakeWallet;
const provider = () => wallet as unknown as InjectedProvider;

beforeEach(() => {
  wallet = new FakeWallet();
  const storage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  vi.stubGlobal("window", Object.assign(page, { location: { origin: "https://ordenfi.test" } }));
  vi.stubGlobal("document", Object.assign(new EventTarget(), { visibilityState: "visible" }));
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("sessionStorage", storage);
});
afterEach(() => vi.unstubAllGlobals());

describe("watchWallet", () => {
  it("hears a removal through the guarded copy used for signing", () => {
    setActiveProvider(provider(), { uuid: "restored", name: "MetaMask", address: "0xaa" });
    const guarded = getActiveProvider()!;
    expect(guarded.on).toBeUndefined();
    expect(rawWalletProvider(guarded)).toBe(wallet);
    const accounts = vi.fn();
    const stop = watchWallet(guarded, { accounts, chain: vi.fn() });
    wallet.emit("accountsChanged", []);
    expect(accounts).toHaveBeenCalledWith([]);
    stop();
  });

  it("is silent after it stops", () => {
    const accounts = vi.fn(), chain = vi.fn();
    watchWallet(provider(), { accounts, chain })();
    wallet.emit("accountsChanged", ["0xaa"]);
    wallet.emit("chainChanged", "0x13b2");
    expect(accounts).not.toHaveBeenCalled();
    expect(chain).not.toHaveBeenCalled();
  });

  it("asks again when the visitor returns, for wallets that announce nothing", async () => {
    wallet.answers.eth_accounts = [];
    const accounts = vi.fn();
    const stop = watchWallet(provider(), { accounts, chain: vi.fn() });
    page.dispatchEvent(new Event("focus"));
    await vi.waitFor(() => expect(accounts).toHaveBeenCalledWith([]));
    stop();
  });

  it("does not disconnect when the wallet fails to answer", async () => {
    const accounts = vi.fn();
    const stop = watchWallet(provider(), { accounts, chain: vi.fn() });
    page.dispatchEvent(new Event("focus"));
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(accounts).not.toHaveBeenCalled();
    stop();
  });
});

describe("site permission", () => {
  it("tells a removed site from a locked or silent wallet", async () => {
    expect(await siteWasRemoved(provider())).toBe(false);
    wallet.answers.wallet_getPermissions = [{ parentCapability: "eth_accounts" }];
    expect(await siteWasRemoved(provider())).toBe(false);
    wallet.answers.wallet_getPermissions = [];
    expect(await siteWasRemoved(provider())).toBe(true);
  });

  it("asks only for account access to be removed, and accepts a wallet that cannot", async () => {
    await expect(forgetSite(provider())).resolves.toBeUndefined();
    expect(wallet.request).toHaveBeenCalledWith({ method: "wallet_revokePermissions", params: [{ eth_accounts: {} }] });
  });
});
