# OrdenFi — Smart Contract & Protocol Version History (Team Reference)

> **Purpose:** Internal & partner-facing release summary organized strictly by deployed **Smart Contract versions (`V1` → `V2` → `V3`)** on **Arc Mainnet (`5042`)**.
> **Live App:** https://ordenfi.xyz · **Docs:** https://ordenfi.xyz/docs · **Analytics:** https://ordenfi.xyz/analytics · **DefiLlama:** https://defillama.com/protocol/ordenfi

---

## Quick Comparison (`V1` vs `V2` vs `V3`)

| Feature | V1 (`OrdenFiRouter`) | V2 (`OrdenFiRouterV2`) | V3 (`OrdenFiRouterV3`) — **Current** |
| :--- | :--- | :--- | :--- |
| **Arc Mainnet Contract** | `0x11a77a75f468e57fa8c009f54764e389b4f3fe32` | `0x0123735279dbF2E327B7ac1071fB470bd72e9CA5` | `0xa207bb7c8550311a5d255eb6f78207935f2e7523` |
| **Release Window** | Dec 1–15, 2026 | Dec 18–19, 2026 | Dec 20–21, 2026 |
| **Status** | Legacy (Base & Arc history) | Previous | **Active / Production** |
| **Primary Swap Engines** | LI.FI, Uniswap V3 (direct Permit2) | LI.FI, KyberSwap, Uniswap V3 | **Uniswap V3/V4, KyberSwap (Partner API), LI.FI — all unified** |
| **Gasless Approval (`permit()`)** | No (Permit2 / approve) | Bounded 1,000-unit cap | **Yes — EIP-2612 `permit()` on USDC & EURC** |
| **EIP-5792 Batching** | Yes (`wallet_sendCalls`) | Yes | Yes |
| **Partner Fee Splitting** | No | Yes (`executeSwapV2`) | Yes (`executeSwapV3`) |
| **Tokenized Stocks & RWAs** | No | No | **Yes — 13 verified Arc assets (`Stocks` tab)** |
| **DefiLlama Tracking** | PR #11793 | PR #12169 | **PR #12258 (MERGED & LIVE)** |
| **Analytics Event Decoding** | `OrdenFiAction` only | `OrdenFiAction` | **`OrdenFiAction` + `SwapExecutedV2.grossOut`** |

---

## V3 — `OrdenFiRouterV3` (Current · Dec 20–21, 2026)

