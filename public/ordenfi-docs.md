# OrdenFi — Complete Documentation (Markdown Edition)

> Single-file complete documentation for developers, partners, reviewers, and AI agents.
> Live App: https://ordenfi.xyz · Docs: https://ordenfi.xyz/docs · Analytics: https://ordenfi.xyz/analytics · AI Index: https://ordenfi.xyz/llms.txt

---

## 1. Overview
OrdenFi is a non-custodial multi-engine DEX aggregator, tokenized equities gateway, cross-chain bridge, batch payroll & escrow workspace, and AI DeFi operator built natively on **Arc Mainnet (`5042`)** and **Base Mainnet (`8453`)**.

## 2. Network Setup

| Network | Chain ID | RPC URL | Gas Token | Block Explorer |
| :--- | :---: | :--- | :--- | :--- |
| **Arc Mainnet** | `5042` | `https://rpc.mainnet.arc.io` | USDC (18-dec native / 6-dec ERC-20) | `https://explorer.arc.io` |
| **Arc Testnet** | `5042002` | `https://rpc.testnet.arc.network` | USDC | `https://testnet.arcscan.app` |
| **Base Mainnet** | `8453` | `https://mainnet.base.org` | ETH | `https://basescan.org` |

## 3. Core Capabilities
- **Unified Swaps (`OrdenFiRouterV3`):** Routes **Uniswap V3/V4**, **KyberSwap** (authenticated partner API), and **LI.FI** through `0xa207bb7c8550311a5d255eb6f78207935f2e7523`.
- **Gasless Approvals:** EIP-2612 `permit()` on USDC & EURC swaps (eliminates separate on-chain `approve` tx and gas on EOAs) + EIP-5792 single-signature batching on compatible smart wallets.
- **13 Verified Tokenized Stocks & RWAs (Arc Mainnet `5042`):** `CRCL`, `CRCLon`, `NVDA`, `TSLA`, `AAPL`, `SPY`, `SPCX`, `HIMS`, `GME`, `AMC`, `SNAP`, `ASTOCK`, `ASPAD`.
- **Send & Cross-Asset Pay:** Native USDC, EURC, and cross-asset payments via `OrdenFiRouter`.
- **Batch Payments (`OrdenFiDisperse`):** Up to 200 recipients in 1 wallet signature.
- **Milestone Escrow (`OrdenFiEscrow`):** On-chain USDC/EURC task escrow with dispute arbitration.
- **Bridging (Circle CCTP v2 + CCTPx + LI.FI):** Native USDC burn-and-mint across Arc, Base, Ethereum, Arbitrum, Optimism, Avalanche, HyperEVM, World Chain, and Sui.
- **Kona AI & Auto-Pilot Vaults:** Natural-language execution with policy-capped Circle Developer-Controlled sub-wallets.
- **DefiLlama Verified:** `DefiLlama/dimension-adapters` PR #12258 merged (`V1`, `V2`, `V3` volume, fees & revenue).

## 4. Fee Structure
- **Arc Network Gas:** ~$0.005–$0.02 paid in USDC (dynamic `eth_gasPrice` with 25 Gwei floor & priority fee).
- **EIP-2612 `permit()`:** **$0 (Gasless)** signature on USDC & EURC inputs.
- **Protocol / Partner Fee (`OrdenFiRouterV3`):** Configurable up to 1%, emitted transparently via `SwapExecutedV2`.
- **Bridge Fees:** Displayed upfront before signing (CCTP v2 Fast Transfer / relayer / LI.FI route fees).

## 5. Smart Contracts

### Arc Mainnet (`5042`)
- **OrdenFiRouterV3 (Current):** `0xa207bb7c8550311a5d255eb6f78207935f2e7523`
- **OrdenFiRouterV2 (Previous):** `0x0123735279dbF2E327B7ac1071fB470bd72e9CA5`
- **OrdenFiRouter V1 (Legacy):** `0x11a77a75f468e57fa8c009f54764e389b4f3fe32`
- **OrdenFiRegistry:** `0x06B16942e9bcE49b38281704eDBeE4CAE28FD884`
- **OrdenFiEscrow:** `0x206ffcc9510E9ffF0F0262D2d7485D8Cc13f023F`
- **OrdenFiDisperse:** `0x1E24dB5F90a5BaF8e11A4736F835Dfc43dCB23a0`

### Base Mainnet (`8453`)
- **OrdenFiRouter:** `0xf25757227337130fb33a70a31affd782ffa44f6d`

### Arc Testnet (`5042002`)
- **OrdenFiRegistry:** `0x883e5b891e552faCB0cf6cfa23BD9B7953FaDea4`
- **OrdenFiEscrow:** `0x3c3E16f6E30f9Df54d9A78e74446cEda2919FB2c`
- **OrdenFiDisperse:** `0x37d42057D6914fC7eA231DD1F47A3A51314d8688`

