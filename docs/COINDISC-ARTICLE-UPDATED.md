# OrdenFi Evolves Into a Full-Stack Stablecoin & DeFi Hub Live on Arc Mainnet

*Updated edition of the CoinDisc feature — reflecting OrdenFi's live Arc Mainnet production deployment, multi-chain USDC & Sui bridging, Uniswap V3 + LI.FI routing, policy-capped AI Auto-Pilot, real-time analytics, and Post-Quantum security roadmap.*

Moving stablecoins onchain has traditionally meant juggling separate apps: one to swap, another to bridge, a third for batch payroll, and another for treasury escrow. **OrdenFi** ([ordenfi.xyz](https://ordenfi.xyz)) brings all of those workflows into a single workspace built on **Arc Network** (`Chain ID: 5042`), with Circle's **USDC** as native gas and sub-second finality.

Since its early testnet preview, OrdenFi has graduated to **Arc Mainnet** and **Base Mainnet** production with verified Solidity `0.8.24` smart contracts (`OrdenFiRouter`, `OrdenFiRegistry`, `OrdenFiEscrow`, and `OrdenFiDisperse`) and live protocol tracking on **DefiLlama**.

---

## What Is Live on OrdenFi Production Today

OrdenFi is structured around a unified workspace ("Your money. In order.") that combines institutional-grade liquidity on the backend with a consumer-friendly interface:

### 1. Swaps, Onchain FX & Cross-Asset Payments
- **Uniswap V3 + Permit2 on Arc Mainnet:** Direct quoting, simulation, and execution via Universal Router v2.1.2 for **USDC**, **EURC**, and **cirBTC**.
- **LI.FI Aggregator Routing:** Integrated directly into both Swap and Bridge (`1inch`, `Kyberswap`, `Fly`, `AcrossV4`, `Relay`), unlocking **42+ Arc Mainnet tokens** and cross-token routing.
- **Cross-Asset Payments:** Users can pay in **USDC**, **EURC**, or **cirBTC** and automatically deliver **USDC** or **EURC** to the recipient in a single flow.

### 2. Native USDC & Cross-Chain Bridging (Including Sui)
- **Circle CCTP v2 + Forwarding Service:** Native USDC burn-and-mint across **Arc, Ethereum, Arbitrum, Base, Optimism, Avalanche**, and **Sui (Sui Move)** — with a choice of **Manual mint** (zero relayer fee) or **Automatic mint** powered by Circle's Forwarding Service and Iris attestation tracking.
- **CCTPx & LI.FI Bridge:** Supports **EURC**, **cirBTC**, and **wETH** cross-chain transfers alongside LI.FI cross-token routes, with automatic background recovery to prevent double-burning.

### 3. Kona AI Copilot & Policy-Capped Auto-Pilot Vaults
- **Review-First Mode:** Users connect any EVM wallet (or sign in via **Circle User-Controlled Email OTP/PIN Wallets**) and approve every action in their wallet with clear fee and route previews.
- **Optional 1-Click Auto-Pilot Vault:** Powered by **Circle Developer-Controlled Wallets**, users can spin up an isolated, policy-capped Auto-Pilot sub-wallet linked to their primary address. Within their chosen per-transaction USDC limit, Kona AI can execute swaps, sends, and bridges without repeated wallet popups — while users retain 1-click withdrawal back to their main wallet at any time.

### 4. Business Payouts, Escrow, Onramp & Real-Time Analytics
- **Single-Signature Batching & Payroll:** **EIP-5792** (`wallet_sendCalls`) bundles `approve + execute` into one signature on smart wallets, while **`OrdenFiDisperse`** lets teams pay up to **200 recipients** in a single transaction via CSV/TSV import.
- **On-Chain Milestone Escrow (`OrdenFiEscrow`):** Supports USDC and EURC task escrows with deliverable proof submission, payment release, expiration refunds, and dispute arbitration.
- **Buy USDC & Unified Balance:** Server-minted **Circle Fiat Onramp** sessions and multi-chain **Unified Balance** inspection via **Circle App Kit**.
- **Real-Time Analytics:** Live Server-Sent Events (SSE) dashboard tracking unified protocol volume across `OrdenFiRouter`, Uniswap V3, LI.FI, CCTP v2, and Auto-Pilot alongside personal 7-day volume and chain usage.

---

## Security Today & Upcoming Post-Quantum (PQ) Roadmap

Security on OrdenFi combines **live production defenses** with a forward-looking **Post-Quantum Readiness** plan aligned with **Circle's March 31, 2027** targets and **Arc Network's** PQ architecture:

- **Active Today:**
  - **Transport-Layer PQ Protection:** `ordenfi.xyz` uses Cloudflare TLS 1.3 with Post-Quantum Hybrid Key Agreement (`X25519MLKEM768`) to defend against *harvest-now, decrypt-later* attacks.
  - **Pre-Execution Simulation & Compliance:** Every Uniswap V3 swap is simulated locally and upstream before signing, paired with **Circle Compliance Engine** screening and Arc's 20 Gwei minimum base-fee enforcement.
  - **Admin Key Rotation Readiness:** `OrdenFiRouter` and `OrdenFiRegistry` support `transferOwnership`, so their admin role can move to a multisig or PQ-ready smart account without redeployment. `OrdenFiDisperse` has no admin key. The live `OrdenFiEscrow` cannot yet hand over its arbitrator role; the next contract version adds this.

- **Upcoming / Planned Post-Quantum Features:**
  - **Opt-In PQ Guardian (`SLH-DSA-SHA2-128s`):** Leveraging Arc Mainnet's native PQ Signature Verify Precompile (`0x1800...0004`, NIST FIPS 205) as an optional 2FA/guardian layer for high-value escrow and treasury approvals without changing the default 1-click UX.
  - **Circle PQ Registry Integration (`PQRegistry` & `PQSignatureLog`):** Pre-break onchain post-quantum key registration for OrdenFi Auto-Pilot agent wallets, protocol treasury/admin addresses, and non-EVM **Sui** addresses via Arc's `PQSignatureLog`.
  - **2027+ Ecosystem Milestones:** Native PQ wallet signing via **EIP-8141** frame transactions and confidential execution via **Arc Privacy Sector (APS)** (`HPKE + X-Wing KEM`).

---

## Verified Mainnet Contracts & Links

- **App:** [https://ordenfi.xyz/app](https://ordenfi.xyz/app)
- **Docs:** [https://ordenfi.xyz/docs](https://ordenfi.xyz/docs)
- **DefiLlama:** [https://defillama.com/protocol/ordenfi](https://defillama.com/protocol/ordenfi)
- **X (Twitter):** [https://x.com/ordenfi](https://x.com/ordenfi)

