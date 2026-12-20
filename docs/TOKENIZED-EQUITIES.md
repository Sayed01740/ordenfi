# Tokenized Equities & RWA Assets on Arc Mainnet

OrdenFi provides non-custodial, multi-engine access to verified tokenized stocks and real-world assets (RWAs) on **Arc Mainnet (`5042`)**, settling in sub-second finality with USDC-denominated gas and unified routing through **`OrdenFiRouterV3`**.

> **Important Disclosure:** OrdenFi is a non-custodial routing interface and **does not issue, custody, redeem, or endorse** any tokenized equity or stock-linked token listed below. Smart contract availability, liquidity depth, tracking accuracy, and jurisdictional eligibility are governed by the respective token issuers and decentralized liquidity pools. Always verify contract addresses before trading.

---

## Verified Asset Registry (Arc Mainnet `5042`)

All assets below have been verified on-chain (`symbol()`, `name()`, `decimals()`) and tested against live quotes on **Uniswap**, **KyberSwap**, and **LI.FI**. Unverified clone contracts sharing identical tickers are excluded.

| Ticker | Asset Name | Category | Contract Address | Decimals | Uniswap | KyberSwap | LI.FI |
| :--- | :--- | :--- | :--- | :---: | :---: | :---: | :---: |
| **CRCL** | Circle Internet Group • Arc Token | Equity Token | `0x2ba0f44BDfC17FbA30edA9cdBeCB908cA45B043B` | 18 | ✅ V2/V3 | ✅ V4 | ✅ Fly |
| **CRCLon** | Circle Internet Group (Ondo Tokenized) | Ondo Tokenized | `0x543f1e0fca332eb3a5f668207a2f54934c1e2296` | 18 | — | ✅ V4 | ✅ Fly |
| **NVDA** | NVIDIA • Arc Token | Equity Token | `0x6505506540dc99f7366316b10e9cf1a584cbd42a` | 18 | ✅ V2/V3 | ✅ V3 | ✅ Fly |
| **TSLA** | Tesla • Arc Token | Equity Token | `0x4d1efa7f5629f89fbdd7950b5ef73403a350ad59` | 18 | ✅ V2/V3 | ✅ V3 | ✅ Fly |
| **AAPL** | Apple • Arc Token | Equity Token | `0xac7896a01a4efd2a647fb1c94a6f1ffef8901488` | 18 | ✅ V2/V3 | ✅ V3 | ✅ Fly |
| **SPY** | SPDR S&P 500 ETF Trust • Arc Token | ETF Token | `0x0c3282e55885bb1e8341f8c36da7b16e4f559993` | 18 | ✅ V2/V3 | ✅ V3 | ✅ Fly |
| **SPCX** | Space Exploration Technologies Corp. • Arc Token | Equity Token | `0xe0e0f32b188198dd6bc49f7091fe6b52aef9f20f` | 18 | ✅ V2/V3 | ✅ V3 | ✅ Fly |
| **HIMS** | Hims & Hers Health • Arc Token | Equity Token | `0x3b26421eb41f42119b021eadfbe3ff687ff7ebd8` | 18 | ✅ V2/V3 | ✅ V3 | ✅ Fly |
| **GME** | GameStop • Arc Token | Equity Token | `0x41b386e03928c70d635606c210717c19dcfc984d` | 18 | ✅ V2/V3 | ✅ V3 | ✅ Fly |
| **AMC** | AMC Entertainment • Arc Token | Equity Token | `0x0056ed10ea5a504a2cc9bec93aa5fa8258bba0c7` | 18 | ✅ V2/V3 | ✅ V3 | ✅ Fly |
| **SNAP** | Snap • Arc Token | Equity Token | `0x58e3e461d32ef2ea48270bd8d9ac80c3062428f5` | 18 | ✅ V2/V3 | ✅ V3 | ✅ Fly |
| **ASTOCK** | ArcStocks | Ecosystem RWA | `0x4C9b47Dbd5933aa4574B2c27F82419E4DBBD0222` | 18 | ✅ V2/V3 | ✅ V4 | ✅ Fly |
| **ASPAD** | ArcStockpad | Ecosystem RWA | `0x3dd6db0f20d747e1274839cdd6724cc5df1fb813` | 18 | — | ✅ V4-fee | ✅ Naos |

*Note on Uniswap V4-only assets (`CRCLon`, `ASPAD`): OrdenFi automatically routes these through KyberSwap V4 pools or LI.FI via `OrdenFiRouterV3`, so users never hit a dead quote regardless of the selected engine.*

---

## Routing & Execution Architecture

Every swap mode in OrdenFi prioritizes execution through **`OrdenFiRouterV3`** (`0xa207bb7c8550311a5d255eb6f78207935f2e7523`):

```mermaid
flowchart LR
  User["User Wallet"] --> SwapUI["OrdenFi Swap UI (Stocks Tab)"]
  SwapUI -->|"Uniswap Mode"| UniTier["Tier 1: unitflow-v3 → OrdenFiRouterV3\nTier 2: All Arc Pools → OrdenFiRouterV3\nTier 3: Universal Router Fallback"]
  SwapUI -->|"KyberSwap Mode"| Kyber["KyberSwap Aggregator → OrdenFiRouterV3"]
  SwapUI -->|"LI.FI Mode"| LiFi["LI.FI Aggregator → OrdenFiRouterV3"]
  UniTier --> Router["OrdenFiRouterV3\n(EIP-2612 Permit + EIP-5792 Batch)"]
  Kyber --> Router
  LiFi --> Router
  Router --> Pools["Uniswap V3 / V4 / Arc DEX Pools"]
```

### Key Technical Safeguards
- **Gasless Approvals:** When selling `USDC` or `EURC` into a stock token via `OrdenFiRouterV3`, OrdenFi uses **EIP-2612 `permit()`** where supported (eliminating a separate on-chain `approve` transaction and gas fee), with automatic fallback to **EIP-5792** single-signature batching or dynamic gas-buffered approvals.
- **Anti-Spoofing Curation:** Only verified contract addresses are registered in [`src/lib/dapp/tokens.ts`](../src/lib/dapp/tokens.ts). Duplicate/meme deployments matching stock tickers are excluded.
- **Self-Hosted Brand Assets:** Verified logos for all 13 stock/RWA tokens are hosted locally under `public/tokens/` to prevent broken images, CORS failures, or third-party CDN mismatches.
- **Dynamic Token Resolution:** LI.FI, KyberSwap, and Uniswap swap handlers fall back to the verified local registry when a token is not yet indexed in an aggregator's default token list.

---

## How Users Access Stock Tokens

1. Open [ordenfi.xyz](https://ordenfi.xyz) and connect a wallet on **Arc Mainnet (`5042`)**.
2. Open the **Swap** token selector and select the **`Stocks`** tab (filterable across **`All` | `Stable` | `Stocks` | `Crypto`**).
3. Choose any verified asset marked with the **`Stock`** badge and swap against `USDC`, `EURC`, or any supported Arc token.
4. For newly deployed tokenized equities not yet listed (e.g., future `xStocks` deployments on Arc), users can paste the verified `0x` contract address directly into the token search bar to load on-chain metadata dynamically.
