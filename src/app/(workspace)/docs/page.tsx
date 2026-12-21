import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { ReactNode } from "react";
import { getArcNetworkMeta } from "@/lib/arc-chain";

export const metadata: Metadata = {
  title: "Ordenfi documentation",
  description: "Learn how to connect your wallet, move USDC on Arc, and review transactions in Ordenfi.",
};

const topics = [
  { id: "overview", label: "Get started" },
  { id: "core-engine", label: "Swap, send and bridge" },
  { id: "stocks", label: "Tokenized stocks" },
  { id: "receive", label: "Receive USDC" },
  { id: "batch-payroll", label: "Batch payments" },
  { id: "kona", label: "Use Kona" },
  { id: "activity", label: "Track a transaction" },
  { id: "circle-arc", label: "Circle & Arc stack" },
  { id: "security", label: "Security & verification" },
  { id: "contracts", label: "Smart contracts" },
  { id: "changelog", label: "Version history" },
  { id: "more", label: "More tools" },
] as const;

function DocsSection({ id, title, children }: { id: (typeof topics)[number]["id"]; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-0 space-y-4 border-t border-border py-7 first:border-t-0 first:pt-0 sm:py-9">
      <h2 id={`${id}-title`} className="font-display text-[1.55rem] font-semibold leading-tight tracking-tight text-foreground sm:text-[1.85rem]">{title}</h2>
      {children}
    </section>
  );
}

const actionHeading = "mb-1.5 text-base font-semibold text-foreground";
const networkOptions = [
  { meta: getArcNetworkMeta(5042), use: "Transactions with real funds" },
  { meta: getArcNetworkMeta(5042002), use: "Practice with test funds" },
];

