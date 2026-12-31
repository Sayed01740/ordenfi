"use client";

import { create } from "zustand";
import type {
  ChatMessage,
  ExecutionMode,
  TransactionRecord,
  UnifiedBalanceSnapshot,
} from "@/types";
import { emptyBalanceSnapshot } from "@/lib/balances-empty";
import { welcomeMessage } from "@/ai/welcome-message";
import {
  clearTransactions as clearStoredTransactions,
  loadTransactions,
  mergeTransactions,
  saveTransactions,
} from "@/lib/persistence";
import { explorerTxUrl, IS_ARC_MAINNET, getArcNetworkMeta } from "@/lib/arc-chain";
import { DEMO_TRANSACTIONS } from "@/lib/demo-data";
import { publishProtocolVolume } from "@/lib/protocol-volume-cache";
import type { ProtocolVolumeSummary } from "@/lib/protocol-volume";

function isBridgeDestinationTx(tx: TransactionRecord): boolean {
  if (tx.type !== "bridge") return false;
  const forwardHash =
    typeof (tx.bridgeResult as { forwardTxHash?: unknown } | undefined)?.forwardTxHash === "string"
      ? (tx.bridgeResult as { forwardTxHash?: string }).forwardTxHash
      : tx.bridgeState?.destinationTxHash;
  if (forwardHash && tx.txHash && forwardHash.toLowerCase() === tx.txHash.toLowerCase()) {
    return true;
  }
  return tx.status === "success";
}

function isBrokenOrStaleBridgeUrl(url: string | undefined, chain: string | undefined): boolean {
  if (!url) return true;
  if (/^https:\/\/explorer\.(base|ethereum|arbitrum|optimism|polygon|avalanche|linea|unichain|sonic|worldchain)\.com\//i.test(url)) {
    return true;
  }
  const isArcChain = !chain || chain === "Arc" || chain === "Arc_Mainnet" || chain === "Arc_Testnet";
  if (!isArcChain && /https:\/\/(explorer\.arc\.io|explorer\.testnet\.arc\.io|testnet\.arcscan\.app)\//i.test(url)) {
    return true;
  }
  return false;
}

function normalizeTransactionForActivity(tx: TransactionRecord): TransactionRecord {
  const chain =
    tx.type === "bridge"
      ? isBridgeDestinationTx(tx)
        ? tx.toChain || tx.fromChain
        : tx.fromChain || tx.toChain
      : tx.fromChain || tx.toChain;

  const expectedExplorerUrl = tx.txHash ? explorerTxUrl(tx.txHash, chain) : undefined;
  const explorerUrl =
    tx.type === "bridge" && expectedExplorerUrl && isBrokenOrStaleBridgeUrl(tx.explorerUrl, chain)
      ? expectedExplorerUrl
      : tx.explorerUrl || expectedExplorerUrl;

  return {
    ...tx,
    executionMode: (tx.executionMode || "live") as "live" | "demo",
    explorerUrl,
  };
}

export interface LiveOperation {
  title: string;
  amount?: string;
  token?: string;
  tokenOut?: string;
  /** Latest progress message. */
  detail?: string;
  /** Set when the operation already has a transaction record. */
  txId?: string;
}