## 6. Verified Tokenized Stocks & RWAs (Arc Mainnet `5042`, 18 Decimals)
| Ticker | Asset Name | Contract |
| :--- | :--- | :--- |
| CRCL | Circle Internet Group • Arc Token | `0x2ba0f44BDfC17FbA30edA9cdBeCB908cA45B043B` |
| CRCLon | Circle Internet Group (Ondo Tokenized) | `0x543f1e0fca332eb3a5f668207a2f54934c1e2296` |
| NVDA | NVIDIA • Arc Token | `0x6505506540dc99f7366316b10e9cf1a584cbd42a` |
| TSLA | Tesla • Arc Token | `0x4d1efa7f5629f89fbdd7950b5ef73403a350ad59` |
| AAPL | Apple • Arc Token | `0xac7896a01a4efd2a647fb1c94a6f1ffef8901488` |
| SPY | SPDR S&P 500 ETF Trust • Arc Token | `0x0c3282e55885bb1e8341f8c36da7b16e4f559993` |
| SPCX | Space Exploration Technologies • Arc Token | `0xe0e0f32b188198dd6bc49f7091fe6b52aef9f20f` |
| HIMS | Hims & Hers Health • Arc Token | `0x3b26421eb41f42119b021eadfbe3ff687ff7ebd8` |
| GME | GameStop • Arc Token | `0x41b386e03928c70d635606c210717c19dcfc984d` |
| AMC | AMC Entertainment • Arc Token | `0x0056ed10ea5a504a2cc9bec93aa5fa8258bba0c7` |
| SNAP | Snap • Arc Token | `0x58e3e461d32ef2ea48270bd8d9ac80c3062428f5` |
| ASTOCK | ArcStocks | `0x4C9b47Dbd5933aa4574B2c27F82419E4DBBD0222` |
| ASPAD | ArcStockpad | `0x3dd6db0f20d747e1274839cdd6724cc5df1fb813` |

*Disclosure: OrdenFi is a non-custodial routing interface and does not issue, custody, redeem, or endorse any tokenized equity.*

## 7. Developer API Endpoints
- `GET  /api/kyberswap/route?tokenIn=&tokenOut=&amountIn=` — Arc Mainnet quote (`x-api-key` authenticated server-side)
- `POST /api/kyberswap/route` — Build swap calldata for `OrdenFiRouterV3`
- `GET  /api/kybercross?action=networks|providers|status` — KyberCross cross-chain discovery & status
- `POST /api/kybercross` — KyberCross `quote`, `build`, `quote-and-build`
- `POST /api/v1/swap/quote` — Unified Developer Swap Quote API v1
- `GET  /api/analytics/protocol-volume` — Live Arc protocol volume (`V1`, `V2`, `V3`, `no-store`)
- `GET  /api/lifi/tokens?chains=5042` — Enriched Arc Mainnet token & logo feed

## 8. Version History (`V1` → `V2` → `V3`)
- **V3 (`OrdenFiRouterV3`, Dec 20–21, 2026):** Unified Uniswap V3/V4 + KyberSwap Partner API + LI.FI routing, EIP-2612 gasless `permit()`, 13 Tokenized Stocks & RWAs, `SwapExecutedV2.grossOut` analytics accuracy, DefiLlama PR #12258 merged, KyberCross API proxy, HyperEVM & World Chain CCTP v2, and rebuilt `/docs` + `/llms.txt` + `/ordenfi-docs.md`.
- **V2 (`OrdenFiRouterV2`, Dec 18–19, 2026):** `executeSwapV2`, partner fee splitting, Developer Swap API v1, KyberSwap integration, 1,000-unit bounded approval cap, exact error extraction.
- **V1 (`OrdenFiRouter V1`, Dec 1–15, 2026):** Arc & Base launch, LI.FI + Uniswap V3 + Permit2, Circle CCTP v2 auto-relayer, EIP-5792 batching, Cross-Asset Pay, `OrdenFiEscrow`, `OrdenFiDisperse`, live Analytics, SIWE & security hardening, Auto-Pilot Vaults & Kona AI.

## 9. Glossary
- **EIP-2612 `permit()`:** Gasless off-chain signature approving ERC-20 spending inside the swap transaction itself.
- **EIP-5792 (`wallet_sendCalls`):** Bundles `approve + execute` into one wallet confirmation on compatible smart wallets.
- **Permit2:** Uniswap's universal signature-based allowance contract (`0x0000…8BA3`).
- **CCTP v2:** Circle's Cross-Chain Transfer Protocol burning native USDC on the source chain and minting on the destination chain.
- **Tokenized Equity / RWA:** On-chain ERC-20 representation of real-world equities or ETFs.
- **`SwapExecutedV2`:** OrdenFiRouter V2/V3 event recording `tokenIn`, `tokenOut`, `amountIn`, `grossOut`, `protocolFee`, and `partnerFee`.
