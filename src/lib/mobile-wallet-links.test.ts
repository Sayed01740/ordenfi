import { describe, expect, it } from "vitest";
import { isMobileBrowser, mobileWalletLinks } from "./mobile-wallet-links";

describe("mobile wallet links", () => {
  it("keeps a payment request's query when opening the page in a wallet app", () => {
    const links = Object.fromEntries(mobileWalletLinks("https://ordenfi.xyz/app?amount=1&to=0xabc#tools").map((l) => [l.name, l.url]));
    expect(links.MetaMask).toBe("https://link.metamask.io/dapp/ordenfi.xyz/app?amount=1&to=0xabc");
    expect(new URL(links["Coinbase Wallet"]).searchParams.get("cb_url")).toBe("https://ordenfi.xyz/app?amount=1&to=0xabc");
    expect(new URL(links["Trust Wallet"]).searchParams.get("url")).toBe("https://ordenfi.xyz/app?amount=1&to=0xabc");
  });

  it("only treats phones and tablets as mobile", () => {
    expect(isMobileBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)")).toBe(true);
    expect(isMobileBrowser("Mozilla/5.0 (Macintosh; Intel Mac OS X)", 5)).toBe(true);
    expect(isMobileBrowser("Mozilla/5.0 (Windows NT 10.0; Win64; x64)", 10)).toBe(false);
  });
});
