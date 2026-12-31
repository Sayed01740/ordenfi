"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { formatEther, type Address } from "viem";
import { createPublicClient, createWalletClient, custom, http } from "viem";
import {
  ARC_CHAIN_ID,
  getArcNetworkMeta,
  type ArcNetworkMeta,
} from "@/lib/arc-chain";
import {
  connectWallet,
  disconnectActiveWallet,
  discoverWallets,
  getChainId,
  getInjectedProvider,
  getStoredWalletName,
  switchToArcNetwork,
  type DiscoveredWallet,
  type InjectedProvider,
} from "@/sdk/wallet-adapter";
import {
  DISCONNECT_FLAG_KEY,
  getActiveProvider,
  getActiveWalletMeta,
  isWalletManuallyDisconnected,
  setActiveProvider,
  setWalletManuallyDisconnected,
} from "@/sdk/active-wallet";
import { forgetSite, siteWasRemoved, watchWallet } from "@/sdk/wallet-events";
import { usePilotStore } from "@/store/pilot-store";
import { useShallow } from "zustand/react/shallow";
import { hasStoredCircleSession } from "@/sdk/circle-session";
import { WalletModal } from "@/components/wallet/wallet-modal";
import { useTransactionWatcher } from "@/lib/tx-watcher";

type WalletContextValue = {
  connecting: boolean;
  signingIn: boolean;
  authenticated: boolean;
  walletName: string | null;
  chainId: number | null;
  isMainnet: boolean;
  isTestnet: boolean;
  isArc: boolean;
  networkMeta: ArcNetworkMeta;
  /** Opens multi-wallet picker */
  openConnectModal: () => void;
  /** Connect specific discovered wallet */
  connectWith: (wallet: DiscoveredWallet) => Promise<void>;
  /** Quick connect: first available or open modal if multiple */
  connect: () => Promise<void>;
  disconnect: () => void;
  switchToArc: (targetChainId?: 5042 | 5042002) => Promise<void>;
  switchToArcMainnet: () => Promise<void>;
  switchToArcTestnet: () => Promise<void>;
  refreshBalance: () => Promise<void>;
  signInSiwe: (explicitAddress?: string) => Promise<boolean>;
  error: string | null;
  clearError: () => void;
  connectCircleWallet: (circleProvider: InjectedProvider, address: string) => void;
};

