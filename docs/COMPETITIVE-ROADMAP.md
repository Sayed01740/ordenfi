# OrdenFi Competitive Roadmap & Idea Memory

> Distilled from a full A-to-Z audit of **`docs.achswap.app`** (`llms.txt`, 44 pages) on Dec 21, 2026.
> Purpose: Track high-leverage features we can ship next to keep OrdenFi ahead on **Arc Mainnet (`5042`)** and **Base (`8453`)**.

---

## Where OrdenFi Already Leads AchSwap
- **13 Verified Tokenized Stocks & RWAs** (`Stocks` tab, self-hosted logos, anti-spoof curation).
- **Circle-Native Suite:** CCTP v2 + CCTPx (incl. HyperEVM, World Chain, Sui), Auto-Pilot Developer-Controlled Vaults, Fiat Onramp, Unified Balance, Circle Compliance Engine.
- **Business & Treasury Tools:** `OrdenFiDisperse` (200-recipient batch payroll), `OrdenFiEscrow` (milestone escrow & arbitration), Cross-Asset Payments, Payment Links/QR.
- **Kona AI Copilot:** Natural-language execution directly inside the workspace.

---

## High-Impact Ideas to Build Next (Prioritized)

### P0 — Quick Wins (1–2 days each)
1. **Live System Status Page (`/status` + `/api/status`):**
   - Monitor live Arc RPC latency, Base RPC latency, KyberSwap Partner API, KyberCross, LI.FI, Uniswap, and Circle Iris attestation health.
   - Public JSON endpoint (`/api/status`) for reviewers, partners, and uptime monitors.
2. **Explore Tokens Page (`/explore`):**
   - Dedicated token discovery table for Arc Mainnet (all 13 Tokenized Stocks + top Arc pools) showing live quote price in USDC, 1-click **"Swap"** deep-link, contract address copy, and `Stock` / `Stable` / `Crypto` filters.
3. **Full Base Mainnet (`8453`) Swap Expansion:**
   - OrdenFi already has `OrdenFiRouter` on Base for CCTP bridges. Enabling full swaps + KyberCross on Base makes OrdenFi a unified **Arc + Base** aggregator.

### P1 — Major Differentiators (3–7 days each)
4. **Zero-Gas Sponsored Swaps (Relayed Execution):**
   - Inspired by AchSwap's `SponsoredExecutorV5`: let users with `$0` native USDC gas sign an exact-amount EIP-2612 / Permit2 signature; OrdenFi's relayer pays Arc gas and deducts a tiny dynamic fee from output tokens.
5. **Non-Custodial Limit Orders (with Kona AI):**
   - Zero-lockup off-chain signed orders (`$0` gas to place, permissionless keeper fill).
   - **Unique OrdenFi twist:** `"Kona, buy 100 USDC of NVDA when it drops 5%"` — AI + Tokenized Stock Limit Orders!
6. **Public Developer Portal + Self-Serve API Keys (`/developers`):**
   - Interactive playground for `/api/v1/swap/quote`, `/api/kyberswap/route`, and `/api/kybercross` with instant partner fee split (`partner_fee_bps`) configuration.

### P2 — Ecosystem Growth
7. **Hosted MCP Server for AI Agents:**
   - Expose OrdenFi's quotes, 13 tokenized stocks, and `/ordenfi-docs.md` directly to Claude, Cursor, and autonomous agents (paired with `x402` pay-per-call endpoints).
8. **Brand Guidelines Page (`/brand`):**
   - Downloadable SVG/PNG OrdenFi logos, color palette, and co-marketing assets for partners (KyberSwap, LI.FI, Circle, DefiLlama).
