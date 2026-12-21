"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Check, Copy, ExternalLink, Search, Sparkles } from "lucide-react";
import { getArcNetworkMeta } from "@/lib/arc-chain";

type TopicId =
  | "overview"
  | "core-engine"
  | "fees"
  | "stocks"
  | "receive"
  | "batch-payroll"
  | "kona"
  | "activity"
  | "developers"
  | "circle-arc"
  | "security"
  | "contracts"
  | "changelog"
  | "faq"
  | "glossary"
  | "more";

const NAV_GROUPS: Array<{
  title: string;
  items: Array<{ id: TopicId; label: string; keywords: string }>;
}> = [
  {
    title: "Getting Started",
    items: [
      { id: "overview", label: "Quick start", keywords: "wallet connect network metamask rabby arc 5042" },
      { id: "core-engine", label: "Swap, send & bridge", keywords: "uniswap kyberswap lifi cctp permit2 eip-2612 eip-5792" },
      { id: "fees", label: "Fee structure", keywords: "gas gwei protocol partner permit gasless fee" },
    ],
  },
  {
    title: "Equities, Pay & AI",
    items: [
      { id: "stocks", label: "Tokenized stocks", keywords: "crcl crclon nvda tsla aapl spy spcx hims gme amc snap astock aspad rwa" },
      { id: "receive", label: "Receive USDC", keywords: "qr link invoice request" },
      { id: "batch-payroll", label: "Batch payments", keywords: "csv disperse payroll 200 recipients" },
      { id: "kona", label: "Kona AI & Vaults", keywords: "assistant autopilot circle developer wallet" },
      { id: "activity", label: "Track transactions", keywords: "pending confirmed recovery timeline explorer" },
    ],
  },
  {
    title: "Developers",
    items: [
      { id: "developers", label: "API reference", keywords: "rest api curl quote build llms.txt analytics" },
      { id: "circle-arc", label: "Circle & Arc stack", keywords: "cctp iris gateway onramp compliance x402 erc-8004" },
      { id: "security", label: "Security model", keywords: "non-custodial allowlist siwe reentrancy verification" },
    ],
  },
  {
    title: "Reference & Help",
    items: [
      { id: "contracts", label: "Smart contracts", keywords: "router v3 v2 v1 registry escrow disperse base testnet address" },
      { id: "changelog", label: "Version history", keywords: "v3 v2 v1 release notes defillama pr 12258" },
      { id: "faq", label: "FAQ & troubleshooting", keywords: "error gas revert mismatch permit2 cache" },
      { id: "glossary", label: "Glossary", keywords: "eip-2612 permit2 eip-5792 cctp rwa kybercross" },
      { id: "more", label: "More tools", keywords: "analytics unified balance risk onramp" },
    ],
  },
];

const ALL_TOPICS = NAV_GROUPS.flatMap((g) => g.items);

const STOCK_ROWS: Array<[string, string, string, string]> = [
  ["CRCL", "Circle Internet Group • Arc Token", "Uni / Kyber / LI.FI", "0x2ba0f44BDfC17FbA30edA9cdBeCB908cA45B043B"],
  ["CRCLon", "Circle Internet Group (Ondo Tokenized)", "Kyber V4 / LI.FI", "0x543f1e0fca332eb3a5f668207a2f54934c1e2296"],
  ["NVDA", "NVIDIA • Arc Token", "Uni / Kyber / LI.FI", "0x6505506540dc99f7366316b10e9cf1a584cbd42a"],
  ["TSLA", "Tesla • Arc Token", "Uni / Kyber / LI.FI", "0x4d1efa7f5629f89fbdd7950b5ef73403a350ad59"],
  ["AAPL", "Apple • Arc Token", "Uni / Kyber / LI.FI", "0xac7896a01a4efd2a647fb1c94a6f1ffef8901488"],
  ["SPY", "SPDR S&P 500 ETF Trust • Arc Token", "Uni / Kyber / LI.FI", "0x0c3282e55885bb1e8341f8c36da7b16e4f559993"],
  ["SPCX", "Space Exploration Technologies • Arc Token", "Uni / Kyber / LI.FI", "0xe0e0f32b188198dd6bc49f7091fe6b52aef9f20f"],
  ["HIMS", "Hims & Hers Health • Arc Token", "Uni / Kyber / LI.FI", "0x3b26421eb41f42119b021eadfbe3ff687ff7ebd8"],
  ["GME", "GameStop • Arc Token", "Uni / Kyber / LI.FI", "0x41b386e03928c70d635606c210717c19dcfc984d"],
  ["AMC", "AMC Entertainment • Arc Token", "Uni / Kyber / LI.FI", "0x0056ed10ea5a504a2cc9bec93aa5fa8258bba0c7"],
  ["SNAP", "Snap • Arc Token", "Uni / Kyber / LI.FI", "0x58e3e461d32ef2ea48270bd8d9ac80c3062428f5"],
  ["ASTOCK", "ArcStocks", "Uni / Kyber V4 / LI.FI", "0x4C9b47Dbd5933aa4574B2c27F82419E4DBBD0222"],
  ["ASPAD", "ArcStockpad", "Kyber V4 / LI.FI", "0x3dd6db0f20d747e1274839cdd6724cc5df1fb813"],
];

