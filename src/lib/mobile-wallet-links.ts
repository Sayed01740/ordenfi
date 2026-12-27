/**
 * Mobile browsers have no wallet extension. Wallet apps do inject a provider in
 * their own browser, so offer links that open this page there.
 */
export function isMobileBrowser(userAgent: string, maxTouchPoints = 0): boolean {
  return /Android|iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/i.test(userAgent) && maxTouchPoints > 1);
}

export function mobileWalletLinks(pageUrl: string): Array<{ name: string; url: string }> {
  const page = new URL(pageUrl);
  page.hash = "";
  const href = page.toString();
  const encoded = encodeURIComponent(href);
  return [
    { name: "MetaMask", url: `https://link.metamask.io/dapp/${href.replace(/^https?:\/\//, "")}` },
    { name: "Coinbase Wallet", url: `https://go.cb-w.com/dapp?cb_url=${encoded}` },
    { name: "Trust Wallet", url: `https://link.trustwallet.com/open_url?coin_id=60&url=${encoded}` },
    { name: "Phantom", url: `https://phantom.com/ul/browse/${encoded}?ref=${encodeURIComponent(page.origin)}` },
    { name: "OKX Wallet", url: `https://web3.okx.com/download?deeplink=${encodeURIComponent(`okx://wallet/dapp/url?dappUrl=${encoded}`)}` },
  ];
}