interface PilotState {
  messages: ChatMessage[];
  transactions: TransactionRecord[];
  balances: UnifiedBalanceSnapshot;
  activeTxId: string | null;
  /** The last transaction Kona made in this chat. Ones made by hand never show in her panel. */
  konaTxId: string | null;
  isThinking: boolean;
  /** The money action running right now; null while Kona is only chatting. */
  liveOperation: LiveOperation | null;
  forceDemo: boolean;
  walletAddress: string | null;
  walletChainId: number | null;
  walletType: "evm" | "circle";
  networkMode: "mainnet" | "testnet";
  liveBalanceUsdc: string | null;
  hydrated: boolean;
  authenticated: boolean;
  autoPilotEnabled: boolean;
  autoPilotMaxPerTx: number;
  activeSwapDraft: { amount: string; tokenIn: string; tokenOut: string } | null;
  setActiveSwapDraft: (draft: { amount: string; tokenIn: string; tokenOut: string } | null) => void;
  addMessage: (msg: ChatMessage) => void;
  setMessages: (msgs: ChatMessage[]) => void;
  addTransaction: (tx: TransactionRecord) => void;
  addKonaTransaction: (tx: TransactionRecord) => void;
  clearKonaTransaction: () => void;
  updateTransaction: (id: string, patch: Partial<TransactionRecord>) => void;
  setActiveTx: (id: string | null) => void;
  /** Pass the operation when a money action starts, so no earlier transaction is shown as live. */
  setThinking: (v: boolean, operation?: LiveOperation) => void;
  updateLiveOperation: (detail: string) => void;
  setWallet: (address: string | null, chainId?: number | null) => void;
  setWalletType: (t: "evm" | "circle") => void;
  setNetworkMode: (mode: "mainnet" | "testnet") => void;
  setLiveBalance: (v: string | null) => void;
  setForceDemo: (v: boolean) => void;
  setAuthenticated: (v: boolean) => void;
  setAutoPilotEnabled: (v: boolean) => void;
  setAutoPilotMaxPerTx: (n: number) => void;
  loadServerTransactions: (wallet?: string) => Promise<void>;
  loadDemoTransactions: () => void;
  refreshBalances: () => void;
  /** Goes up whenever token balances should be read again. */
  balanceVersion: number;
  /** Call when funds may have moved: reads now and again shortly after, as a node can be a block behind. */
  refreshAfterTransaction: () => void;
  resetChat: () => void;
  markPreviewExecuted: (messageId: string) => void;
  hydrate: () => void;
  executionMode: () => ExecutionMode;
  clearTransactions: () => void;
  resetInMemoryTransactions: () => void;
}

const REREAD_AFTER_MS = [1_000, 3_000, 7_000];
let rereads: ReturnType<typeof setTimeout>[] = [];
let latestBalanceRead = 0;

/**
 * A bridge leaving Arc finishes with the destination mint hash, which the
 * server cannot find on Arc. Report the Arc burn so the bridge is verified,
 * stored as complete, and counted once.
 */
function serverTxReference(record: TransactionRecord): Pick<TransactionRecord, "txHash" | "explorerUrl"> {
  const burnTxHash = (record.bridgeResult as { burnTxHash?: unknown } | undefined)?.burnTxHash;
  if (
    record.type === "bridge" &&
    (record.fromChain === "Arc" || record.fromChain === "Arc_Mainnet") &&
    typeof burnTxHash === "string" &&
    /^0x[a-fA-F0-9]{64}$/.test(burnTxHash)
  ) {
    return { txHash: burnTxHash, explorerUrl: explorerTxUrl(burnTxHash, record.fromChain) };
  }
  return { txHash: record.txHash, explorerUrl: record.explorerUrl };
}

function persistTxAndSyncVolume(record: TransactionRecord, wallet?: string | null) {
  void fetch("/api/transactions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      clientId: record.id,
      type: record.type,
      status: record.status,
      amount: record.amount,
      token: record.token,
      tokenOut: record.tokenOut,
      fromChain: record.fromChain,
      toChain: record.toChain,
      recipient: record.recipient,
      recipientLabel: record.recipientLabel,
      feeUsd: record.feeUsd,
      ...serverTxReference(record),
      executionMode: record.executionMode || "live",
      message: record.message,
      stepsJson: JSON.stringify(record.steps || []),
      walletAddress: wallet || undefined,
    }),
  })
    .then(async (res) => {
      if (!res.ok) return;
      const data = (await res.json()) as { protocolVolume?: ProtocolVolumeSummary };
      publishProtocolVolume(data?.protocolVolume);
    })
    .catch(() => {});
}