const ARC_CONTRACTS: Array<[string, string, string]> = [
  ["OrdenFiRouterV3", "Current", "0xa207bb7c8550311a5d255eb6f78207935f2e7523"],
  ["OrdenFiRouterV2", "Previous", "0x0123735279dbF2E327B7ac1071fB470bd72e9CA5"],
  ["OrdenFiRouter V1", "Legacy", "0x11a77a75f468e57fa8c009f54764e389b4f3fe32"],
  ["OrdenFiRegistry", "Identity", "0x06B16942e9bcE49b38281704eDBeE4CAE28FD884"],
  ["OrdenFiEscrow", "Escrow", "0x206ffcc9510E9ffF0F0262D2d7485D8Cc13f023F"],
  ["OrdenFiDisperse", "Batch", "0x1E24dB5F90a5BaF8e11A4736F835Dfc43dCB23a0"],
];

function CopyBtn({ value, label = "Copy" }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard?.writeText(value);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1600);
      }}
      className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 px-2 py-0.5 text-[10px] font-medium text-muted-foreground hover:border-accent/40 hover:text-foreground transition-colors"
      aria-label={label}
    >
      {copied ? <Check className="size-3 text-emerald-400" /> : <Copy className="size-3" />}
      {copied ? "Copied" : label}
    </button>
  );
}

function DocsSection({ id, title, children }: { id: TopicId; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-24 space-y-4 border-t border-border py-8 first:border-t-0 first:pt-0 sm:py-10">
      <h2 id={`${id}-title`} className="font-display text-[1.5rem] font-semibold leading-tight tracking-tight text-foreground sm:text-[1.8rem]">{title}</h2>
      {children}
    </section>
  );
}

const actionHeading = "mb-1.5 text-base font-semibold text-foreground";
const CURL_EXAMPLE = `curl -s "https://ordenfi.xyz/api/kyberswap/route?tokenIn=0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c1&tokenOut=0x3600000000000000000000000000000000000000&amountIn=1000000"`;