**Contract:** [`0xa207bb7c8550311a5d255eb6f78207935f2e7523`](https://explorer.arc.io/address/0xa207bb7c8550311a5d255eb6f78207935f2e7523)

### What Shipped
- **Unified Multi-Engine Routing:** Uniswap V3/V4 (`unitflow-v3` with fallback to all Arc DEX pools and Universal Router), KyberSwap, and LI.FI all execute through `OrdenFiRouterV3`.
- **Gasless EIP-2612 `permit()`:** Eliminates separate on-chain `approve` transactions and gas fees when swapping `USDC` or `EURC` on EOA wallets.
- **13 Verified Tokenized Stocks & RWAs (`Stocks` Tab):** `CRCL`, `CRCLon`, `NVDA`, `TSLA`, `AAPL`, `SPY`, `SPCX`, `HIMS`, `GME`, `AMC`, `SNAP`, `ASTOCK`, `ASPAD` — on-chain verified (`18 decimals`), anti-spoof curated (clone tickers excluded), with self-hosted brand icons under `public/tokens/`.
- **KyberSwap Official Partner API:** Upgraded to `https://api.kyberswap.com/swap/arc/api/v1` using server-side `x-api-key` (dropped `x-client-id` per KyberSwap team standard); full quote + build verified live.
- **Real-Time Analytics Accuracy:** Added `SwapExecutedV2.grossOut` decoding across RPC, Explorer, and write-through ingestion so `EURC → USDC` and `Stock → USDC` swaps count accurately in USD volume; disabled stale CDN caching (`private, no-cache, no-store, max-age=0`).
- **DefiLlama PR #12258 Merged:** Official live tracking of `V1`, `V2`, and `V3` volume, fees, and revenue on Arc.
- **Gas & UX Hardening:** Dynamic `eth_gasPrice` headroom with **25 Gwei floor + `maxPriorityFeePerGas`**, portal-based searchable token dropdown (zero clipping), custom `0x` ERC-20 import, and **HyperEVM / World Chain** added to Circle CCTP v2 / CCTPx bridging.
- **Docs Overhaul:** Upgraded `https://ordenfi.xyz/docs` (search bar, grouped sidebar, 1-click copy buttons, API reference, fee table, FAQ) and published AI-readable `https://ordenfi.xyz/llms.txt`.

---

## V2 — `OrdenFiRouterV2` (Previous · Dec 18–19, 2026)

**Contract:** [`0x0123735279dbF2E327B7ac1071fB470bd72e9CA5`](https://explorer.arc.io/address/0x0123735279dbF2E327B7ac1071fB470bd72e9CA5)

### What Shipped
- Deployed and verified `OrdenFiRouterV2` with `executeSwapV2`, partner integrator fee splitting, and `SwapExecutedV2` events.
- Added **Developer Swap API v1** (`/api/v1/swap/quote`).
- Integrated **KyberSwap Aggregator** on Arc Mainnet alongside Uniswap and LI.FI.
- Introduced bounded **1,000-unit reusable stablecoin approval** to reduce repeat wallet signatures and gas fees.
- Standardized exact RPC / EIP-1193 / API error messages across all panels via `formatErrorMessage`.
- Added SSR hydration and persistent secondary transaction indexing for faster Analytics loading.

---

## V1 — `OrdenFiRouter V1` (Foundation · Dec 1–15, 2026)

**Arc Mainnet Contract:** [`0x11a77a75f468e57fa8c009f54764e389b4f3fe32`](https://explorer.arc.io/address/0x11a77a75f468e57fa8c009f54764e389b4f3fe32)
**Base Mainnet Contract:** [`0xf25757227337130fb33a70a31affd782ffa44f6d`](https://basescan.org/address/0xf25757227337130fb33a70a31affd782ffa44f6d)

### What Shipped
- Launched **OrdenFiRouter V1** on Arc Mainnet & Base Mainnet with non-custodial `allowedTargets` allowlist and `OrdenFiAction` attribution events.
- Integrated **LI.FI Aggregator** (42+ Arc tokens), **Uniswap V3 + Permit2** (`PERMIT2_PERMIT`), and **Circle CCTP v2** auto-relayer with adaptive Iris attestation polling.
- Launched **EIP-5792** single-signature `approve + execute` batching with automatic EOA fallback.
- Shipped **Cross-Asset Arc Payments** (pay with `USDC / EURC / cirBTC`, deliver `USDC / EURC`) in Send and Kona AI.
- Deployed **`OrdenFiEscrow`** (`0x206f…023F`) milestone escrow and **`OrdenFiDisperse`** (`0x1E24…3a0`) batch payroll (up to 200 recipients in 1 signature).
- Launched live **Analytics** with PostgreSQL volume checkpoints, dynamic `eth_estimateGas + 15%` buffer, and Arc 20 Gwei minimum base-fee floor.
- Hardened security with Circle Compliance Engine screening, SCP webhooks, SIWE session guards, fail-closed webhook signatures, rate limiting, RFC 9116 `security.txt`, and Post-Quantum readiness roadmap.
- Launched multi-chain **Circle Auto-Pilot Vaults** and **Kona AI** copilot with live execution step streaming.

---

## Companion Contracts (Arc Mainnet `5042`)

| Contract | Address | Purpose |
| :--- | :--- | :--- |
| **OrdenFiRegistry** | `0x06B16942e9bcE49b38281704eDBeE4CAE28FD884` | ERC-8004 agent identity registry |
| **OrdenFiEscrow** | `0x206ffcc9510E9ffF0F0262D2d7485D8Cc13f023F` | Milestone escrow & dispute arbitration |
| **OrdenFiDisperse** | `0x1E24dB5F90a5BaF8e11A4736F835Dfc43dCB23a0` | Batch payments (up to 200 recipients) |