export const usePilotStore = create<PilotState>((set, get) => ({
  messages: [welcomeMessage(IS_ARC_MAINNET ? "mainnet" : "testnet")],
  transactions: [],
  balances: emptyBalanceSnapshot(),
  activeTxId: null,
  konaTxId: null,
  isThinking: false,
  liveOperation: null,
  forceDemo: false,
  walletAddress: null,
  walletChainId: null,
  walletType: "evm",
  networkMode: IS_ARC_MAINNET ? "mainnet" : "testnet",
  liveBalanceUsdc: null,
  balanceVersion: 0,
  hydrated: false,
  authenticated: false,
  autoPilotEnabled: false,
  autoPilotMaxPerTx: 5,
  activeSwapDraft: null,
  setActiveSwapDraft: (draft) => set({ activeSwapDraft: draft }),

  addMessage: (msg) => set((s) => ({ messages: [...s.messages, msg] })),
  setMessages: (msgs) => set({ messages: msgs }),

  addTransaction: (tx) => {
    set((s) => {
      const record = normalizeTransactionForActivity(tx);
      const transactions = [
        record,
        ...s.transactions.filter((t) => t.id !== record.id),
      ];
      saveTransactions(transactions, s.walletAddress);
      const wallet = s.walletAddress;
      persistTxAndSyncVolume(record, wallet);
      return { transactions, activeTxId: record.id };
    });
    get().refreshAfterTransaction();
  },

  addKonaTransaction: (tx) => {
    get().addTransaction(tx);
    set({ konaTxId: tx.id });
  },
  clearKonaTransaction: () => set({ konaTxId: null }),

  updateTransaction: (id, patch) => {
    const before = get().transactions.find((t) => t.id === id);
    set((s) => {
      let updatedRecord: TransactionRecord | undefined;
      const transactions = s.transactions.map((t) => {
        if (t.id === id) {
          updatedRecord = normalizeTransactionForActivity({ ...t, ...patch });
          return updatedRecord;
        }
        return t;
      });
      saveTransactions(transactions, s.walletAddress);
      if (updatedRecord) {
        persistTxAndSyncVolume(updatedRecord, s.walletAddress);
      }
      return { transactions };
    });
    const after = get().transactions.find((t) => t.id === id);
    if (
      before && after &&
      (before.status !== after.status || before.txHash !== after.txHash || before.bridgeState?.state !== after.bridgeState?.state)
    ) {
      get().refreshAfterTransaction();
    }
  },

  setActiveTx: (id) => set({ activeTxId: id }),
  setThinking: (v, operation) =>
    set(
      v && operation
        ? { isThinking: true, liveOperation: operation, activeTxId: operation.txId ?? null }
        : { isThinking: v, liveOperation: null },
    ),
  updateLiveOperation: (detail) =>
    set((s) => (s.liveOperation ? { liveOperation: { ...s.liveOperation, detail } } : {})),
  setWallet: (address, chainId = null) =>
    set((s) => {
      const prev = (s.walletAddress || "").toLowerCase();
      const next = (address || "").toLowerCase();
      let transactions = s.transactions;
      if (prev !== next) transactions = address ? loadTransactions(address) : loadTransactions(null);
      const nextMode =
        chainId === 5042
          ? "mainnet"
          : chainId === 5042002
            ? "testnet"
            : s.networkMode;
      const isInitialWelcome =
        s.messages.length === 1 &&
        s.messages[0].role === "assistant" &&
        s.messages[0].intent === "unknown";
      return {
        walletAddress: address,
        walletChainId: chainId ?? null,
        networkMode: nextMode,
        messages: isInitialWelcome && nextMode !== s.networkMode ? [welcomeMessage(nextMode)] : s.messages,
        transactions,
      };
    }),
  setWalletType: (t) => {
    try { window.localStorage?.setItem("agfusion_wallet_type_v1", t); } catch { /* ignore */ }
    set({ walletType: t });
  },
  setNetworkMode: (mode) => {
    try { window.localStorage?.setItem("agfusion_network_mode_v1", mode); } catch { /* ignore */ }
    set((s) => {
      const isInitialWelcome =
        s.messages.length === 1 &&
        s.messages[0].role === "assistant" &&
        s.messages[0].intent === "unknown";
      return {
        networkMode: mode,
        liveBalanceUsdc: s.networkMode !== mode ? null : s.liveBalanceUsdc,
        messages: isInitialWelcome ? [welcomeMessage(mode)] : s.messages,
      };
    });
    get().refreshBalances();
  },
  setLiveBalance: (v) => set({ liveBalanceUsdc: v }),
  setForceDemo: () => set({ forceDemo: false }),
  setAuthenticated: (v) => set({ authenticated: v }),
  setAutoPilotEnabled: (v) => set({ autoPilotEnabled: v }),
  setAutoPilotMaxPerTx: (n) =>
    set((s) => ({
      autoPilotMaxPerTx: Number.isFinite(n) && n >= 0.01 ? Number(n) : s.autoPilotMaxPerTx,
    })),
  loadServerTransactions: async (wallet) => {
    try {
      const params = new URLSearchParams({ limit: "500" });
      if (wallet) params.set("address", wallet);
      const res = await fetch(`/api/transactions?${params.toString()}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      const list = (data.transactions || []) as TransactionRecord[];
      if (!list.length) return;
      set((s) => {
        const merged = mergeTransactions(s.transactions, list).map(normalizeTransactionForActivity);
        saveTransactions(merged, wallet);
        return { transactions: merged };
      });
    } catch { /* ignore */ }
  },
  loadDemoTransactions: () => {
    set((s) => {
      const list = DEMO_TRANSACTIONS.map(normalizeTransactionForActivity);
      const merged = mergeTransactions(s.transactions, list);
      saveTransactions(merged, s.walletAddress);
      return { transactions: merged };
    });
  },
  refreshAfterTransaction: () => {
    const read = () => {
      set((s) => ({ balanceVersion: s.balanceVersion + 1 }));
      get().refreshBalances();
    };
    rereads.forEach(clearTimeout);
    rereads = REREAD_AFTER_MS.map((ms) => setTimeout(read, ms));
    read();
  },
  refreshBalances: () => {
    const addr = get().walletAddress;
    const live = get().liveBalanceUsdc;
    const chainId = get().walletChainId;
    const effectiveChainId =
      chainId === 5042 || chainId === 5042002
        ? chainId
        : get().networkMode === "mainnet"
          ? 5042
          : 5042002;
    const meta = getArcNetworkMeta(effectiveChainId);
    if (addr || live) {
      const n = Number(String(live || "0").replace(/,/g, ""));
      const amount = Number.isFinite(n) ? n : 0;
      const activeChain = meta.isMainnet ? "Arc_Mainnet" : "Arc_Testnet";
      set({ balances: { totalUsd: amount, balances: [{ chain: activeChain, chainLabel: meta.name, token: "USDC", amount, usdValue: amount, color: "#22d3ee" }], updatedAt: new Date().toISOString() } });
      if (addr) {
        const cIdQuery = `&chainId=${effectiveChainId}`;
        const thisRead = ++latestBalanceRead;
        void fetch(`/api/balances?address=${encodeURIComponent(addr)}${cIdQuery}`, { cache: "no-store" })
          .then((r) => r.json())
          .then((data) => {
            // A failed read has no row: keep the last known amount instead of showing 0.
            const amt = Number(data?.balances?.[0]?.amount ?? NaN);
            if (!Number.isFinite(amt) || thisRead !== latestBalanceRead || get().walletAddress !== addr) return;
            set({ liveBalanceUsdc: String(amt), balances: { totalUsd: amt, balances: [{ chain: activeChain, chainLabel: meta.name, token: "USDC", amount: amt, usdValue: amt, color: "#22d3ee" }], updatedAt: new Date().toISOString() } });
          })
          .catch(() => {});
      }
      return;
    }
    set({ balances: emptyBalanceSnapshot() });
  },
  resetChat: () => set({ konaTxId: null, messages: [welcomeMessage(get().networkMode)] }),
  markPreviewExecuted: (messageId) => set((s) => ({ messages: s.messages.map((m) => m.id === messageId && m.actionPreview ? { ...m, actionPreview: { ...m.actionPreview, executed: true } } : m) })),
  hydrate: () => {
    if (get().hydrated) return;
    try { window.sessionStorage?.removeItem("agfusion_force_demo"); window.sessionStorage?.removeItem("AGFusion_force_demo"); window.sessionStorage?.removeItem("arcpilot_force_demo"); } catch { /* ignore */ }
    const stored = loadTransactions(get().walletAddress);
    let walletType: "evm" | "circle" = "evm";
    try { const wt = window.localStorage?.getItem("agfusion_wallet_type_v1"); if (wt === "circle" || wt === "evm") walletType = wt; } catch { /* ignore */ }
    let networkMode: "mainnet" | "testnet" = IS_ARC_MAINNET ? "mainnet" : "testnet";
    try { const nm = window.localStorage?.getItem("agfusion_network_mode_v1"); if (nm === "mainnet" || nm === "testnet") networkMode = nm; } catch { /* ignore */ }
    set((s) => {
      const isInitialWelcome =
        s.messages.length === 1 &&
        s.messages[0].role === "assistant" &&
        s.messages[0].intent === "unknown";
      return {
        transactions: stored.map(normalizeTransactionForActivity),
        hydrated: true,
        forceDemo: false,
        walletType,
        networkMode,
        messages: isInitialWelcome ? [welcomeMessage(networkMode)] : s.messages,
      };
    });
  },
  executionMode: () => "live",
  clearTransactions: () => { clearStoredTransactions(get().walletAddress); set({ transactions: [] }); },
  resetInMemoryTransactions: () => { set({ transactions: [], activeTxId: undefined }); },
}));
