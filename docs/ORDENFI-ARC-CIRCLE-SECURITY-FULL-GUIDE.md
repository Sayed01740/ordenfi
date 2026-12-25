# OrdenFi — Complete A–Z Technical & Security Guide (Arc, Circle, x402 & Platform Security)

This document provides the full, codebase-verified technical breakdown of every **Arc Network**, **Circle**, **x402**, **AI/Execution**, and **Security** component in **OrdenFi** (`https://ordenfi.xyz`).

---

## Part 1: Circle x402 in OrdenFi (Where, Who & How — A to Z)

### What Circle x402 Does in OrdenFi
**x402** implements the HTTP `402 Payment Required` standard with **Circle Gateway Nanopayments** so AI agents and machine callers can pay sub-cent **USDC** per API call on Arc Network without API keys or subscriptions.

### Where It Lives & Current Production Status
1. **Discovery Endpoint — `/api/x402/gateway` ([route.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/app/api/x402/gateway/route.ts))**
   - **Method & Response:** `GET /api/x402/gateway` returns HTTP `402` when `X402_PAYOUT_ADDRESS` is configured on the server (otherwise fails closed with `503 X402_PAYOUT_UNCONFIGURED`).
   - **Advertised Payment Terms:**
     - `x402Version: 2`
     - `gateway: "circle-nanopayments"` / `facilitator: "circle-gateway-nanopayments"`
     - `service`: `"Ordenfi Arc Route & Liquidity Oracle"` (`priceUsdc: "0.001"`)
     - `accepts`: `scheme: "exact"`, `network: "eip155:5042"` (or `5042002`), `asset: "0x3600000000000000000000000000000000000000"` (Arc ERC-20 USDC), `maxAmountRequired: "1000"` (`0.001 USDC`, 6 decimals).
2. **Paid Service Endpoints — `/api/x402/risk-oracle` & `/api/x402/agent-service`**
   - Currently **intentionally fail-closed (`503 X402_DISABLED`)** in [risk-oracle/route.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/app/api/x402/risk-oracle/route.ts) and [agent-service/route.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/app/api/x402/agent-service/route.ts) while live paid settlement is held pending independent security review.
3. **Full Settlement & Security Engine (`src/lib/x402-*.ts`):**
   - **Recipient Config ([x402-config.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/lib/x402-config.ts)):** Reads `ORDENFI_X402_RECIPIENT` strictly from server-only env vars; rejects missing or zero addresses.
   - **Challenge Store ([x402-challenge.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/lib/x402-challenge.ts)):** Creates 5-minute challenges bound to `(recipient, chain, token, amount)`.
   - **On-Chain Verifier ([x402-verifier.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/lib/x402-verifier.ts)):** Queries RPC transaction receipts on Arc/Base and checks recipient, token, and amount.
   - **Replay Protection ([x402-payment-store.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/lib/x402-payment-store.ts)):** Enforces unique `txHash` constraints to block double-spending.
   - **Atomic Settlement ([x402-payment-service.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/lib/x402-payment-service.ts)):** Loads challenge → verifies receipt on-chain → atomically consumes challenge & records payment.
   - **Rate Limiting & Audit Logs ([x402-rate-limit.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/lib/x402-rate-limit.ts), [x402-audit.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/lib/x402-audit.ts)):** Fixed-window rate limits + structured JSON audit events.
4. **Kona AI & Agent Economy Integration ([tools.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/ai/tools.ts), [agent-economy.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/lib/agent-economy.ts)):**
   - Kona's `assess_route_risk` tool uses `assessRouteRisk()`, `createX402Receipt()`, and `quoteX402Fee("risk_oracle")` (`0.001 USDC`) to display route risk scores and x402 micropayment receipts inside the workspace.

### Who Uses It
- **External AI Agents / Circle Agent Marketplace Callers:** Discover pricing and payout requirements via `GET /api/x402/gateway`.
- **Kona AI Assistant:** Uses the local x402 route risk oracle (`0.001 USDC` fee quote) during user route-risk queries.

---

## Part 2: Arc Network & Smart Contracts (Items 1–6)

### 1. Arc Native USDC Gas (`5042` Mainnet / `5042002` Testnet)
- **Files:** [arc-chain.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/lib/arc-chain.ts), [gas.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/lib/dapp/gas.ts)
- **How It Works:** Arc uses **USDC** (18 decimals native / 6 decimals ERC-20 precompile `0x3600...0000`) as its native gas token. OrdenFi uses `estimateGasWithBuffer(..., 15%)` so transactions have predictable dollar-denominated fees without ETH.