export function DocsShell() {
  const [query, setQuery] = useState("");
  const [activeId, setActiveId] = useState<TopicId>("overview");

  const networkOptions = useMemo(
    () => [
      { meta: getArcNetworkMeta(5042), use: "Production transactions with real funds" },
      { meta: getArcNetworkMeta(5042002), use: "Sandbox testing with faucet funds" },
    ],
    [],
  );

  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return NAV_GROUPS;
    return NAV_GROUPS.map((g) => ({
      ...g,
      items: g.items.filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.keywords.toLowerCase().includes(q) ||
          g.title.toLowerCase().includes(q),
      ),
    })).filter((g) => g.items.length > 0);
  }, [query]);

  useEffect(() => {
    const ids = ALL_TOPICS.map((t) => t.id);
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target?.id) {
          setActiveId(visible[0].target.id as TopicId);
        }
      },
      { rootMargin: "-90px 0px -65% 0px", threshold: 0.01 },
    );
    for (const id of ids) {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, []);

  return (
    <div className="mx-auto max-w-6xl px-5 pb-14 pt-6 sm:px-8 sm:pt-10">
      {/* Top Status Ribbon */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-accent/25 bg-accent/[0.08] px-3.5 py-2 text-xs text-foreground">
        <span className="inline-flex items-center gap-2 font-medium">
          <Sparkles className="size-3.5 text-accent" />
          Live on <strong>Arc Mainnet (5042)</strong> &amp; <strong>Base (8453)</strong> · <strong>OrdenFiRouterV3</strong> · 13 Tokenized Stocks · DefiLlama Verified
        </span>
        <span className="inline-flex items-center gap-3">
          <a href="/ordenfi-docs.md" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-accent hover:underline">
            Full Markdown <ExternalLink className="size-3" />
          </a>
          <a href="/llms.txt" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-accent hover:underline">
            llms.txt <ExternalLink className="size-3" />
          </a>
        </span>
      </div>

      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-5 border-b border-border pb-7 sm:pb-8">
        <div>
          <h1 className="font-display text-4xl font-semibold leading-[1.04] tracking-[-0.04em] text-foreground sm:text-5xl">OrdenFi Documentation</h1>
          <p className="mt-3 max-w-[60ch] text-base leading-relaxed text-muted-foreground">
            Non-custodial DEX aggregator, tokenized equities, Circle CCTP v2 bridging, batch payroll, escrow, and Kona AI on Arc Mainnet.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link href="/analytics" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-muted/40 px-4 text-sm font-semibold text-foreground hover:bg-muted">
            Live Analytics
          </Link>
          <Link href="/app" className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-foreground hover:bg-accent/90">
            Open workspace <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
      </header>

      <div className="grid items-start gap-8 pt-7 md:grid-cols-[13.5rem_minmax(0,1fr)] md:gap-10 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-12">
        {/* Grouped Searchable Sidebar */}
        <aside aria-label="Documentation navigation" className="md:sticky md:top-20 space-y-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search docs…"
              aria-label="Search documentation"
              className="w-full rounded-lg border border-border bg-muted/30 py-2 pl-8 pr-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-accent/60 focus:outline-none"
            />
          </div>

          <nav className="space-y-4 border-b border-border pb-4 md:border-b-0 md:pb-0">
            {filteredGroups.length === 0 ? (
              <p className="px-2 text-xs text-muted-foreground">No matching topics.</p>
            ) : (
              filteredGroups.map((group) => (
                <div key={group.title} className="space-y-1">
                  <p className="px-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/80">
                    {group.title}
                  </p>
                  <ul className="space-y-0.5">
                    {group.items.map(({ id, label }) => {
                      const active = activeId === id;
                      return (
                        <li key={id}>
                          <a
                            href={`#${id}`}
                            className={`flex min-h-9 items-center rounded-lg px-2.5 py-1 text-sm leading-tight transition-colors ${
                              active
                                ? "bg-accent/15 font-semibold text-accent"
                                : "text-muted-foreground hover:bg-muted hover:text-foreground"
                            }`}
                          >
                            {label}
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))
            )}
          </nav>
        </aside>

        {/* Main Content */}
        <article aria-label="OrdenFi guide" className="max-w-[76ch] min-w-0 text-[0.9375rem] leading-[1.7] text-muted-foreground [&_strong]:font-semibold [&_strong]:text-foreground">
          <DocsSection id="overview" title="Quick start">
            <ol className="list-decimal space-y-2 pl-5 marker:text-accent">
              <li>Open the workspace and select <strong>Connect wallet</strong>. OrdenFi supports Arc-compatible EVM wallets via EIP-6963 (MetaMask, Rabby, Phantom, Coinbase Wallet, OKX Wallet, Trust Wallet, Rainbow, Brave Wallet, Bitget Wallet, and Binance Wallet).</li>
              <li>Choose <strong>Arc Mainnet (5042)</strong> for real trades or <strong>Arc Testnet (5042002)</strong> for sandbox testing. Network gas fees on Arc are paid natively in <strong>USDC</strong>.</li>
              <li>Pick <strong>Swap</strong>, <strong>Send</strong>, <strong>Bridge</strong>, <strong>Batch Payments</strong>, or <strong>Escrow</strong> — or ask <strong>Kona AI</strong> to prepare the route in natural language.</li>
            </ol>
            <table id="arc-network" className="w-full scroll-mt-24 text-left text-sm">
              <caption className="mb-2 text-left font-semibold text-foreground">Supported Arc networks</caption>
              <thead>
                <tr className="border-b border-border text-foreground">
                  <th scope="col" className="py-2 pr-2 font-medium">Network</th>
                  <th scope="col" className="py-2 pr-2 font-medium">Chain ID</th>
                  <th scope="col" className="py-2 font-medium">Purpose</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {networkOptions.map(({ meta, use }) => (
                  <tr key={meta.chainId}>
                    <th scope="row" className="py-2 pr-2 font-medium text-foreground">{meta.name}</th>
                    <td className="py-2 pr-2 font-mono tabular-nums">{meta.chainId}</td>
                    <td className="py-2">{use}</td>
                  </tr>
                ))}
                <tr>
                  <th scope="row" className="py-2 pr-2 font-medium text-foreground">Base Mainnet</th>
                  <td className="py-2 pr-2 font-mono tabular-nums">8453</td>
                  <td className="py-2">Inbound/outbound CCTP v2 bridge router</td>
                </tr>
              </tbody>
            </table>
            <div className="rounded-xl border border-border bg-muted/20 p-3.5 text-xs space-y-2">
              <p className="font-semibold text-foreground">Quick RPC Copy (Add to Wallet)</p>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-muted-foreground">Arc Mainnet RPC: <strong className="text-foreground">https://rpc.mainnet.arc.io</strong></span>
                <CopyBtn value="https://rpc.mainnet.arc.io" label="Copy RPC" />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-muted-foreground">Arc Testnet RPC: <strong className="text-foreground">https://rpc.testnet.arc.network</strong></span>
                <CopyBtn value="https://rpc.testnet.arc.network" label="Copy RPC" />
              </div>
            </div>
          </DocsSection>

          <DocsSection id="core-engine" title="Swap, send & bridge">
            <div className="grid gap-4 sm:grid-cols-1">
              <div id="swap" className="rounded-xl border border-border bg-muted/20 p-4">
                <h3 className={actionHeading}>Unified Swap (OrdenFiRouterV3)</h3>
                <p className="text-sm">Choose any token pair across <strong>All</strong>, <strong>Stable</strong>, <strong>Stocks</strong>, or <strong>Crypto</strong>. All three engines — <strong>Uniswap V3/V4</strong>, <strong>KyberSwap</strong> (authenticated partner API), and <strong>LI.FI</strong> — execute through <code>OrdenFiRouterV3</code> with gasless <strong>EIP-2612 <code>permit()</code></strong> on <strong>USDC</strong> &amp; <strong>EURC</strong> and <strong>EIP-5792</strong> single-signature batching on compatible smart wallets.</p>
              </div>
              <div id="send" className="rounded-xl border border-border bg-muted/20 p-4">
                <h3 className={actionHeading}>Send &amp; Cross-Asset Payments</h3>
                <p className="text-sm">Send native <strong>USDC</strong> or <strong>EURC</strong> directly, or pay with <strong>USDC / EURC / cirBTC</strong> and deliver <strong>USDC / EURC</strong> to the recipient in one flow via Arc liquidity.</p>
              </div>
              <div id="bridge" className="rounded-xl border border-border bg-muted/20 p-4">
                <h3 className={actionHeading}>Bridge (Circle CCTP v2, CCTPx &amp; LI.FI)</h3>
                <p className="text-sm">Native USDC burn-and-mint across <strong>Arc, Base, Ethereum, Arbitrum, Optimism, Avalanche, HyperEVM, World Chain, and Sui</strong> using Circle Iris attestations, with optional <strong>Auto-Relayer</strong> (zero destination gas) and automatic recovery.</p>
              </div>
            </div>
          </DocsSection>

          <DocsSection id="fees" title="Fee structure">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-border text-foreground">
                  <th scope="col" className="py-2 pr-3 font-medium">Action / Mechanism</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Fee</th>
                  <th scope="col" className="py-2 font-medium">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                <tr>
                  <th scope="row" className="py-2 pr-3 font-medium text-foreground">Arc Network Gas</th>
                  <td className="py-2 pr-3 whitespace-nowrap">~$0.005–$0.02 in USDC</td>
                  <td className="py-2">Dynamic <code>eth_gasPrice</code> with 25 Gwei floor &amp; priority fee protection.</td>
                </tr>
                <tr>
                  <th scope="row" className="py-2 pr-3 font-medium text-foreground">EIP-2612 <code>permit()</code></th>
                  <td className="py-2 pr-3 whitespace-nowrap text-emerald-400 font-semibold">$0 (Gasless)</td>
                  <td className="py-2">Eliminates separate on-chain <code>approve</code> tx on USDC &amp; EURC inputs.</td>
                </tr>
                <tr>
                  <th scope="row" className="py-2 pr-3 font-medium text-foreground">Router V3 Protocol / Partner Fee</th>
                  <td className="py-2 pr-3 whitespace-nowrap">Configurable (up to 1%)</td>
                  <td className="py-2">Transparently emitted via <code>SwapExecutedV2</code> &amp; tracked on DefiLlama.</td>
                </tr>
                <tr>
                  <th scope="row" className="py-2 pr-3 font-medium text-foreground">Bridge (CCTP v2 / LI.FI)</th>
                  <td className="py-2 pr-3 whitespace-nowrap">Route quote</td>
                  <td className="py-2">Fast Transfer &amp; relayer fees shown upfront before wallet signature.</td>
                </tr>
              </tbody>
            </table>
          </DocsSection>

          <DocsSection id="stocks" title="Tokenized stocks & RWA">
            <p>Access <strong>13 verified tokenized equities &amp; RWA assets</strong> on <strong>Arc Mainnet (5042)</strong> under the Swap <strong>Stocks</strong> tab. All execute via <code>OrdenFiRouterV3</code> with self-hosted icons and automatic fallback across Uniswap V3/V4, KyberSwap, and LI.FI.</p>
            <p className="rounded-lg border border-border bg-muted/40 px-3.5 py-2.5 text-xs leading-relaxed"><strong>Disclosure:</strong> OrdenFi is a non-custodial routing interface and does not issue, custody, redeem, or endorse any tokenized equity. Availability, liquidity depth, tracking accuracy, and regulatory eligibility depend on the respective issuers and decentralized pools. Unverified clone contracts sharing identical tickers are excluded.</p>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-foreground">
                    <th scope="col" className="py-2 pr-3 font-medium">Ticker</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Asset</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Routes</th>
                    <th scope="col" className="py-2 font-medium">Contract</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {STOCK_ROWS.map(([sym, name, routes, addr]) => (
                    <tr key={sym}>
                      <th scope="row" className="py-2 pr-3 font-medium text-foreground whitespace-nowrap">{sym}</th>
                      <td className="py-2 pr-3">{name}</td>
                      <td className="py-2 pr-3 text-xs whitespace-nowrap">{routes}</td>
                      <td className="py-2 font-mono text-xs whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          <a href={`https://explorer.arc.io/address/${addr}`} target="_blank" rel="noreferrer" className="text-accent underline decoration-accent/45 underline-offset-4 hover:decoration-accent">
                            {addr.slice(0, 6)}…{addr.slice(-4)}
                          </a>
                          <CopyBtn value={addr} label="Copy" />
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </DocsSection>

          <DocsSection id="receive" title="Receive USDC">
            <p>Generate shareable payment links and QR codes with pre-filled amount, recipient address, and Arc network. Payers review and sign directly in their own wallet.</p>
          </DocsSection>

          <DocsSection id="batch-payroll" title="Batch payments">
            <p>Upload a CSV/TSV or paste rows to pay up to <strong>200 recipients in a single wallet signature</strong> via <code>OrdenFiDisperse</code> on both Arc Mainnet and Testnet, with automatic sequential fallback and exportable results.</p>
          </DocsSection>

          <DocsSection id="kona" title="Kona AI & Auto-Pilot Vaults">
            <p>Open <strong>Ask Kona</strong> to plan and execute sends, swaps, and bridges in natural language. Optional <strong>Auto-Pilot Vaults</strong> use isolated Circle Developer-Controlled sub-wallets capped by per-transaction USDC limits, with 1-click withdrawal back to your primary wallet.</p>
          </DocsSection>

          <DocsSection id="activity" title="Track transactions">
            <p>Monitor live status in the <strong>Activity timeline</strong> and on <Link href="/analytics" className="font-semibold text-accent underline decoration-accent/45 underline-offset-4 hover:decoration-accent">Analytics</Link>. Submitted hashes show <strong>Pending</strong>, mined transactions link directly to the block explorer, and interrupted CCTP transfers offer one-click <strong>Resume recovery</strong>.</p>
          </DocsSection>

          <DocsSection id="developers" title="Developer API reference">
            <p>Read-only quoting, swap calldata building, token discovery, and live protocol analytics endpoints. Machine-readable index available at <a href="/llms.txt" target="_blank" rel="noreferrer" className="font-semibold text-accent underline decoration-accent/45 underline-offset-4 hover:decoration-accent">/llms.txt</a>.</p>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-foreground">
                    <th scope="col" className="py-2 pr-3 font-medium">Method</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Endpoint</th>
                    <th scope="col" className="py-2 font-medium">Description</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border font-mono text-xs">
                  <tr><td className="py-2 pr-3 text-emerald-400">GET</td><td className="py-2 pr-3">/api/kyberswap/route</td><td className="py-2 font-sans text-sm">Arc Mainnet quote via KyberSwap partner API (<code>includedSources</code> supported).</td></tr>
                  <tr><td className="py-2 pr-3 text-sky-400">POST</td><td className="py-2 pr-3">/api/kyberswap/route</td><td className="py-2 font-sans text-sm">Builds swap calldata for execution via <code>OrdenFiRouterV3</code>.</td></tr>
                  <tr><td className="py-2 pr-3 text-emerald-400">GET/POST</td><td className="py-2 pr-3">/api/kybercross</td><td className="py-2 font-sans text-sm">KyberCross cross-chain discovery, quote, build &amp; status proxy.</td></tr>
                  <tr><td className="py-2 pr-3 text-sky-400">POST</td><td className="py-2 pr-3">/api/v1/swap/quote</td><td className="py-2 font-sans text-sm">Unified Developer Swap Quote API v1.</td></tr>
                  <tr><td className="py-2 pr-3 text-emerald-400">GET</td><td className="py-2 pr-3">/api/analytics/protocol-volume</td><td className="py-2 font-sans text-sm">Live Arc protocol volume across V1, V2 &amp; V3 (<code>no-store</code>).</td></tr>
                  <tr><td className="py-2 pr-3 text-emerald-400">GET</td><td className="py-2 pr-3">/api/lifi/tokens?chains=5042</td><td className="py-2 font-sans text-sm">Enriched Arc Mainnet token &amp; logo discovery feed.</td></tr>
                </tbody>
              </table>
            </div>
            <div className="rounded-xl border border-border bg-black/40 p-3.5">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Example — Quote EURC → USDC</span>
                <CopyBtn value={CURL_EXAMPLE} label="Copy curl" />
              </div>
              <pre className="overflow-x-auto font-mono text-xs text-foreground">{CURL_EXAMPLE}</pre>
            </div>
          </DocsSection>

          <DocsSection id="circle-arc" title="Circle & Arc stack">
            <ul className="list-disc space-y-2 pl-5 marker:text-accent">
              <li><strong>Circle CCTP v2 &amp; Forwarding Service:</strong> Native USDC burn-and-mint backed by Circle Iris Attestation API.</li>
              <li><strong>Circle Wallets &amp; App Kit:</strong> Developer-Controlled Auto-Pilot Vaults, User-Controlled OTP/PIN wallets, Modular Wallets, Unified Balance, and Fiat Onramp.</li>
              <li><strong>Circle Compliance &amp; SCP:</strong> Address screening and smart-contract event webhooks.</li>
              <li><strong>x402 &amp; ERC-8004:</strong> Pay-per-call HTTP 402 agent endpoints and on-chain identity registry.</li>
            </ul>
          </DocsSection>

          <DocsSection id="security" title="Security model">
            <ul className="list-disc space-y-2 pl-5 marker:text-accent">
              <li><strong>Non-custodial Routers:</strong> <code>OrdenFiRouter</code> contracts never hold user funds between transactions, enforce <code>nonReentrant</code>, restrict targets via owner-governed <code>allowedTargets</code>, and reset ERC-20 allowances after execution.</li>
              <li><strong>Server-Side Key Isolation:</strong> Partner API keys (KyberSwap, Uniswap, LI.FI, Circle) stay strictly server-side behind rate-limited, Zod-validated proxies.</li>
              <li><strong>Pre-flight &amp; Receipt Checks:</strong> Uses <code>eth_call</code> dry-run simulation, SIWE session verification, and fail-closed on-chain receipt validation.</li>
              <li><strong>Transparent Attribution:</strong> Every routed action emits <code>OrdenFiAction</code> / <code>SwapExecutedV2</code> events, independently verified on <a href="https://defillama.com/protocol/ordenfi" target="_blank" rel="noreferrer" className="font-semibold text-accent underline decoration-accent/45 underline-offset-4 hover:decoration-accent">DefiLlama</a>.</li>
            </ul>
          </DocsSection>

          <DocsSection id="contracts" title="Smart contracts">
            <p>All core contracts are compiled with Solidity <code>0.8.24</code> (<code>Cancun</code> EVM, 200 optimization runs) and verified on-chain.</p>
            <table className="w-full text-left text-sm">
              <caption className="mb-2 text-left font-semibold text-foreground">Arc Mainnet (5042)</caption>
              <thead>
                <tr className="border-b border-border text-foreground">
                  <th scope="col" className="py-2 pr-3 font-medium">Contract</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Role</th>
                  <th scope="col" className="py-2 font-medium">Address</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {ARC_CONTRACTS.map(([name, role, addr]) => (
                  <tr key={name}>
                    <th scope="row" className="py-2 pr-3 font-medium text-foreground whitespace-nowrap">{name}</th>
                    <td className="py-2 pr-3 text-xs">{role}</td>
                    <td className="py-2 font-mono text-xs break-all">
                      <span className="inline-flex flex-wrap items-center gap-1.5">
                        <a href={`https://explorer.arc.io/address/${addr}`} target="_blank" rel="noreferrer" className="text-accent underline decoration-accent/45 underline-offset-4 hover:decoration-accent">
                          {addr}
                        </a>
                        <CopyBtn value={addr} />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <table className="w-full text-left text-sm">
              <caption className="mb-2 text-left font-semibold text-foreground">Base Mainnet (8453) &amp; Arc Testnet (5042002)</caption>
              <thead>
                <tr className="border-b border-border text-foreground">
                  <th scope="col" className="py-2 pr-3 font-medium">Network</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Contract</th>
                  <th scope="col" className="py-2 font-medium">Address</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                <tr>
                  <td className="py-2 pr-3">Base (8453)</td>
                  <th scope="row" className="py-2 pr-3 font-medium text-foreground">OrdenFiRouter</th>
                  <td className="py-2 font-mono text-xs break-all">
                    <span className="inline-flex flex-wrap items-center gap-1.5">
                      <a href="https://basescan.org/address/0xf25757227337130fb33a70a31affd782ffa44f6d" target="_blank" rel="noreferrer" className="text-accent underline decoration-accent/45 underline-offset-4 hover:decoration-accent">0xf25757227337130fb33a70a31affd782ffa44f6d</a>
                      <CopyBtn value="0xf25757227337130fb33a70a31affd782ffa44f6d" />
                    </span>
                  </td>
                </tr>
                <tr>
                  <td className="py-2 pr-3">Testnet (5042002)</td>
                  <th scope="row" className="py-2 pr-3 font-medium text-foreground">OrdenFiRegistry</th>
                  <td className="py-2 font-mono text-xs break-all">0x883e5b891e552faCB0cf6cfa23BD9B7953FaDea4</td>
                </tr>
                <tr>
                  <td className="py-2 pr-3">Testnet (5042002)</td>
                  <th scope="row" className="py-2 pr-3 font-medium text-foreground">OrdenFiEscrow</th>
                  <td className="py-2 font-mono text-xs break-all">0x3c3E16f6E30f9Df54d9A78e74446cEda2919FB2c</td>
                </tr>
                <tr>
                  <td className="py-2 pr-3">Testnet (5042002)</td>
                  <th scope="row" className="py-2 pr-3 font-medium text-foreground">OrdenFiDisperse</th>
                  <td className="py-2 font-mono text-xs break-all">0x37d42057D6914fC7eA231DD1F47A3A51314d8688</td>
                </tr>
              </tbody>
            </table>
          </DocsSection>

          <DocsSection id="changelog" title="Version history">
            <p>Protocol release history aligned directly to deployed smart contract versions on Arc Mainnet (<code>5042</code>).</p>
            <div className="space-y-4">
              {[
                {
                  version: "V3",
                  date: "Dec 20–21, 2026",
                  badge: "Current",
                  title: "OrdenFiRouterV3 (0xa207…7523)",
                  items: [
                    "Deployed and verified OrdenFiRouterV3 on Arc Mainnet with unified execution across Uniswap V3/V4, KyberSwap, and LI.FI.",
                    "Enabled gasless EIP-2612 permit() approvals on USDC and EURC swaps to eliminate separate on-chain approve transactions and gas fees.",
                    "Added 13 verified tokenized stock & RWA assets (CRCL, CRCLon, NVDA, TSLA, AAPL, SPY, SPCX, HIMS, GME, AMC, SNAP, ASTOCK, ASPAD) with All | Stable | Stocks | Crypto filter tabs and self-hosted icons.",
                    "Upgraded KyberSwap to the authenticated partner gateway (api.kyberswap.com/swap/arc/api/v1) using x-api-key and dropping x-client-id per KyberSwap team standards.",
                    "Added SwapExecutedV2.grossOut decoding and disabled stale CDN caching so non-USDC-input swaps (EURC → USDC, Stock → USDC) update live on Analytics.",
                    "DefiLlama dimension-adapters PR #12258 merged — officially tracking OrdenFiRouter V1, V2, and V3 volume, fees, and revenue on Arc.",
                    "Unlocked all verified Arc Mainnet tokens, custom 0x ERC-20 import, portal-rendered dropdowns, dynamic 25 Gwei gas floor + priority fee, and HyperEVM / World Chain CCTP v2 bridging.",
                  ],
                },
                {
                  version: "V2",
                  date: "Dec 18–19, 2026",
                  badge: "Previous",
                  title: "OrdenFiRouterV2 (0x0123…9CA5)",
                  items: [
                    "Deployed and verified OrdenFiRouterV2 with executeSwapV2, partner integrator fee splitting, and Developer Swap API v1.",
                    "Integrated KyberSwap Aggregator routing on Arc Mainnet alongside Uniswap and LI.FI.",
                    "Added bounded 1,000-unit reusable stablecoin approval policy to cut repeat EOA signatures and gas fees.",
                    "Standardized exact RPC, EIP-1193, and API error extraction across all panels via formatErrorMessage.",
                    "Added SSR hydration and persistent secondary transaction indexing for faster Analytics loading.",
                  ],
                },
                {
                  version: "V1",
                  date: "Dec 1–15, 2026",
                  badge: "Foundation",
                  title: "OrdenFiRouter V1 (0x11a7…fE32)",
                  items: [
                    "Launched OrdenFiRouter V1 on Arc Mainnet with non-custodial allowedTargets allowlist and OrdenFiAction attribution events.",
                    "Added Base Mainnet OrdenFiRouter (0xf257…4f6d) for Base → Arc CCTP v2 bridges.",
                    "Integrated LI.FI Aggregator (42+ Arc tokens), Uniswap V3 + Permit2 (PERMIT2_PERMIT), and Circle CCTP v2 auto-relayer with adaptive Iris polling.",
                    "Launched EIP-5792 single-signature approve + execute batching, Cross-Asset Payments, OrdenFiEscrow milestone escrow, and OrdenFiDisperse batch payroll (up to 200 recipients).",
                    "Launched live Analytics with PostgreSQL protocol volume checkpoints, dynamic eth_estimateGas + 15% buffer, and Arc 20 Gwei base-fee floor.",
                    "Hardened security with Circle Compliance Engine screening, SCP webhooks, SIWE session guards, fail-closed webhook signatures, rate limiting, RFC 9116 security.txt, and Post-Quantum readiness roadmap.",
                    "Shipped multi-chain Circle Auto-Pilot Vault derivation and Kona AI copilot with live execution step streaming.",
                  ],
                },
              ].map((rel) => (
                <div key={rel.version} className="rounded-xl border border-border bg-muted/20 p-4 sm:p-5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-foreground">{rel.version}</span>
                      <span className="rounded-full border border-accent/35 bg-accent/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent">{rel.badge}</span>
                      <h3 className="text-sm font-semibold text-foreground sm:text-base">{rel.title}</h3>
                    </div>
                    <span className="text-xs text-muted-foreground whitespace-nowrap">{rel.date}</span>
                  </div>
                  <ul className="list-disc space-y-1.5 pl-5 text-sm marker:text-accent">
                    {rel.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </DocsSection>

          <DocsSection id="faq" title="FAQ & troubleshooting">
            <dl className="divide-y divide-border border-y border-border text-sm">
              <div className="py-3.5 space-y-1">
                <dt className="font-semibold text-foreground">Why do I need native USDC on Arc for gas?</dt>
                <dd>Arc uses USDC as its native gas asset. Keep at least <strong>0.015 USDC</strong> in your wallet to cover approvals, swaps, and bridge burns smoothly.</dd>
              </div>
              <div className="py-3.5 space-y-1">
                <dt className="font-semibold text-foreground">Why did my swap skip the Approve transaction?</dt>
                <dd>When swapping <strong>USDC</strong> or <strong>EURC</strong> through <code>OrdenFiRouterV3</code>, OrdenFi uses a gasless <strong>EIP-2612 <code>permit()</code></strong> signature instead of an on-chain <code>approve</code> transaction.</dd>
              </div>
              <div className="py-3.5 space-y-1">
                <dt className="font-semibold text-foreground">Why isn&apos;t a new Arc token or xStock in the list?</dt>
                <dd>Paste the verified <code>0x</code> ERC-20 contract address directly into the Swap token search bar to load its on-chain metadata and quote dynamically.</dd>
              </div>
              <div className="py-3.5 space-y-1">
                <dt className="font-semibold text-foreground">My bridge transfer paused mid-way — what should I do?</dt>
                <dd>Do not resend. Open <strong>Bridge</strong> or the <strong>Activity timeline</strong> and use <strong>Resume recovery</strong> to complete the destination mint using the existing Circle Iris attestation.</dd>
              </div>
            </dl>
          </DocsSection>

          <DocsSection id="glossary" title="Glossary">
            <dl className="divide-y divide-border border-y border-border text-sm">
              <div className="py-3 space-y-1">
                <dt className="font-semibold text-foreground">EIP-2612 <code>permit()</code></dt>
                <dd>Gasless off-chain signature approving ERC-20 spending inside the swap transaction itself (enabled for USDC &amp; EURC on <code>OrdenFiRouterV3</code>).</dd>
              </div>
              <div className="py-3 space-y-1">
                <dt className="font-semibold text-foreground">EIP-5792 (<code>wallet_sendCalls</code>)</dt>
                <dd>Smart-wallet standard that bundles token approval and swap/bridge execution into one atomic confirmation.</dd>
              </div>
              <div className="py-3 space-y-1">
                <dt className="font-semibold text-foreground">Permit2</dt>
                <dd>Uniswap&apos;s universal signature-based allowance contract (<code>0x0000…8BA3</code>) used as a fallback route.</dd>
              </div>
              <div className="py-3 space-y-1">
                <dt className="font-semibold text-foreground">Circle CCTP v2 &amp; CCTPx</dt>
                <dd>Native cross-chain burn-and-mint protocol moving canonical USDC (and supported CCTPx assets) via Circle Iris attestations.</dd>
              </div>
              <div className="py-3 space-y-1">
                <dt className="font-semibold text-foreground">Tokenized Equity / RWA</dt>
                <dd>On-chain ERC-20 representation of real-world stocks or ETFs tradable 24/7 against USDC on Arc Mainnet.</dd>
              </div>
              <div className="py-3 space-y-1">
                <dt className="font-semibold text-foreground"><code>SwapExecutedV2</code></dt>
                <dd>On-chain event emitted by <code>OrdenFiRouterV2</code> and <code>OrdenFiRouterV3</code> containing exact <code>tokenIn</code>, <code>tokenOut</code>, <code>amountIn</code>, <code>grossOut</code>, and fee breakdown.</dd>
              </div>
            </dl>
          </DocsSection>

          <DocsSection id="more" title="More tools">
            <ul className="space-y-2">
              <li><strong>Buy USDC</strong> opens server-minted Circle Fiat Onramp sessions.</li>
              <li><strong>Unified Balance</strong> manages multi-chain USDC balances via Circle Gateway.</li>
              <li><strong>Analytics</strong> tracks real-time on-chain volume across V1, V2 &amp; V3 on <Link href="/analytics" className="font-semibold text-accent underline decoration-accent/45 underline-offset-4 hover:decoration-accent">/analytics</Link>.</li>
              <li><strong>AI Index</strong> — read <a href="/llms.txt" target="_blank" rel="noreferrer" className="font-semibold text-accent underline decoration-accent/45 underline-offset-4 hover:decoration-accent">/llms.txt</a> for structured protocol metadata.</li>
            </ul>
          </DocsSection>
        </article>
      </div>
    </div>
  );
}
