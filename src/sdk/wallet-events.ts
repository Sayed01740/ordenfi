import { rawWalletProvider } from "@/sdk/active-wallet";
import type { InjectedProvider } from "@/sdk/wallet-adapter";

type WalletNews = {
  /** The accounts this site may see. Empty when the wallet is locked or the site was removed. */
  accounts: (accounts: string[]) => void;
  chain: (chainId: number | null) => void;
};

async function readAccounts(provider: InjectedProvider): Promise<string[] | null> {
  try {
    const accounts = await provider.request({ method: "eth_accounts" });
    return Array.isArray(accounts) ? (accounts as string[]) : null;
  } catch {
    return null;
  }
}

/**
 * Follows a connected wallet until the returned function is called.
 * It also asks again when the visitor comes back to the tab, because some wallets do not announce a removal.
 */
export function watchWallet(provider: InjectedProvider, news: WalletNews): () => void {
  const wallet = rawWalletProvider(provider);
  let stopped = false;
  const onAccounts = (...args: unknown[]) => {
    if (!stopped) news.accounts(Array.isArray(args[0]) ? (args[0] as string[]) : []);
  };
  const onChain = (...args: unknown[]) => {
    const id = Number(args[0]);
    if (!stopped) news.chain(Number.isSafeInteger(id) && id > 0 ? id : null);
  };
  const recheck = async () => {
    if (document.visibilityState === "hidden") return;
    const accounts = await readAccounts(wallet);
    if (accounts && !stopped) news.accounts(accounts);
  };
  wallet.on?.("accountsChanged", onAccounts);
  wallet.on?.("chainChanged", onChain);
  window.addEventListener("focus", recheck);
  document.addEventListener("visibilitychange", recheck);
  return () => {
    stopped = true;
    wallet.removeListener?.("accountsChanged", onAccounts);
    wallet.removeListener?.("chainChanged", onChain);
    window.removeEventListener("focus", recheck);
    document.removeEventListener("visibilitychange", recheck);
  };
}

/** True only when the wallet says this site has no access. A locked wallet, or one that cannot answer, gives false. */
export async function siteWasRemoved(provider: InjectedProvider): Promise<boolean> {
  try {
    const permissions = await rawWalletProvider(provider).request({ method: "wallet_getPermissions" });
    return Array.isArray(permissions) && !permissions.some((item) => item?.parentCapability === "eth_accounts");
  } catch {
    return false;
  }
}

/** Asks the wallet to forget this site. Wallets without this method keep the site on their list. */
export async function forgetSite(provider: InjectedProvider): Promise<void> {
  try {
    await rawWalletProvider(provider).request({ method: "wallet_revokePermissions", params: [{ eth_accounts: {} }] });
  } catch {
    /* Not supported by this wallet. */
  }
}