const WalletContext = createContext<WalletContextValue | null>(null);

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const {
    setWallet,
    setLiveBalance,
    walletAddress,
    walletChainId,
    networkMode,
    hydrate,
    setAuthenticated,
    loadServerTransactions,
    refreshBalances,
  } = usePilotStore(useShallow((state) => ({
    setWallet: state.setWallet,
    setLiveBalance: state.setLiveBalance,
    walletAddress: state.walletAddress,
    walletChainId: state.walletChainId,
    networkMode: state.networkMode,
    hydrate: state.hydrate,
    setAuthenticated: state.setAuthenticated,
    loadServerTransactions: state.loadServerTransactions,
    refreshBalances: state.refreshBalances,
  })));
  const [connecting, setConnecting] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authenticated, setAuthLocal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [provider, setProvider] = useState<InjectedProvider | null>(null);
  const [walletName, setWalletName] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  // Dynamic network detection based on actual connected chainId
  const networkMeta = useMemo(
    () => getArcNetworkMeta(walletChainId),
    [walletChainId],
  );

  // Background real-time transaction watcher for pending/retryable operations
  useTransactionWatcher();

  const stopFollowing = useRef(() => {});
  /** The visitor picked a wallet on this page, so a slow restore must not replace it. */
  const picked = useRef(false);

  /** Clears the connection on this page only. The wallet and the sign-in session are handled by the callers. */
  const resetConnection = useCallback(() => {
    stopFollowing.current();
    stopFollowing.current = () => {};
    disconnectActiveWallet();
    // Clear in-memory state on disconnect so another wallet won't see it on screen,
    // while preserving per-wallet localStorage history for when this user reconnects.
    usePilotStore.getState().resetInMemoryTransactions();
    setProvider(null);
    setWallet(null, null);
    setLiveBalance(null);
    setAuthLocal(false);
    setAuthenticated(false);
    setWalletName(null);
    setError(null);
    usePilotStore.getState().setWalletType("evm");
  }, [setWallet, setLiveBalance, setAuthenticated]);

  /** Keeps the page in step with the wallet: account, network, lock and removal. */
  const followWallet = useCallback(
    (p: InjectedProvider, name: string | null) => {
      stopFollowing.current();
      const stop = watchWallet(p, {
        accounts: (accounts) => {
          const current = usePilotStore.getState().walletAddress;
          const next = accounts[0];
          if (next) {
            if (next.toLowerCase() === current?.toLowerCase()) return;
            setAuthLocal(false);
            setAuthenticated(false);
            setWallet(next, usePilotStore.getState().walletChainId || ARC_CHAIN_ID);
            setWalletName(name);
            return;
          }
          if (current) {
            setWallet(null, null);
            setLiveBalance(null);
            setAuthLocal(false);
            setAuthenticated(false);
            setWalletName(null);
          }
          // A locked wallet comes back by itself when unlocked. A removed site has to connect again.
          void siteWasRemoved(p).then((removed) => {
            if (!removed || stopFollowing.current !== stop) return;
            void fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
            resetConnection();
          });
        },
        chain: (id) => {
          const current = usePilotStore.getState().walletAddress;
          if (!current) return;
          // The new chain id also refreshes the balance, in the live data effect below.
          setWallet(current, id);
        },
      });
      stopFollowing.current = stop;
    },
    [setWallet, setLiveBalance, setAuthenticated, resetConnection],
  );

  useEffect(() => () => stopFollowing.current(), []);

  // Disconnecting in one tab disconnects the others.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== DISCONNECT_FLAG_KEY) return;
      if (event.newValue !== "1") {
        // Connected again in another tab, so this tab may restore on its next load.
        try { sessionStorage.removeItem(DISCONNECT_FLAG_KEY); } catch { /* ignore */ }
        return;
      }
      // An email wallet belongs to its own tab.
      if (usePilotStore.getState().walletType !== "circle") resetConnection();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [resetConnection]);

  useEffect(() => {
    hydrate();
    const storedName = getStoredWalletName();
    if (storedName) setWalletName(storedName);
    const savedType = usePilotStore.getState().walletType;
    let alive = true;

    // If the user explicitly clicked Disconnect, never auto-reconnect on reload.
    if (isWalletManuallyDisconnected()) {
      setWallet(null, null);
      setLiveBalance(null);
      setAuthLocal(false);
      setAuthenticated(false);
      setWalletName(null);
      return;
    }

    // Restore a persisted Circle Email Wallet session (Phase 4)
    // The Circle code is large, so only a visitor with a saved session loads it.
    const restoredWallet = (hasStoredCircleSession() ? import("@/sdk/circle-pw") : Promise.resolve(null))
      .then(async (mod): Promise<string | null> => {
        const restored = await mod?.restoreCircleSession();
        if (restored) {
          setActiveProvider(restored.provider as never, {
            uuid: "circle-pw",
            name: "Circle Email Wallet",
            address: restored.address.toLowerCase(),
            smartAccountAddress: restored.address.toLowerCase(),
          });
          setProvider(restored.provider as never);
          setWallet(restored.address, ARC_CHAIN_ID);
          setWalletName("Circle Email Wallet");
          usePilotStore.getState().setWalletType("circle");
          usePilotStore.getState().setAuthenticated(true);
          return restored.address;
        }
        // No Circle session — rebind sticky EVM provider after refresh
        const p = await getInjectedProvider();
        if (!alive) return null;
        setProvider(p);
        usePilotStore.getState().setWalletType("evm");
        try {
          const accs = (await p.request({ method: "eth_accounts" })) as string[];
          if (accs?.[0]) {
            let actualChainId: number = ARC_CHAIN_ID;
            try {
              actualChainId = await getChainId(p);
            } catch {
              /* fallback */
            }
            // Disconnect or a new choice made meanwhile wins.
            if (!alive || isWalletManuallyDisconnected()) return null;
            if (picked.current) return usePilotStore.getState().walletAddress;
            setWallet(accs[0], actualChainId);
            setActiveProvider(p, {
              uuid: "restored",
              name: storedName || "Wallet",
              address: accs[0].toLowerCase(),
            });
            followWallet(p, storedName);
            return accs[0];
          }
          // Removed or locked while the visitor was on a page that does not follow the wallet.
          if (alive && !picked.current) setWallet(null, null);
        } catch {
          /* ignore */
        }
        return null;
      })
      .catch(() => {
        usePilotStore.getState().setWalletType("evm");
        return null;
      });

    void Promise.all([fetch("/api/auth/me").then((r) => r.json()), restoredWallet])
      .then(([d, restored]) => {
        if (!alive || isWalletManuallyDisconnected()) return;
        const signedIn = d.authenticated ? (d.user?.address as string | undefined) : undefined;
        // The sign-in lasts for days, so it must not show a wallet that no longer allows this site.
        // An email wallet has no browser wallet to ask.
        const shown = usePilotStore.getState().walletAddress;
        const sameWallet = Boolean(signedIn && shown?.toLowerCase() === signedIn.toLowerCase());
        const emailOnly = savedType === "circle" && !restored && !shown;
        if (!sameWallet && !emailOnly) {
          if (!restored && !picked.current) setWalletName(null);
          return;
        }
        const ok = Boolean(d.authenticated);
        setAuthLocal(ok);
        setAuthenticated(ok);
        if (signedIn) {
          const st = usePilotStore.getState();
          const currentId =
            st.walletChainId === 5042 || st.walletChainId === 5042002
              ? st.walletChainId
              : st.networkMode === "mainnet"
                ? 5042
                : 5042002;
          setWallet(signedIn, currentId);
          void loadServerTransactions(signedIn);
        }
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [hydrate, followWallet, setAuthenticated, setLiveBalance, setWallet, loadServerTransactions]);

  const refreshBalance = useCallback(async () => {
    if (!walletAddress) {
      setLiveBalance(null);
      return;
    }
    const st = usePilotStore.getState();
    const effectiveChainId =
      st.walletChainId === 5042 || st.walletChainId === 5042002
        ? st.walletChainId
        : st.networkMode === "mainnet"
          ? 5042
          : 5042002;
    try {
      void import("@/lib/circle-proxy").then((m) => m.installCircleApiProxy());
      const currentMeta = getArcNetworkMeta(effectiveChainId);
      // Use chain-specific proxy key so testnet/mainnet balances are fetched
      // from the correct upstream regardless of IS_ARC_MAINNET default.
      const chainKey = currentMeta.chainId === 5042002 ? "arc_testnet" : "arc_mainnet";
      const client = createPublicClient({
        chain: currentMeta.chain,
        transport: http(
          typeof window !== "undefined"
            ? `${window.location.origin}/api/rpc?chain=${chainKey}`
            : currentMeta.rpc,
        ),
      });
      const bal = await client.getBalance({
        address: walletAddress as Address,
      });
      setLiveBalance(formatEther(bal));
      // Sync unified balance card + analytics
      refreshBalances();
    } catch {
      try {
        const res = await fetch(
          `/api/balances?address=${encodeURIComponent(walletAddress)}&chainId=${effectiveChainId}`,
        );
        if (res.ok) {
          const data = await res.json();
          const amt = data?.balances?.[0]?.amount;
          if (amt != null) setLiveBalance(String(amt));
        }
      } catch {
        /* ignore */
      }
      refreshBalances();
    }
  }, [walletAddress, walletChainId, networkMode, setLiveBalance, refreshBalances]);

  // Live data: fetch on connect, network switch, then poll on-chain balance + server history
  useEffect(() => {
    if (!walletAddress) return;
    void refreshBalance();
    void usePilotStore.getState().loadServerTransactions(walletAddress);
    const id = window.setInterval(() => {
      void refreshBalance();
      void usePilotStore.getState().loadServerTransactions(walletAddress);
    }, 15_000);
    return () => window.clearInterval(id);
  }, [walletAddress, walletChainId, networkMode, refreshBalance]);

  /**
   * EIP-4361 SIWE via personal_sign only.
   * Never eth_sign / never a transaction — wallets show a clean sign-in UI
   * when the message is well-formed and the domain matches the site.
   */
  const trySiwe = useCallback(
    async (address: string, p: InjectedProvider) => {
      try {
        // Align chain with the configured Arc network so wallets don't flag a mismatch
        try {
          await switchToArcNetwork(p, ARC_CHAIN_ID as 5042 | 5042002);
          setWallet(address, ARC_CHAIN_ID);
        } catch {
          /* user can still sign; chain switch is best-effort */
        }

        const nonceRes = await fetch(
          `/api/auth/nonce?address=${encodeURIComponent(address)}`,
          { credentials: "same-origin" },
        );
        if (!nonceRes.ok) return false;
        const data = (await nonceRes.json()) as {
          message?: string;
          meta?: { statement?: string };
        };
        const message = data.message;
        if (!message || typeof message !== "string") return false;

        // Guard: only allow EIP-4361-looking messages from our API
        if (!message.includes("wants you to sign in with your Ethereum account:")) {
          return false;
        }
        if (
          !message.includes(
            "will not trigger a blockchain transaction or cost any fees",
          )
        ) {
          return false;
        }

        const walletClient = createWalletClient({
          account: address as Address,
          chain: getArcNetworkMeta(usePilotStore.getState().walletChainId).chain,
          transport: custom(p as never),
        });

        // viem signMessage → personal_sign (NOT eth_sign — eth_sign is high-risk)
        const signature = await walletClient.signMessage({
          account: address as Address,
          message,
        });

        const verifyRes = await fetch("/api/auth/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ message, signature }),
        });
        if (!verifyRes.ok) {
          const d = await verifyRes.json().catch(() => ({}));
          console.warn("[OrdenFi] SIWE verification failed:", verifyRes.status, d);
          return false;
        }
        setAuthLocal(true);
        setAuthenticated(true);
        await loadServerTransactions(address);
        return true;
      } catch (err) {
        console.warn("[OrdenFi] SIWE signing cancelled or failed:", err);
        return false;
      }
    },
    [setAuthenticated, loadServerTransactions, setWallet],
  );

  const connectWith = useCallback(
    async (wallet: DiscoveredWallet) => {
      setConnecting(true);
      setError(null);
      try {
        picked.current = true;
        // connectWallet sets sticky active wallet (Rabby stays Rabby for send/bridge)
        const { address, chainId, provider: p } = await connectWallet(wallet);
        setProvider(p);
        setWalletName(wallet.name);
        setWallet(address, chainId || ARC_CHAIN_ID);
        usePilotStore.getState().setWalletType("evm");
        followWallet(p, wallet.name);
        setModalOpen(false);

        // Connect only — never auto-prompt SIWE
        void refreshBalance();
      } catch (e) {
        const msg =
          e instanceof Error ? e.message : "Failed to connect wallet";
        setError(msg);
      } finally {
        setConnecting(false);
      }
    },
    [setWallet, followWallet, refreshBalance],
  );

  const openConnectModal = useCallback(() => {
    setError(null);
    setModalOpen(true);
  }, []);

  const connect = useCallback(async () => {
    setError(null);
    // Always show picker so user can choose among multiple wallets
    const wallets = await discoverWallets();
    if (wallets.length === 0) {
      setModalOpen(true);
      setError(
        "No wallet found. Install MetaMask, Rabby, Coinbase Wallet, or Brave.",
      );
      return;
    }
    if (wallets.length === 1) {
      await connectWith(wallets[0]);
      return;
    }
    setModalOpen(true);
  }, [connectWith]);

  const signInSiwe = useCallback(
    async (explicitAddress?: string): Promise<boolean> => {
      const meta = getActiveWalletMeta();
      const targetAddress = explicitAddress || meta?.address || walletAddress;
      if (!targetAddress) {
        setError("Connect wallet first");
        return false;
      }
      setSigningIn(true);
      setError(null);
      try {
        const p = provider || (await getInjectedProvider());
        const ok = await trySiwe(targetAddress, p);
        if (!ok) {
          throw new Error(
            "Sign-in cancelled or failed. You only sign a login message — no funds move.",
          );
        }
        return true;
      } catch (e) {
        setError(e instanceof Error ? e.message : "Sign-in failed");
        return false;
      } finally {
        setSigningIn(false);
      }
    },
    [walletAddress, provider, trySiwe],
  );

  const disconnect = useCallback(() => {
    const wallet = getActiveProvider();
    const email = usePilotStore.getState().walletType === "circle" || getActiveWalletMeta()?.uuid === "circle-pw";
    void fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    void import("@/sdk/circle-pw").then((mod) => mod.clearCircleSession());
    resetConnection();
    if (wallet && !email) void forgetSite(wallet);
  }, [resetConnection]);

  const connectCircleWallet = useCallback(
    (circleProvider: InjectedProvider, address: string) => {
      picked.current = true;
      stopFollowing.current();
      setWalletManuallyDisconnected(false);
      setProvider(circleProvider);
      setWallet(address, ARC_CHAIN_ID);
      setWalletName("Circle Email Wallet");
      setAuthLocal(true);
      usePilotStore.getState().setWalletType("circle");
      usePilotStore.getState().setAuthenticated(true);
    },
    [setWallet],
  );

  const switchToArc = useCallback(
    async (targetChainId?: 5042 | 5042002) => {
      setError(null);
      try {
        const p = provider || (getActiveProvider() as InjectedProvider) || (await getInjectedProvider());
        const target = targetChainId || (ARC_CHAIN_ID as 5042 | 5042002);
        const switchedId = await switchToArcNetwork(p, target);
        
        let nextAddress = walletAddress;
        if (usePilotStore.getState().walletType === "circle") {
          try {
            const accs = (await p.request({ method: "eth_accounts" })) as string[];
            if (accs?.[0]) nextAddress = accs[0];
          } catch {}
          setProvider(p);
          setActiveProvider(p, {
            uuid: "circle-pw",
            name: "Circle Email Wallet",
            address: (nextAddress || "").toLowerCase(),
            smartAccountAddress: (nextAddress || "").toLowerCase(),
          });
        }

        if (nextAddress) setWallet(nextAddress, switchedId);
        await refreshBalance();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to switch network");
      }
    },
    [provider, walletAddress, setWallet, refreshBalance],
  );

  const switchToArcMainnet = useCallback(async () => {
    return switchToArc(5042);
  }, [switchToArc]);

  const switchToArcTestnet = useCallback(async () => {
    return switchToArc(5042002);
  }, [switchToArc]);

  const value = useMemo(
    () => ({
      connecting,
      signingIn,
      authenticated,
      walletName,
      chainId: walletChainId,
      isMainnet: networkMeta.isMainnet,
      isTestnet: networkMeta.isTestnet,
      isArc: networkMeta.isArc,
      networkMeta,
      openConnectModal,
      connectWith,
      connect,
      disconnect,
      switchToArc,
      switchToArcMainnet,
      switchToArcTestnet,
      refreshBalance,
      signInSiwe,
      error,
      clearError: () => setError(null),
      connectCircleWallet,
    }),
    [
      connecting,
      signingIn,
      authenticated,
      walletName,
      walletChainId,
      networkMeta,
      openConnectModal,
      connectWith,
      connect,
      disconnect,
      switchToArc,
      switchToArcMainnet,
      switchToArcTestnet,
      refreshBalance,
      signInSiwe,
      error,
      connectCircleWallet,
    ],
  );

  return (
    <WalletContext.Provider value={value}>
      {children}
      <WalletModal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setError(null);
        }}
        onSelect={(w) => void connectWith(w)}
        connecting={connecting}
        error={error}
      />
    </WalletContext.Provider>
  );
}

export function useWallet() {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error("useWallet must be used within WalletProvider");
  return ctx;
}