export default function DocsPage() {
  return (
    <div className="mx-auto max-w-6xl px-5 pb-12 pt-8 sm:px-8 sm:pt-12">
      <header className="flex flex-wrap items-end justify-between gap-5 border-b border-border pb-7 sm:pb-9">
        <div>
          <h1 className="font-display text-4xl font-semibold leading-[1.04] tracking-[-0.04em] text-foreground sm:text-5xl">Ordenfi documentation</h1>
          <p className="mt-3 max-w-[55ch] text-base leading-relaxed text-muted-foreground">Connect your wallet, move stablecoins on Arc, and check the status of your transactions.</p>
        </div>
        <Link href="/app" className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-foreground hover:bg-accent/90">
          Open workspace <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      </header>

      <div className="grid items-start gap-8 pt-7 md:grid-cols-[11rem_minmax(0,1fr)] md:gap-10 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-14">
        <nav aria-label="On this page" className="md:sticky md:top-24">
          <p className="mb-2 text-sm font-semibold text-foreground">On this page</p>
          <ul className="grid grid-cols-2 gap-x-2 gap-y-0.5 border-b border-border pb-3 md:grid-cols-1 md:border-b-0 md:border-l md:pb-0 md:pl-2">
            {topics.map(({ id, label }) => (
              <li key={id}>
                <a href={`#${id}`} className="flex min-h-11 items-center rounded-lg px-2.5 py-1 text-sm leading-tight text-muted-foreground hover:bg-muted hover:text-foreground">
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <article aria-label="Ordenfi user guide" className="max-w-[72ch] min-w-0 text-[0.9375rem] leading-[1.7] text-muted-foreground [&_strong]:font-semibold [&_strong]:text-foreground">
          <DocsSection id="overview" title="Get started">
            <ol className="list-decimal space-y-2 pl-5 marker:text-accent">
              <li>Open the workspace and select <strong>Connect wallet</strong>. Ordenfi supports Arc-compatible EVM wallets via EIP-6963 (including MetaMask, Rabby, Phantom, Coinbase Wallet, OKX Wallet, Trust Wallet, Rainbow, Brave Wallet, Bitget Wallet, and Binance Wallet). Once connected, open the wallet menu to check your address, available balance and recent activity.</li>
              <li>Choose <strong>Mainnet</strong> or <strong>Testnet</strong> in the workspace. If your wallet asks to switch networks, review the request before accepting.</li>
              <li>Pick an action from the sidebar. Review the amount, network and any fees before confirming in your wallet. Arc network fees are paid in USDC.</li>
            </ol>
            <table id="arc-network" className="w-full scroll-mt-0 text-left text-sm">
              <caption className="mb-2 text-left font-semibold text-foreground">Arc networks</caption>
              <thead>
                <tr className="border-b border-border text-foreground">
                  <th scope="col" className="py-2 pr-2 font-medium">Network</th>
                  <th scope="col" className="py-2 pr-2 font-medium">Chain ID</th>
                  <th scope="col" className="py-2 font-medium">Use</th>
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
              </tbody>
            </table>
          </DocsSection>

          <DocsSection id="core-engine" title="Swap, send and bridge">
            <div className="space-y-5">
              <div id="swap" className="scroll-mt-0">
                <h3 className={actionHeading}>Swap tokens</h3>
                <p>Open <strong>Swap</strong>, choose the token pair (filterable by <strong>All</strong>, <strong>Stable</strong>, <strong>Stocks</strong>, and <strong>Crypto</strong>) and enter the amount you want to pay. On Arc Mainnet, all three engines — <strong>Uniswap V3</strong>, <strong>KyberSwap</strong>, and <strong>LI.FI</strong> — route through <code>OrdenFiRouterV3</code> with gasless <strong>EIP-2612 <code>permit()</code></strong> approvals on <strong>USDC</strong> and <strong>EURC</strong> and <strong>EIP-5792</strong> single-signature batching on compatible smart wallets. Review the quoted amount, minimum received and slippage before signing.</p>
              </div>
              <div id="send" className="scroll-mt-0">
                <h3 className={actionHeading}>Send &amp; Cross-Asset Payments on Arc</h3>
                <p>Open <strong>Send</strong>, choose the token you want to pay with (<strong>USDC</strong>, <strong>EURC</strong>, or <strong>cirBTC</strong> on Mainnet), and select what the recipient receives (<strong>USDC</strong> or <strong>EURC</strong>). Same-asset transfers execute directly via <code>OrdenFiRouter</code>; cross-asset payments automatically swap via Arc liquidity and deliver the target stablecoin directly to the recipient. EIP-5792 smart wallets batch approvals and execution into a single signature, while standard EOA wallets fall back seamlessly.</p>
              </div>
              <div id="bridge" className="scroll-mt-0">
                <h3 className={actionHeading}>Bridge between networks</h3>
                <p>Open <strong>Bridge</strong>, choose the source and destination networks, and review the route and fees. <strong>Fast Direct</strong> uses your wallet to complete the destination step. <strong>Auto-Relayer</strong> uses a relayer for that step when available. Follow the bridge progress through destination confirmation.</p>
              </div>
            </div>
          </DocsSection>

          <DocsSection id="stocks" title="Tokenized stocks & RWA">
            <p>OrdenFi provides non-custodial access to <strong>13 verified tokenized equities and RWA assets</strong> on <strong>Arc Mainnet (5042)</strong> under the Swap <strong>Stocks</strong> tab. All swaps route through <code>OrdenFiRouterV3</code> across Uniswap V3/V4, KyberSwap, and LI.FI liquidity pools with self-hosted brand icons and dynamic contract import for future listings.</p>
            <p className="rounded-lg border border-border bg-muted/40 px-3.5 py-2.5 text-xs leading-relaxed"><strong>Disclosure:</strong> OrdenFi is a non-custodial routing interface and does not issue, custody, redeem, or endorse any tokenized equity. Availability, liquidity depth, tracking accuracy, and jurisdictional eligibility depend on the respective issuers and decentralized pools. Unverified clone contracts sharing identical tickers are excluded.</p>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <caption className="mb-2 text-left font-semibold text-foreground">Verified Arc Mainnet (5042) Stock &amp; RWA tokens</caption>
                <thead>
                  <tr className="border-b border-border text-foreground">
                    <th scope="col" className="py-2 pr-3 font-medium">Ticker</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Asset</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Routes</th>
                    <th scope="col" className="py-2 font-medium">Contract</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {[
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
                  ].map(([sym, name, routes, addr]) => (
                    <tr key={sym}>
                      <th scope="row" className="py-2 pr-3 font-medium text-foreground whitespace-nowrap">{sym}</th>
                      <td className="py-2 pr-3">{name}</td>
                      <td className="py-2 pr-3 text-xs whitespace-nowrap">{routes}</td>
                      <td className="py-2 font-mono text-xs whitespace-nowrap">
                        <a href={`https://explorer.arc.io/address/${addr}`} target="_blank" rel="noreferrer" className="text-accent underline decoration-accent/45 underline-offset-4 hover:decoration-accent">
                          {addr.slice(0, 6)}…{addr.slice(-4)}
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs">Full technical specification and live liquidity notes are maintained in <code>docs/TOKENIZED-EQUITIES.md</code> in the repository.</p>
          </DocsSection>

          <DocsSection id="receive" title="Receive USDC">
            <p>Open <strong>Receive</strong> and enter the wallet address that should receive the funds. Leave the address blank to use your connected wallet. Enter the amount, check the network, then select <strong>Copy payment link</strong> or <strong>Download QR</strong>.</p>
            <p>The request includes the amount, receiving address and network. The payer reviews those details and signs in their own wallet. Links created on localhost are for local testing.</p>
          </DocsSection>

          <DocsSection id="batch-payroll" title="Batch payments">
            <p>Open <strong>Batch Payments</strong> and add up to 200 recipients. Download the CSV template, upload a UTF-8 CSV or TSV, or paste rows from a spreadsheet. Include an <code>address</code> and <code>amount</code> column. Use <code>label</code> to identify payments in the report.</p>
            <p>Append the imported rows or replace the current draft. Fix invalid amounts, addresses and duplicate recipients before reviewing the network, payment total and estimated gas. On both <strong>Arc Mainnet</strong> and <strong>Arc Testnet</strong>, OrdenFi routes batches through <code>OrdenFiDisperse</code> so you can pay up to 200 recipients in a single wallet signature (with automatic sequential fallback when needed).</p>
            <p>Use <strong>Stop after current payment</strong> to stop before the next recipient in sequential mode. Download the full results, or download only the unsent rows to import into a new batch. Check the <strong>Activity timeline</strong> before repeating a payment marked <strong>Needs review</strong>.</p>
          </DocsSection>

          <DocsSection id="kona" title="Use Kona">
            <p>Select <strong>Ask Kona</strong> to open the assistant. Describe what you want to do (for example, sending USDC, swapping tokens, or bridging) and Kona will prepare the route and trigger your wallet signature request directly when your wallet is connected, or let you review and edit the pre-filled form in the workspace.</p>
            <p>Minimizing Kona keeps your draft. When a new answer arrives, select <strong>Read reply</strong> to return to it. Kona also adapts to your active network (Arc Mainnet or Arc Testnet) and flags network mismatches or expired Mainnet quotes.</p>
          </DocsSection>

          <DocsSection id="activity" title="Track a transaction">
            <p>Open the <strong>Activity timeline</strong> below the workspace and select a transaction to see its details. Use the explorer link when a transaction hash is available.</p>
            <dl className="divide-y divide-border border-y border-border text-sm">
              <div className="grid gap-1 py-3 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-3">
                <dt className="font-semibold text-foreground">Pending</dt>
                <dd>Check the existing transaction before trying again. A submitted hash can appear before confirmation.</dd>
              </div>
              <div className="grid gap-1 py-3 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-3">
                <dt className="font-semibold text-foreground">Confirmed</dt>
                <dd>Open the receipt in Kona to copy the hash or view the transaction on its network’s explorer.</dd>
              </div>
              <div className="grid gap-1 py-3 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-3">
                <dt className="font-semibold text-foreground">Bridge needs review</dt>
                <dd>Check the last completed step. If recovery is available, open <strong>Bridge</strong> and resume the existing transfer.</dd>
              </div>
            </dl>
          </DocsSection>

          <DocsSection id="circle-arc" title="Circle & Arc stack">
            <p>OrdenFi is built natively on <strong>Arc Network</strong> (Mainnet <code>5042</code>, Testnet <code>5042002</code>) where <strong>USDC</strong> serves as the native gas token, and integrates Circle’s production stablecoin infrastructure:</p>
            <ul className="list-disc space-y-2 pl-5 marker:text-accent">
              <li><strong>Circle CCTP v2 &amp; Forwarding Service:</strong> Native cross-chain USDC burn-and-mint bridging backed by the Circle Iris Attestation API across Arc, Base, Arbitrum, Optimism, and Ethereum.</li>
              <li><strong>Circle Wallets &amp; Auto-Pilot:</strong> Supports <strong>Circle App Kit</strong>, <strong>Developer-Controlled Wallets</strong> (for policy-capped Auto-Pilot execution), <strong>User-Controlled Programmable Wallets</strong>, and <strong>Modular Wallets</strong>.</li>
              <li><strong>Circle Gateway &amp; Onramp:</strong> Unified cross-chain USDC balances and fiat-to-USDC onboarding when enabled for the active environment.</li>
              <li><strong>Circle Compliance &amp; SCP Monitoring:</strong> Address screening via Circle Compliance Engine and smart-contract event monitoring via Circle Smart Contract Platform webhooks.</li>
              <li><strong>x402 &amp; ERC-8004 Agent Economy:</strong> Pay-per-call HTTP 402 agent endpoints and on-chain agent identity verification.</li>
            </ul>
          </DocsSection>

          <DocsSection id="security" title="Security & verification">
            <ul className="list-disc space-y-2 pl-5 marker:text-accent">
              <li><strong>Non-custodial Router Design:</strong> <code>OrdenFiRouter</code> never retains user tokens or native USDC between transactions, restricts external calls (<code>bridgeCCTP</code>, <code>executeSwap</code>) to an owner-governed <code>allowedTargets</code> allowlist, resets downstream ERC-20 approvals to zero immediately after execution, and enforces <code>nonReentrant</code> across all value-moving entrypoints.</li>
              <li><strong>Transparent On-chain Attribution:</strong> Every routed send, swap, bridge, and Auto-Pilot action emits an <code>OrdenFiAction</code> event on Arc Explorer, powering real-time on-chain protocol volume tracking on <Link href="/analytics" className="font-semibold text-accent underline decoration-accent/45 underline-offset-4 hover:decoration-accent">Analytics</Link>.</li>
              <li><strong>Wallet, Session &amp; Policy Guards:</strong> Uses Sign-In With Ethereum (SIWE) nonce verification, pre-sign wallet network mismatch checks, and per-action confirmation gates with configurable Agent Vault spending limits.</li>
              <li><strong>Fail-Closed Verification &amp; Proxy Isolation:</strong> Server-side RPC receipt verification validates mined transactions and x402 replay protection; API keys and entity secrets remain strictly server-side behind rate-limited, Zod-validated proxies.</li>
            </ul>
          </DocsSection>

          <DocsSection id="contracts" title="Smart contracts">
            <p>OrdenFi deploys its core contracts on both <strong>Arc Mainnet</strong> (<code>5042</code>) and <strong>Arc Testnet</strong> (<code>5042002</code>) using Solidity <code>0.8.24</code>.</p>
            <table className="w-full text-left text-sm">
              <caption className="mb-2 text-left font-semibold text-foreground">Arc Mainnet (5042)</caption>
              <thead>
                <tr className="border-b border-border text-foreground">
                  <th scope="col" className="py-2 pr-3 font-medium">Contract</th>
                  <th scope="col" className="py-2 font-medium">Address</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                <tr>
                  <th scope="row" className="py-2 pr-3 font-medium text-foreground">OrdenFiRouter</th>
                  <td className="py-2 font-mono text-xs break-all">
                    <a href="https://explorer.arc.io/address/0x11a77a75f468e57fa8c009f54764e389b4f3fe32" target="_blank" rel="noreferrer" className="text-accent underline decoration-accent/45 underline-offset-4 hover:decoration-accent">
                      0x11a77a75f468e57fa8c009f54764e389b4f3fe32
                    </a>
                  </td>
                </tr>
                <tr>
                  <th scope="row" className="py-2 pr-3 font-medium text-foreground">OrdenFiRouterV2</th>
                  <td className="py-2 font-mono text-xs break-all">
                    <a href="https://explorer.arc.io/address/0x0123735279dbF2E327B7ac1071fB470bd72e9CA5" target="_blank" rel="noreferrer" className="text-accent underline decoration-accent/45 underline-offset-4 hover:decoration-accent">
                      0x0123735279dbF2E327B7ac1071fB470bd72e9CA5
                    </a>
                  </td>
                </tr>
                <tr>
                  <th scope="row" className="py-2 pr-3 font-medium text-foreground">OrdenFiRouterV3</th>
                  <td className="py-2 font-mono text-xs break-all">
                    <a href="https://explorer.arc.io/address/0xa207bb7c8550311a5d255eb6f78207935f2e7523" target="_blank" rel="noreferrer" className="text-accent underline decoration-accent/45 underline-offset-4 hover:decoration-accent">
                      0xa207bb7c8550311a5d255eb6f78207935f2e7523
                    </a>
                  </td>
                </tr>
                <tr>
                  <th scope="row" className="py-2 pr-3 font-medium text-foreground">OrdenFiRegistry</th>
                  <td className="py-2 font-mono text-xs break-all">
                    <a href="https://explorer.arc.io/address/0x06B16942e9bcE49b38281704eDBeE4CAE28FD884" target="_blank" rel="noreferrer" className="text-accent underline decoration-accent/45 underline-offset-4 hover:decoration-accent">
                      0x06B16942e9bcE49b38281704eDBeE4CAE28FD884
                    </a>
                  </td>
                </tr>
                <tr>
                  <th scope="row" className="py-2 pr-3 font-medium text-foreground">OrdenFiEscrow</th>
                  <td className="py-2 font-mono text-xs break-all">
                    <a href="https://explorer.arc.io/address/0x206ffcc9510E9ffF0F0262D2d7485D8Cc13f023F" target="_blank" rel="noreferrer" className="text-accent underline decoration-accent/45 underline-offset-4 hover:decoration-accent">
                      0x206ffcc9510E9ffF0F0262D2d7485D8Cc13f023F
                    </a>
                  </td>
                </tr>
                <tr>
                  <th scope="row" className="py-2 pr-3 font-medium text-foreground">OrdenFiDisperse</th>
                  <td className="py-2 font-mono text-xs break-all">
                    <a href="https://explorer.arc.io/address/0x1E24dB5F90a5BaF8e11A4736F835Dfc43dCB23a0" target="_blank" rel="noreferrer" className="text-accent underline decoration-accent/45 underline-offset-4 hover:decoration-accent">
                      0x1E24dB5F90a5BaF8e11A4736F835Dfc43dCB23a0
                    </a>
                  </td>
                </tr>
              </tbody>
            </table>
            <table className="w-full text-left text-sm">
              <caption className="mb-2 text-left font-semibold text-foreground">Base Mainnet (8453)</caption>
              <thead>
                <tr className="border-b border-border text-foreground">
                  <th scope="col" className="py-2 pr-3 font-medium">Contract</th>
                  <th scope="col" className="py-2 font-medium">Address</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                <tr>
                  <th scope="row" className="py-2 pr-3 font-medium text-foreground">OrdenFiRouter</th>
                  <td className="py-2 font-mono text-xs break-all">
                    <a href="https://basescan.org/address/0xf25757227337130fb33a70a31affd782ffa44f6d" target="_blank" rel="noreferrer" className="text-accent underline decoration-accent/45 underline-offset-4 hover:decoration-accent">
                      0xf25757227337130fb33a70a31affd782ffa44f6d
                    </a>
                  </td>
                </tr>
              </tbody>
            </table>
            <table className="w-full text-left text-sm">
              <caption className="mb-2 text-left font-semibold text-foreground">Arc Testnet (5042002)</caption>
              <thead>
                <tr className="border-b border-border text-foreground">
                  <th scope="col" className="py-2 pr-3 font-medium">Contract</th>
                  <th scope="col" className="py-2 font-medium">Address</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                <tr>
                  <th scope="row" className="py-2 pr-3 font-medium text-foreground">OrdenFiRouter</th>
                  <td className="py-2 font-mono text-xs break-all">
                    <a href="https://explorer.arc.io/address/0x11a77a75f468e57fa8c009f54764e389b4f3fe32" target="_blank" rel="noreferrer" className="text-accent underline decoration-accent/45 underline-offset-4 hover:decoration-accent">
                      0x11a77a75f468e57fa8c009f54764e389b4f3fe32
                    </a>
                  </td>
                </tr>
                <tr>
                  <th scope="row" className="py-2 pr-3 font-medium text-foreground">OrdenFiRegistry</th>
                  <td className="py-2 font-mono text-xs break-all">
                    <a href="https://testnet.arcscan.app/address/0x883e5b891e552faCB0cf6cfa23BD9B7953FaDea4" target="_blank" rel="noreferrer" className="text-accent underline decoration-accent/45 underline-offset-4 hover:decoration-accent">
                      0x883e5b891e552faCB0cf6cfa23BD9B7953FaDea4
                    </a>
                  </td>
                </tr>
                <tr>
                  <th scope="row" className="py-2 pr-3 font-medium text-foreground">OrdenFiEscrow</th>
                  <td className="py-2 font-mono text-xs break-all">
                    <a href="https://testnet.arcscan.app/address/0x3c3E16f6E30f9Df54d9A78e74446cEda2919FB2c" target="_blank" rel="noreferrer" className="text-accent underline decoration-accent/45 underline-offset-4 hover:decoration-accent">
                      0x3c3E16f6E30f9Df54d9A78e74446cEda2919FB2c
                    </a>
                  </td>
                </tr>
                <tr>
                  <th scope="row" className="py-2 pr-3 font-medium text-foreground">OrdenFiDisperse</th>
                  <td className="py-2 font-mono text-xs break-all">
                    <a href="https://testnet.arcscan.app/address/0x37d42057D6914fC7eA231DD1F47A3A51314d8688" target="_blank" rel="noreferrer" className="text-accent underline decoration-accent/45 underline-offset-4 hover:decoration-accent">
                      0x37d42057D6914fC7eA231DD1F47A3A51314d8688
                    </a>
                  </td>
                </tr>
              </tbody>
            </table>
          </DocsSection>

          <DocsSection id="changelog" title="Version history">
            <p>Full release log of OrdenFi protocol upgrades, smart contract versions, routing improvements, and security updates on Arc Mainnet (<code>5042</code>).</p>
            <div className="space-y-4">
              {[
                {
                  version: "v3.1",
                  date: "Dec 21, 2026",
                  badge: "Latest",
                  title: "Official Partner API & Real-Time Analytics Accuracy",
                  items: [
                    "Upgraded KyberSwap to the authenticated partner gateway (api.kyberswap.com/swap/arc/api/v1) using x-api-key and dropping x-client-id per KyberSwap team standards.",
                    "Added SwapExecutedV2.grossOut decoding across RPC, Explorer, and write-through indexing so non-USDC-input swaps (EURC → USDC, Stock → USDC) count accurately in USD volume.",
                    "Disabled stale CDN caching on /api/analytics/protocol-volume (private, no-cache, no-store, max-age=0) for instant live updates.",
                    "DefiLlama dimension-adapters PR #12258 merged — officially tracking OrdenFiRouter V1, V2, and V3 volume, fees, and revenue on Arc.",
                  ],
                },
                {
                  version: "v3.0",
                  date: "Dec 20, 2026",
                  badge: "Major",
                  title: "OrdenFiRouterV3, 13 Tokenized Stocks & Gasless Permits",
                  items: [
                    "Deployed and verified OrdenFiRouterV3 (0xa207…7523) on Arc Mainnet with unified execution across Uniswap V3/V4, KyberSwap, and LI.FI.",
                    "Enabled gasless EIP-2612 permit() approvals on USDC and EURC swaps to eliminate separate on-chain approve transactions and gas fees.",
                    "Added 13 verified tokenized stock & RWA assets (CRCL, CRCLon, NVDA, TSLA, AAPL, SPY, SPCX, HIMS, GME, AMC, SNAP, ASTOCK, ASPAD) with All | Stable | Stocks | Crypto filter tabs and self-hosted icons.",
                    "Unlocked all verified Arc Mainnet tokens and custom 0x ERC-20 import with portal-rendered dropdowns (zero clipping).",
                    "Hardened Arc gas handling with dynamic eth_gasPrice headroom (25 Gwei floor + maxPriorityFeePerGas) and pre-flight eth_call simulation.",
                    "Expanded Circle CCTP v2 & CCTPx multi-asset bridging to include HyperEVM and World Chain.",
                  ],
                },
                {
                  version: "v2.0",
                  date: "Dec 18–19, 2026",
                  badge: "Router V2",
                  title: "OrdenFiRouterV2, KyberSwap & 1-Sign Cap",
                  items: [
                    "Deployed and verified OrdenFiRouterV2 (0x0123…9CA5) with executeSwapV2, partner integrator fee splitting, and Developer Swap API v1.",
                    "Integrated KyberSwap Aggregator routing on Arc Mainnet alongside Uniswap and LI.FI.",
                    "Added bounded 1,000-unit reusable stablecoin approval policy to cut repeat EOA signatures and gas fees.",
                    "Standardized exact RPC, EIP-1193, and API error extraction across all panels via formatErrorMessage.",
                    "Added SSR hydration and persistent secondary transaction indexing for faster Analytics loading.",
                  ],
                },
                {
                  version: "v1.5",
                  date: "Dec 13–15, 2026",
                  badge: "UX & Security",
                  title: "EIP-5792 Single-Signature Batching & Cross-Asset Pay",
                  items: [
                    "Added EIP-5792 wallet_sendCalls single-signature approve + execute batching with seamless EOA fallback.",
                    "Launched Cross-Asset Payments on Arc in Send and Kona AI (pay with USDC, EURC, or cirBTC and deliver USDC or EURC).",
                    "Enforced Arc 20 Gwei minimum base-fee floor, added sitemap.xml, and published the Post-Quantum readiness roadmap.",
                    "Persisted protocol volume checkpoints in PostgreSQL with parallel RPC catch-up scanning.",
                  ],
                },
                {
                  version: "v1.2",
                  date: "Dec 6–11, 2026",
                  badge: "Expansion",
                  title: "Base Router, Escrow, Batch Payroll & Live Analytics",
                  items: [
                    "Deployed OrdenFiRouter on Base Mainnet (0xf257…4f6d) to power Base → Arc CCTP v2 bridges.",
                    "Launched on-chain OrdenFiEscrow milestone workflows and OrdenFiDisperse batch payroll (up to 200 recipients in 1 signature).",
                    "Added adaptive Circle Iris attestation polling and dynamic eth_estimateGas + 15% buffer across transactions.",
                    "Hardened API routes with SIWE session verification, owner checks, fail-closed webhook signatures, and rate limiting.",
                  ],
                },
                {
                  version: "v1.0",
                  date: "Dec 1–5, 2026",
                  badge: "Launch",
                  title: "Arc Mainnet Launch & OrdenFiRouter V1",
                  items: [
                    "Deployed OrdenFiRouter V1 (0x11a7…fE32) on Arc Mainnet with non-custodial allowedTargets allowlist and OrdenFiAction events.",
                    "Integrated LI.FI Aggregator (42+ Arc tokens), Uniswap V3 + Permit2 (PERMIT2_PERMIT), and Circle CCTP v2 auto-relayer.",
                    "Integrated Circle Compliance Engine screening, SCP webhook monitoring, and RFC 9116 security.txt.",
                    "Launched multi-chain Circle Auto-Pilot Vault derivation and Kona AI copilot with live execution step streaming.",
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

          <DocsSection id="more" title="More tools">
            <ul className="space-y-2">
              <li><strong>Buy USDC</strong> opens the onramp when it is available.</li>
              <li><strong>Route Risk Analysis</strong> shows a local estimate based on the amount and networks.</li>
              <li><strong>Unified Balance</strong> shows USDC managed through Circle Gateway on supported networks.</li>
            </ul>
            <p>Open <Link href="/analytics" className="font-semibold text-accent underline decoration-accent/45 underline-offset-4 hover:decoration-accent">Analytics</Link> from the main navigation to review balances and transaction activity.</p>
          </DocsSection>
        </article>
      </div>
    </div>
  );
}
