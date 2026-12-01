# OrdenFi

OrdenFi is an institutional-grade stablecoin orchestration engine and decentralized treasury workspace natively built for **Arc Network** (**Arc Mainnet** `5042` and **Arc Testnet** `5042002`). It unites **Circle Developer-Controlled Auto-Pilot Vaults**, **Circle CCTP v2 + Iris** cross-chain settlement, **Circle App Kit** (Unified Balance & Fiat Onramp), **Circle User-Controlled Wallets**, Testnet ApexiSwap & Mainnet Uniswap V3 quoting, **LI.FI** cross-chain routing (42+ Arc tokens), single-signature batch disbursements, and AI-assisted treasury planning (Kona) under strict policy guardrails. Deployed contracts are verified under the OrdenFi namespace on Arc Mainnet & Testnet, and the UI uses shared design tokens in `src/app/ordenfi-theme.css`.

* **Live Application:** [https://ordenfi.xyz](https://ordenfi.xyz)
* **Interactive Docs:** [https://ordenfi.xyz/docs](https://ordenfi.xyz/docs)
* **Mainnet Block Explorer:** [https://explorer.arc.io](https://explorer.arc.io)
* **Testnet Block Explorer:** [https://testnet.arcscan.app](https://testnet.arcscan.app)

---

## System Architecture

```text
┌─────────────────────────────────────────────────────────────────────────────────┐
│                           Client Layer (Next.js 15 / React 19)                  │
│       Dashboard  •  Bridge Card  •  Swap Terminal  •  Disperse  •  Escrow       │
└────────────────────────────────────────┬────────────────────────────────────────┘
                                         │
                   ┌─────────────────────┴─────────────────────┐
                   ▼                                           ▼
┌──────────────────────────────────────┐    ┌──────────────────────────────────────┐
│        Serverless API & Gateways     │    │       On-Chain Smart Contracts       │
│  • SIWE / Web3 Wallet Verification   │    │  • OrdenFiRegistry (Agent Metadata) │
│  • Uniswap V3 Permit2 Routing Proxy  │    │  • OrdenFiEscrow (Milestones/Fees)  │
│  • AES-256-GCM Quote Session Store   │    │  • OrdenFiDisperse (Multi-batch)    │
│  • Circle CCTP v2 Iris Attestations  │    │  • Canonical Native / ERC20 USDC     │
└──────────────────┬───────────────────┘    └──────────────────┬───────────────────┘
                   │                                           │
                   ▼                                           ▼
┌──────────────────────────────────────┐    ┌──────────────────────────────────────┐
│           Decentralized Infra        │    │         Cross-Chain Liquidity        │
│  • Arc Mainnet JSON-RPC (5042)       │    │  • Circle CCTP v2 (Eth, Arb, Base)   │
│  • Cloudflare D1 Quote Session DB    │    │  • Uniswap V3 Pools (USDC/EURC/BTC)  │
│  • PostgreSQL / Prisma Persistence   │    │  • Arc Network Settlement Layer      │
└──────────────────────────────────────┘    └──────────────────────────────────────┘
```

---

## Core Protocols & Features

### 1. Dual-Engine USDC Transfer
Arc Network utilizes USDC as its native gas currency (18 decimals in the EVM execution frame) while concurrently hosting the canonical 6-decimal ERC-20 precompile at `0x3600000000000000000000000000000000000000`.
* **Zero Simulation Friction:** Direct EVM native value routing consumes only **21,000 gas** and completely eliminates precompile simulation reverts (`#-39000`) across all EIP-1193 wallets.
* **Deterministic Fallback:** Full backwards compatibility with standard ERC-20 allowances, approvals, and smart contract callers.

### 2. Swap Architecture (Testnet ApexiSwap, Mainnet Uniswap V3 & LI.FI)
* **Arc Testnet (`5042002`) — Live ApexiSwap Execution:** Executes live `USDC ↔ EURC` swaps on-chain via the **ApexiSwap** router (`0x437b1aBf6e5a69548849b15EC35f83A73Fa1E28F`) with pair-reserve failover quoting and client-side slippage protection ($0.1\% - 5\%$).
* **Arc Mainnet (`5042`) — Uniswap V3 + Permit2 (Feature-Gated):** Supports live Uniswap V3 quoting (`/api/uniswap/quote`) with `AES-256-GCM` quote sessions validated via Cloudflare D1 and Permit2 preflight checks. Mainnet swap preparation/execution (`/api/uniswap/swap`) is **disabled by default** (returns `403 mainnet_swap_preparation_disabled`) unless explicitly enabled via `ORDENFI_MAINNET_SWAP_EXECUTION_ENABLED=true`.
* **LI.FI Aggregator (`5042` / `5042002`):** Optional cross-chain and same-chain routing via `/api/lifi/quote`, `/api/lifi/tokens`, and `/api/lifi/status`, unlocking 42+ Arc Mainnet tokens (`USDC`, `EURC`, `cirBTC`, `WETH`, `VIRTUAL`, `steakUSDC`, etc.).

### 3. Circle Ecosystem Integrations
* **Developer-Controlled Auto-Pilot Vaults (`@circle-fin/developer-controlled-wallets`):** Dedicated multi-chain EVM sub-wallets (`ARC`, `ARC-TESTNET`, `BASE`, `ARB`, `OP`, `ETH`) linked to the user's primary wallet `refId` for cross-device auto-recovery and policy-capped, zero-popup execution.
* **Circle CCTP v2 + Iris Attestation:** Native USDC mint & burn across Arc, Ethereum, Arbitrum, Base, Optimism, and Avalanche with automated Iris attestation polling and background recovery.
* **Circle App Kit (`@circle-fin/app-kit`):** Powers multi-chain **Unified Balance** management and server-minted **Fiat Onramp** (`Buy USDC`) sessions.
* **Circle User-Controlled Wallets (`@circle-fin/w3s-pw-web-sdk`):** Email OTP / PIN wallet authentication for non-extension users.

### 4. Smart Contract Treasury Protocols & Single-Signature Batch Payments
* **Single-Signature Batch Disperse (`OrdenFiDisperse`):** Pay up to **200 recipients in 1 wallet signature** directly from the workspace **Batch Payments** panel (`BatchPayrollCard`). Supports both **Arc Mainnet** and **Arc Testnet** with automatic per-network contract resolution, on-chain bytecode verification before approval, and seamless sequential fallback—reducing gas overhead by up to $65\%$.
* **Conditional Escrow (`OrdenFiEscrow`):** Trust-minimized milestone payouts with configurable arbitrator dispute resolution, 50 bps protocol fees, and emergency recovery timelocks.
* **On-Chain Agent Registry (`OrdenFiRegistry`):** EIP-712 compatible agent identity registration and decentralized metadata anchors.

### 5. Kona AI — Network-Aware Execution Assistant
* **Intelligent Network Detection:** Automatically detects the active workspace network (**Arc Mainnet** vs **Arc Testnet**) and connected wallet chain, dynamically adapting greetings, quick suggestions, fee/route estimates, and LLM system prompts in real time.
* **Human-in-the-Loop Guardrails:** Plans swaps, transfers, and cross-chain bridges in plain English, always requiring explicit UI confirmation and a local wallet signature before any funds move.

---

## Smart Contract Deployments

All contracts are deployed under the **OrdenFi** namespace on both **Arc Mainnet** (`Chain ID: 5042`) and **Arc Testnet** (`Chain ID: 5042002`), compiled with Solidity `0.8.24` (`Cancun` EVM, 200 optimization runs).

### Arc Mainnet (`5042`)

| Contract | Mainnet Address | Deployment Tx | Explorer |
| :--- | :--- | :--- | :--- |
| **OrdenFiRegistry** | `0x06B16942e9bcE49b38281704eDBeE4CAE28FD884` | [`0xb864ca...`](https://explorer.arc.io/tx/0xb864ca803b70a7de7be681d97506d6f35eb6c879f7e51a6c5d5c044163e212d4) | [View on Explorer](https://explorer.arc.io/address/0x06B16942e9bcE49b38281704eDBeE4CAE28FD884) |
| **OrdenFiEscrow** | `0x206ffcc9510E9ffF0F0262D2d7485D8Cc13f023F` | [`0x4f558f...`](https://explorer.arc.io/tx/0x4f558fa13e2e32e90b67337541dec037be7ce790ae23d23a72624d0eb0767159) | [View on Explorer](https://explorer.arc.io/address/0x206ffcc9510E9ffF0F0262D2d7485D8Cc13f023F) |
| **OrdenFiDisperse** | `0x1E24dB5F90a5BaF8e11A4736F835Dfc43dCB23a0` | [`0xc52253...`](https://explorer.arc.io/tx/0xc52253a06511c969b54b440b9d1c8b04b6357a08acc3a45ff2217b842d5b6dc0) | [View on Explorer](https://explorer.arc.io/address/0x1E24dB5F90a5BaF8e11A4736F835Dfc43dCB23a0) |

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

---

## Technology Stack

* **Frontend Framework:** [Next.js 15.5](https://nextjs.org/) (App Router, Server Actions, Dynamic Streaming)
* **UI & Design:** React 19, Tailwind CSS 4, Radix UI Primitives, Lucide Icons
* **Web3 Integration:** [Viem 2.x](https://viem.sh/), Wagmi, EIP-1193 Provider Adapters, Sign-In with Ethereum (SIWE)
* **Smart Contracts:** Solidity `0.8.24`, Foundry Framework (`forge`, `cast`)
* **DEX & Routing:** Uniswap Universal Router v2.1.2, Permit2 (`0x000000000022D473030F116dDEE9F6B43aC78BA3`)
* **Cross-Chain Bridge:** Circle CCTP v2 (`TokenMessenger: 0x28b5a0e9C621a5BadaA536219b3a228C8168cf5d`)
* **Persistence & State:** Prisma ORM, PostgreSQL, Cloudflare D1 Worker
* **Testing:** Vitest, Foundry Unit Suites, ESLint, TypeScript Strict

---

## Local Development & Setup

### Prerequisites
* Node.js `>= 22.0.0`
* npm `>= 10.0.0`
* Foundry toolchain (`forge`, `cast`)

### Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/Sayed01740/ordenfi.git
   cd ordenfi
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Configure Environment Variables:**
   ```bash
   cp .env.example .env.local
   ```
   Populate `.env.local` with your network RPC endpoints and API credentials:
   ```ini
   NEXT_PUBLIC_ARC_NETWORK="mainnet"
   NEXT_PUBLIC_ARC_CHAIN_ID=5042
   NEXT_PUBLIC_ARC_RPC_URL="https://rpc.mainnet.arc.io"
   NEXT_PUBLIC_ARC_EXPLORER_URL="https://explorer.arc.io"
   
   # Deployed Contract Addresses (Arc Mainnet)
   NEXT_PUBLIC_ORDENFI_REGISTRY="0x06B16942e9bcE49b38281704eDBeE4CAE28FD884"
   NEXT_PUBLIC_ORDENFI_ESCROW_ADDRESS="0x206ffcc9510E9ffF0F0262D2d7485D8Cc13f023F"
   NEXT_PUBLIC_ORDENFI_DISPERSE_ADDRESS="0x1E24dB5F90a5BaF8e11A4736F835Dfc43dCB23a0"
   # Arc Testnet Disperse address for 1-signature Testnet batches
   NEXT_PUBLIC_ORDENFI_TESTNET_DISPERSE_ADDRESS="0x37d42057D6914fC7eA231DD1F47A3A51314d8688"
   ```

4. **Initialize Database & Run Development Server:**
   ```bash
   npx prisma generate
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Project Structure

```text
├── contracts/                  # Solidity smart contracts and deployment suites
│   ├── src/                    # Smart contract source files
│   │   ├── OrdenFiRegistry.sol
│   │   ├── OrdenFiEscrow.sol
│   │   └── OrdenFiDisperse.sol
│   ├── deployments/            # Deployment records (arc-mainnet.json, arc-testnet.json)
│   ├── flatten/                # Flattened Solidity sources for explorer verification
│   ├── verify/                 # Standard JSON verification inputs
│   ├── deploy-mainnet.ps1      # Arc Mainnet deploy & verify script
│   └── deploy-testnet.ps1      # Arc Testnet deploy & verify script
├── src/
│   ├── app/                    # Next.js 15 App Router pages & API routes
│   │   ├── api/autopilot/      # Circle Developer-Controlled Auto-Pilot Vault routes
│   │   ├── api/circle/         # CCTP, Iris attestation & App Kit Onramp relays
│   │   ├── api/lifi/           # LI.FI quote, token registry & status relays
│   │   ├── api/uniswap/        # Uniswap V3 swap and quote session endpoints
│   │   └── dashboard/          # Production operations dashboard
│   ├── blockchain/             # Viem clients, Permit2 drivers & bridge execution
│   ├── components/             # Reusable UI cards, tables, and interaction panels
│   ├── lib/                    # Configuration, cryptographic helpers & utilities
│   ├── sdk/                    # EIP-1193 wallet adapters & account abstractions
│   └── types/                  # Protocol-wide TypeScript interfaces
└── prisma/                     # Database schema definitions
```

---

## Verification & Testing

Run the test suite across unit, cryptographic session, and transaction components:

```bash
# Run unit & integration tests
npm test

# Run TypeScript typechecks
npm run typecheck

# Run production build validation
npm run build
```

---

## Security Policy

* **Primary Wallet Custody:** Main wallet funds stay strictly non-custodial; standard transfers, swaps, and bridges are constructed as EIP-155 payloads and signed locally by the user's wallet.
* **Policy-Capped Auto-Pilot Vaults:** Optional Auto-Pilot Vaults (powered by Circle Developer-Controlled Wallets) isolate small, user-funded balances under explicit per-transaction USDC limits and support 1-click withdrawal back to the owner wallet.
* **Server-Side Secret Isolation:** Entity secrets, encryption keys, and API credentials remain strictly server-side and are never bundled into client code.
* **Vulnerability Disclosure:** See [SECURITY.md](.github/SECURITY.md) or [https://ordenfi.xyz/.well-known/security.txt](https://ordenfi.xyz/.well-known/security.txt) (`support@ordenfi.xyz`).

---

## License

This project is licensed under proprietary terms. All rights reserved.
