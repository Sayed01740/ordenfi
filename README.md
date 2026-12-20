# OrdenFi

Your stablecoins on Arc, all in one flow. Live on **Arc Mainnet** (`5042`) and **Arc Testnet** (`5042002`): native USDC bridging with Circle CCTP v2 + Forwarding Service, cross-chain & same-chain routing via LI.FI (42+ Arc tokens), Unified Balance & Fiat Onramp via Circle App Kit, Uniswap V3 + Permit2 & ApexiSwap swaps, single-signature batch payments, on-chain escrow, and **Kona AI** with policy-capped **Circle Developer-Controlled Auto-Pilot Vaults**.

**App:** [ordenfi.xyz](https://ordenfi.xyz) · **Docs:** [ordenfi.xyz/docs](https://ordenfi.xyz/docs) · **Mainnet Explorer:** [explorer.arc.io](https://explorer.arc.io) · **Testnet Explorer:** [testnet.arcscan.app](https://testnet.arcscan.app) · **Repo:** [github.com/Sayed01740/ordenfi](https://github.com/Sayed01740/ordenfi)

| | |
|---|---|
| **Circle Developer-Controlled Vaults** | 1-click **Auto-Pilot Vault** powered by `@circle-fin/developer-controlled-wallets` across Arc, Base, Arbitrum, Optimism, and Ethereum (`deriveWallet`), linked to your primary wallet for cross-device auto-recovery and policy-capped execution |
| **Circle CCTP v2 + Iris** | Native USDC burn-and-mint across Arc, Ethereum, Arbitrum, Base, Optimism, and Avalanche with Circle Iris attestation tracking, Forwarding Service (automatic destination mint), and background recovery without double-burning |
| **Circle App Kit: Unified Balance & Onramp** | Cross-chain USDC Unified Balance management and server-minted **Buy USDC** Fiat Onramp sessions (`@circle-fin/app-kit`) |
| **Circle User-Controlled Wallets** | Email OTP & PIN wallet sign-in (`@circle-fin/w3s-pw-web-sdk`) for users without browser extensions |
| **LI.FI Cross-Chain & Swap Routing** | Optional **LI.FI Route** in both Bridge and Swap (`1inch`, `Kyberswap`, `Fly`, `AcrossV4`, `Relay`), unlocking 42+ Arc Mainnet tokens and cross-token swaps (e.g. `Base ETH → Arc USDC`) |
| **Swap (Uniswap V3 & ApexiSwap)** | Arc Mainnet: Uniswap V3 + Permit2 quoting & execution (`/api/uniswap/quote`, `/api/uniswap/swap`, `/api/uniswap/receipt`). Arc Testnet: live ApexiSwap DEX execution (`USDC ↔ EURC ↔ cirBTC`) |
| **Send & Cross-Asset Pay** | Native 21,000-gas USDC transfers, ERC-20 `EURC` sends, and **Cross-Asset Payments** (`Pay with USDC / EURC / cirBTC → deliver USDC / EURC`) on Arc Mainnet, plus single-signature batch disbursements up to 200 recipients via `OrdenFiDisperse` |
| **Escrow & Agent Registry** | On-chain milestone escrow (`OrdenFiEscrow`) with dispute arbitration and ERC-8004 / `OrdenFiRegistry` agent identity anchors |
| **Kona AI Copilot** | Network-aware AI operator that plans transfers, swaps, and bridges, checks live Arc receipts, and executes within Auto-Pilot limits |

[![CI](https://github.com/Sayed01740/ordenfi/actions/workflows/ci.yml/badge.svg)](https://github.com/Sayed01740/ordenfi/actions/workflows/ci.yml)

> **Non-custodial primary wallets with isolated Auto-Pilot guardrails.** Standard transfers, swaps, and bridges are signed directly by the user's connected wallet. Optional **Auto-Pilot Vaults** are isolated Circle Developer-Controlled sub-wallets capped by per-transaction USDC limits, with 1-click withdrawal back to the owner's main wallet at any time. See [SECURITY.md](./.github/SECURITY.md) for the full trust model.

---

## Live on Arc

| Feature | What it does |
|---|---|
| **Swap** | **Arc Mainnet:** **LI.FI Aggregator** (default, 42+ Arc tokens, routed via `OrdenFiRouter.executeSwap`) or **Uniswap V3 + Permit2** (`/api/uniswap/quote`, `/api/uniswap/swap`). **Arc Testnet:** Live ApexiSwap DEX (`0x437b1aBf6e5a69548849b15EC35f83A73Fa1E28F`) or LI.FI |
| **Send** | Native Arc **USDC** (`OrdenFiRouter.sendNative`), **EURC** (`OrdenFiRouter.sendERC20`), and **Cross-Asset Payments** (`Pay with USDC / EURC / cirBTC → deliver USDC / EURC` via Arc liquidity) with on-chain `OrdenFiAction` attribution |
| **EIP-5792 Single-Signature Batching** | Automatically bundles `approve + execute` into 1 wallet signature via `wallet_sendCalls` on capable smart wallets across Bridge, LI.FI Swap, Send, and Batch Payroll, with seamless EOA fallback |
| **Batch Payments** | Pay up to 200 recipients in 1 wallet signature via `OrdenFiDisperse` on Arc Mainnet & Testnet |
| **Escrow** | On-chain USDC & EURC task escrow (`OrdenFiEscrow`) with deliverable proof submission, payment release, expiration refunds, and dispute arbitration |
| **Bridge (Circle CCTP v2)** | Native USDC burn-and-mint routed via `OrdenFiRouter.bridgeCCTP` on Arc & Base with **Manual mint** or **Automatic mint** (Circle Forwarding Service), plus `EURC`, `cirBTC`, `wETH` via CCTPx and automatic recovery |
| **Bridge (LI.FI Route)** | Cross-chain & cross-token routing onto or off Arc via `/api/lifi/quote`, `/api/lifi/tokens`, and `/api/lifi/status` |
| **Auto-Pilot Vault** | 1-click Circle Developer-Controlled EOA Vault linked to the user's main wallet `refId` across Arc, Base, Arbitrum, Optimism, and Ethereum |
| **Buy USDC** | Server-minted Circle Fiat Onramp sessions (`@circle-fin/app-kit/server`) |
| **Unified Balance** | Multi-chain USDC balance inspection and deposits via Circle App Kit |
| **Kona AI** | Natural-language execution assistant supporting cross-asset commands (e.g. `"pay 5 to 0x... using EURC"`), real-time Arc receipt verification, and Auto-Pilot integration |
| **Analytics & Protocol Volume** | Real-time on-chain `OrdenFiAction` volume indexer backed by PostgreSQL checkpoints (`ProtocolVolumeCheckpoint`) + DefiLlama TVL & Aggregator Volume tracking |

---

## Smart Contract Deployments

All OrdenFi contracts are compiled with Solidity `0.8.24` (`Cancun` EVM, 200 optimization runs) and verified on Arc Mainnet (`5042`) and Arc Testnet (`5042002`).

### Arc Mainnet (`5042`)

| Contract | Mainnet Address | Deployment Tx | Explorer |
| :--- | :--- | :--- | :--- |
| **OrdenFiRouter** | `0x11a77a75f468e57fa8c009f54764e389b4f3fe32` | [`0x6ad4ef...`](https://explorer.arc.io/tx/0x6ad4ef3fbfa9cf104514c3db41d665475b9f9f20e31729d82596a5d495b2d795) | [View on Explorer](https://explorer.arc.io/address/0x11a77a75f468e57fa8c009f54764e389b4f3fe32) |
| **OrdenFiRouterV2** | `0x0123735279dbF2E327B7ac1071fB470bd72e9CA5` | `Deployed & Verified` | [View on Explorer](https://explorer.arc.io/address/0x0123735279dbF2E327B7ac1071fB470bd72e9CA5) |
| **OrdenFiRouterV3** | `0xa207bb7c8550311a5d255eb6f78207935f2e7523` | [`0xbd7b66...`](https://explorer.arc.io/tx/0xbd7b66b22ba1998e8127f480fa2f4fec486dc4a7a2d96a972b591ab064fc3e1c) | [View on Explorer](https://explorer.arc.io/address/0xa207bb7c8550311a5d255eb6f78207935f2e7523) |
| **OrdenFiRegistry** | `0x06B16942e9bcE49b38281704eDBeE4CAE28FD884` | [`0xb864ca...`](https://explorer.arc.io/tx/0xb864ca803b70a7de7be681d97506d6f35eb6c879f7e51a6c5d5c044163e212d4) | [View on Explorer](https://explorer.arc.io/address/0x06B16942e9bcE49b38281704eDBeE4CAE28FD884) |
| **OrdenFiEscrow** | `0x206ffcc9510E9ffF0F0262D2d7485D8Cc13f023F` | [`0x4f558f...`](https://explorer.arc.io/tx/0x4f558fa13e2e32e90b67337541dec037be7ce790ae23d23a72624d0eb0767159) | [View on Explorer](https://explorer.arc.io/address/0x206ffcc9510E9ffF0F0262D2d7485D8Cc13f023F) |
| **OrdenFiDisperse** | `0x1E24dB5F90a5BaF8e11A4736F835Dfc43dCB23a0` | [`0xc52253...`](https://explorer.arc.io/tx/0xc52253a06511c969b54b440b9d1c8b04b6357a08acc3a45ff2217b842d5b6dc0) | [View on Explorer](https://explorer.arc.io/address/0x1E24dB5F90a5BaF8e11A4736F835Dfc43dCB23a0) |

### Base Mainnet (`8453`)

| Contract | Base Address | Deployment Tx | Explorer |
| :--- | :--- | :--- | :--- |
| **OrdenFiRouter** | `0xf25757227337130fb33a70a31affd782ffa44f6d` | [`0x9be601...`](https://basescan.org/tx/0x9be6011d4e3380f98fe1cd3b6b84aa4eda8627e2774dbcf5e54e84e44630bb16) | [View on BaseScan](https://basescan.org/address/0xf25757227337130fb33a70a31affd782ffa44f6d) |

### Arc Testnet (`5042002`)

| Contract | Testnet Address | Deployment Tx | Explorer |
| :--- | :--- | :--- | :--- |
| **OrdenFiRegistry** | `0x883e5b891e552faCB0cf6cfa23BD9B7953FaDea4` | [`0x609a7b...`](https://testnet.arcscan.app/tx/0x609a7b7ca5aaf871588de682c6a4b945d9218ee7c925c4768b00cd30166fd79e) | [View on Explorer](https://testnet.arcscan.app/address/0x883e5b891e552faCB0cf6cfa23BD9B7953FaDea4) |
| **OrdenFiEscrow** | `0x3c3E16f6E30f9Df54d9A78e74446cEda2919FB2c` | [`0xc929ac...`](https://testnet.arcscan.app/tx/0xc929acfaccd90b6a2e6c0fb4820e12f8bc628aa745530a4eaebd8bbb4c0554b3) | [View on Explorer](https://testnet.arcscan.app/address/0x3c3E16f6E30f9Df54d9A78e74446cEda2919FB2c) |
| **OrdenFiDisperse** | `0x37d42057D6914fC7eA231DD1F47A3A51314d8688` | [`0xfda500...`](https://testnet.arcscan.app/tx/0xfda50000b16e0f68d0910d1d48ee3afb709992904b036b5c0b5f654cfef14311) | [View on Explorer](https://testnet.arcscan.app/address/0x37d42057D6914fC7eA231DD1F47A3A51314d8688) |

### Canonical Token Addresses (Arc Mainnet)

| Asset | Type | Contract Address | Decimals |
| :--- | :--- | :--- | :--- |
| **USDC** | Native Gas / ERC-20 | `0x3600000000000000000000000000000000000000` | 6 (ERC-20) / 18 (Native) |
| **EURC** | ERC-20 | `0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c1` | 6 |
| **cirBTC** | ERC-20 | `0x171A4217b86A807A64eB94757Db6849fb4bDbAA0` | 8 |

### Tokenized Equities & RWA Tokens (Arc Mainnet)

OrdenFi supports **13 verified tokenized stock & RWA assets** on Arc Mainnet (`5042`) under the Swap **`Stocks`** tab (`CRCL`, `CRCLon`, `NVDA`, `TSLA`, `AAPL`, `SPY`, `SPCX`, `HIMS`, `GME`, `AMC`, `SNAP`, `ASTOCK`, `ASPAD`), routed through **`OrdenFiRouterV3`** across Uniswap V3/V4, KyberSwap, and LI.FI with self-hosted logos and EIP-2612 gasless `permit()` approvals on `USDC`/`EURC` inputs.

See **[docs/TOKENIZED-EQUITIES.md](./docs/TOKENIZED-EQUITIES.md)** for the full verified contract table, per-engine liquidity matrix, routing architecture, and risk disclosures.

---

## Tech stack

* **Circle**: Developer-Controlled Wallets (`@circle-fin/developer-controlled-wallets`), CCTP v2 + Iris Attestation & Forwarding Service, App Kit (`@circle-fin/app-kit` Unified Balance & Fiat Onramp), User-Controlled Wallets (`@circle-fin/w3s-pw-web-sdk`), Viem adapter (`@circle-fin/adapter-viem-v2`)
* **Swap & bridge routing**: Uniswap Trading API + Permit2 + Universal Router v2.1.2 (Arc Mainnet), ApexiSwap (Arc Testnet), LI.FI Aggregator (`/api/lifi/*`)
* **Frontend & Web3**: Next.js 15.5, React 19, Tailwind CSS 4, Viem 2.x, EIP-1193 wallet adapters, SIWE
* **Smart Contracts**: Solidity `0.8.24`, Foundry (`forge`, `cast`)
* **AI**: Kona AI (`BAZAARLINK_*` / OpenAI-compatible & Anthropic tool-calling)
* **Database & Infra**: Cloudflare D1 (quote session replay guard & transaction history), PostgreSQL / Prisma ORM, Vercel

---

## Running locally

```bash
git clone https://github.com/Sayed01740/ordenfi.git
cd ordenfi
npm install

cp .env.example .env.local
# Configure in .env.local:
# NEXT_PUBLIC_ARC_NETWORK="mainnet"
# NEXT_PUBLIC_ARC_CHAIN_ID=5042
# NEXT_PUBLIC_ARC_RPC_URL="https://rpc.mainnet.arc.io"
# NEXT_PUBLIC_ARC_EXPLORER_URL="https://explorer.arc.io"
#
# CIRCLE_API_KEY=                    # Circle Developer-Controlled Wallets & APIs (server-side)
# CIRCLE_ENTITY_SECRET=              # 32-byte hex Entity Secret for Auto-Pilot Vaults (server-side)
# ORDENFI_CIRCLE_WALLET_SET_NAME="Ordenfi Auto-Pilot Vaults"
# KIT_KEY= / NEXT_PUBLIC_KIT_KEY=    # Circle App Kit (Unified Balance & Onramp)
# NEXT_PUBLIC_CIRCLE_APP_ID=         # Circle User-Controlled Wallets (Email/PIN)
#
# UNISWAP_API_KEY=                   # Arc Mainnet Uniswap V3 quoting (server-side)
# ORDENFI_MAINNET_SWAP_PREPARATION_ENABLED=true
# ORDENFI_MAINNET_SWAP_EXECUTION_ENABLED=true
# ORDENFI_QUOTE_SESSION_SECRET=      # AES-256-GCM quote session key
# LIFI_API_KEY=                      # Optional — higher LI.FI rate limits (server-side)
#
# DATABASE_URL=                      # PostgreSQL / Prisma persistence
# BAZAARLINK_API_KEY=                # Kona AI LLM key (server-side)

npx prisma generate
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Testing & Verification

```bash
npm run typecheck
npm test
npm run build
```

Foundry smart contract tests in `contracts/`:

```bash
cd contracts
forge test -vv
```

CI ([`.github/workflows/ci.yml`](./.github/workflows/ci.yml)) runs Circle SDK compatibility checks, ESLint, TypeScript strict checking, Vitest, and `next build` on every push and pull request to `main` and `master`.

---

## Security & Legal

* **Security Policy:** [`.github/SECURITY.md`](./.github/SECURITY.md) & [`https://ordenfi.xyz/.well-known/security.txt`](https://ordenfi.xyz/.well-known/security.txt)
* **Post-Quantum Readiness:** [`docs/POST-QUANTUM-READINESS.md`](./docs/POST-QUANTUM-READINESS.md) (Circle March 2027 PQ targets, `X25519MLKEM768` TLS, Arc `SLH-DSA` & `EIP-8141` roadmap)
* **Gas & Signature Roadmap:** [`docs/GAS-AND-SIGNATURE-ROADMAP.md`](./docs/GAS-AND-SIGNATURE-ROADMAP.md)
* **Privacy:** [`docs/PRIVACY.md`](./docs/PRIVACY.md)
* **Public Architecture:** [`docs/PUBLIC.md`](./docs/PUBLIC.md)
* **License:** [`LICENSE`](./LICENSE) (MIT)