### 2. `OrdenFiRouter` (`0x11A77a75f468E57Fa8C009F54764E389B4f3fE32` Arc / `0xf25757227337130fb33a70a31affd782ffa44f6d` Base)
- **Files:** [OrdenFiRouter.sol](file:///c:/Users/sayed/.grok/bin/agfusion/contracts/src/OrdenFiRouter.sol), [router.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/lib/dapp/router.ts)
- **How It Works:** Non-custodial execution router with `sendNative`, `sendERC20`, `bridgeCCTP`, and `executeSwap`. Every routed action emits `OrdenFiAction(user, actionType, tokenIn, recipient, amountIn, tag)` for verifiable on-chain attribution. Verified exact match on `explorer.arc.io` and `basescan.org`.

### 3. `OrdenFiDisperse` (`0x1E24dB5F90a5BaF8e11A4736F835Dfc43dCB23a0` Arc)
- **Files:** [OrdenFiDisperse.sol](file:///c:/Users/sayed/.grok/bin/agfusion/contracts/src/OrdenFiDisperse.sol), [batch-import.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/lib/batch-import.ts)
- **How It Works:** Enables single-signature batch payroll for up to 200 recipients via CSV/TSV/spreadsheet import, validating addresses, amounts, and duplicates, with automatic sequential fallback if needed.

### 4. `OrdenFiEscrow` (`0x206ffcc9510E9ffF0F0262D2d7485D8Cc13f023F` Arc)
- **File:** [OrdenFiEscrow.sol](file:///c:/Users/sayed/.grok/bin/agfusion/contracts/src/OrdenFiEscrow.sol)
- **How It Works:** Locks native USDC or ERC-20 (`EURC`) for milestone tasks (`createTaskNative` / `release`). Tracked by DeFiLlama (`id: 9584`) as OrdenFi's live on-chain TVL.

### 5. `OrdenFiRegistry` & `ERC-8004` Identity (`0x06B16942e9bcE49b38281704eDBeE4CAE28FD884` Arc)
- **Files:** [OrdenFiRegistry.sol](file:///c:/Users/sayed/.grok/bin/agfusion/contracts/src/OrdenFiRegistry.sol), [erc8004.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/lib/erc8004.ts)
- **How It Works:** Stores on-chain protocol/agent identity metadata on Arc Network for trustless agent discovery.

### 6. Live On-Chain Protocol Volume (`/analytics`)
- **Files:** [protocol-volume.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/lib/protocol-volume.ts), [route.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/app/api/analytics/protocol-volume/route.ts), [analytics/page.tsx](file:///c:/Users/sayed/.grok/bin/agfusion/src/app/(workspace)/analytics/page.tsx)
- **How It Works:** Reads `OrdenFiAction` logs from `OrdenFiRouter` via Blockscout API or rate-limit-safe incremental `eth_getLogs` (with `-32005` backoff and 5-min cache), separating Native USDC (18 dec) and ERC-20 USDC (6 dec) across Send, Bridge, Swap, and Agent categories.

---

## Part 3: Circle Products, SDKs & Plugins (Items 7–16)

### 7. Circle App Kit (`@circle-fin/app-kit` & `@circle-fin/adapter-viem-v2`)
- **How It Works:** Bridges `viem` v2 wallet providers with Circle SDKs for cross-chain unified balances, swap preparation (`/api/circle/swap/prepare`), and Onramp flows, normalized at build time by `scripts/patch-circle-zod-compat.mjs` and `scripts/patch-multichain-appkit-adapter.mjs`.

### 8. Circle CCTP v2 & Forwarding Service
- **Files:** [bridge-kit-service.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/blockchain/bridge-kit-service.ts), [cctp-chains.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/lib/cctp-chains.ts)
- **How It Works:** Supports **Fast Direct** (`0.00 USDC` Circle fee, user signs destination `receiveMessage`) and **Auto-Relayer** (`depositForBurnWithHook` with `FORWARDING_HOOK` and Circle `med`-tier forwarding fee for gasless destination minting).

### 9. Circle Iris Attestation API (`/api/circle/iris`)
- **How It Works:** Server-proxied Circle Iris polling with adaptive intervals (`1.5s` initial delay, `2s` → `3.5s` → `5s`, `6s` backoff on HTTP `429`). Persists bridge state in `bridge-state.ts` so interrupted burns can recover without re-burning.

### 10. Circle Developer-Controlled Wallets (`Auto-Pilot Vault`)
- **Files:** [circle-dev-wallet.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/lib/circle-dev-wallet.ts), [circle-autopilot.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/sdk/circle-autopilot.ts), [circle-wallet/route.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/app/api/autopilot/circle-wallet/route.ts)
- **How It Works:** Creates/manages per-owner Circle SCA vaults (`ordenfi-ap:<owner>`) for popup-free Auto-Pilot sends, swaps, and bridges routed through `OrdenFiRouter`, gated by SIWE session & owner matching.

### 11. Circle User-Controlled Programmable Wallets (`@circle-fin/w3s-pw-web-sdk`)
- **Files:** [circle-pw-server.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/lib/circle-pw-server.ts), `src/app/api/circle/pw/*`
- **How It Works:** Non-custodial user-controlled wallets with challenge creation, session tokens, transaction status, and contract execution proxied safely through Next.js API routes.

### 12. Circle Modular Wallets (`@circle-fin/modular-wallets-core`)
- **File:** [modular/session/route.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/app/api/circle/modular/session/route.ts)
- **How It Works:** Persists modular smart-account WebAuthn/passkey credentials (`id`, `publicKey`) in `HttpOnly`, `SameSite=Lax`, `Secure` cookies for 30 days.

### 13. Circle Onramp (`/api/circle/onramp/session`)
- **How It Works:** Mints authenticated server-side Circle Onramp sessions so users can purchase USDC with fiat directly into their connected Arc wallet.

### 14. Circle Compliance Engine (`/api/circle/compliance/screen`)
- **File:** [circle-compliance.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/lib/circle-compliance.ts)
- **How It Works:** Screens addresses against Circle's compliance API before transfers, failing open gracefully with audit logs if Circle's upstream screening API is temporarily unavailable (`403`/`503`).

### 15. Circle Smart Contract Platform (SCP) Webhooks (`/api/circle/webhooks/contracts`)
- **Files:** [circle-scp-monitor.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/lib/circle-scp-monitor.ts), [webhooks/contracts/route.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/app/api/circle/webhooks/contracts/route.ts)
- **How It Works:** Receives Circle SCP contract event notifications, enforces strict signature verification in production (fail-closed `401`), and records recent events.

### 16. Circle x402 Micropayments
- Covered in full in **Part 1** above.

---

## Part 4: Execution, AI & Site / Blockchain Security (Items 17–22)

### 17. Kona AI Assistant & Local Agent Vault
- **Files:** `src/ai/*`, [agent-autopilot.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/sdk/agent-autopilot.ts)
- **How It Works:** Converts natural-language requests into structured Send/Swap/Bridge/Batch intents, executes via connected wallet or Kona Local Vault (routed via `OrdenFiRouter`), and enforces confirmation gates + spending limits.

### 18. Uniswap Universal Router & LI.FI Aggregation
- **Files:** [lifi-service.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/blockchain/lifi-service.ts), `src/blockchain/uniswap-*`, `src/app/api/uniswap/*`, `src/app/api/lifi/*`
- **How It Works:** Fetches live swap quotes, checks ERC-20 allowances, validates slippage/preflight receipts, and routes Arc Mainnet swaps through `OrdenFiRouter.executeSwap`.

### 19. Non-Custodial Contract Guards (`OrdenFiRouter.sol`)
- **How It Works:** Zero balance retention between transactions, owner-governed `allowedTargets` mapping for `bridgeCCTP` and `executeSwap`, immediate reset of downstream ERC-20 allowances to `0`, and `nonReentrant` mutex on all value-moving entrypoints.

### 20. SIWE Auth, Owner Checks & Spending Policy
- **Files:** [siwe.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/lib/siwe.ts), [session.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/lib/session.ts), [confirmation-token.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/lib/confirmation-token.ts), [agent-spending-policy.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/lib/agent-spending-policy.ts)
- **How It Works:** Authenticates wallet ownership via EIP-4361 SIWE nonces, enforces `session.address === ownerAddress` on `/api/autopilot/circle-wallet` and `/api/transactions`, and gates AI actions with confirmation tokens and spending caps.

### 21. Fail-Closed Verification & Replay Protection
- **Files:** [live-send.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/blockchain/live-send.ts), [tx-verify.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/lib/tx-verify.ts), [tx-watcher.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/lib/tx-watcher.ts)
- **How It Works:** Verifies mined native and `OrdenFiRouter.sendNative` calldata (`hash`, `blockHash`, `from`, `value`, decoded `recipient`) before marking `"success"`, checks wallet network right before signing, and blocks duplicate x402 `txHash` replay.

### 22. Server Proxy Isolation, Rate Limits & HTTP Security Headers
- **Files:** [rate-limit.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/lib/rate-limit.ts), [rpc-proxy.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/lib/rpc-proxy.ts), [circle-proxy.ts](file:///c:/Users/sayed/.grok/bin/agfusion/src/lib/circle-proxy.ts), [next.config.js](file:///c:/Users/sayed/.grok/bin/agfusion/next.config.js)
- **How It Works:** Keeps `CIRCLE_API_KEY`, `CIRCLE_ENTITY_SECRET`, and `KIT_KEY` strictly server-side behind rate-limited, payload-size-capped (`readLimitedJson` / `readLimitedText`), Zod-validated routes, protected by `HSTS` (`preload`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Permissions-Policy`, and CSP headers.
