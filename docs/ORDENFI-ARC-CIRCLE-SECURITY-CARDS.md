# OrdenFi — Arc, Circle & Security Feature Cards (<= 280 chars each)

Copy-paste ready descriptions of every live Arc, Circle, and security feature in OrdenFi, audited directly from the codebase.

---

## 1. Arc Network & Smart Contracts

### 1. Arc Native USDC Gas (`5042` / `5042002`)
OrdenFi runs natively on Arc Mainnet and Testnet where USDC is the gas token. Users pay predictable dollar-denominated network fees without holding ETH or a separate volatile gas asset.

### 2. `OrdenFiRouter` (`0x11A7...fE32` Arc / `0xf257...4f6d` Base)
A non-custodial router for Send, Swap, CCTP v2 Bridge, and Agent payouts. It forwards funds in one atomic call and emits `OrdenFiAction` events so every OrdenFi action is verifiable on-chain.

### 3. `OrdenFiDisperse` (`0x1E24...23a0`)
Powers OrdenFi Batch Payroll. Users import up to 200 CSV/TSV recipients and settle all USDC or ERC-20 payouts in a single wallet signature, with automatic sequential fallback if needed.

### 4. `OrdenFiEscrow` (`0x206f...023F`)
Locks USDC or EURC for milestone-based tasks on Arc Network. Payers fund tasks on-chain and release payouts upon completion, powering OrdenFi's verified TVL tracked on DeFiLlama.

### 5. `OrdenFiRegistry` & `ERC-8004` Identity
Registers on-chain service and agent identity on Arc Network (`0x06B1...884`). Gives AI agents and OrdenFi services a verifiable on-chain reference for trust and discovery.

### 6. Live On-Chain Protocol Volume (`/analytics`)
Reads `OrdenFiAction` event logs from `OrdenFiRouter` on Arc Mainnet via Blockscout and rate-limit-safe RPC scanning, displaying live Send, Bridge, Swap, and Agent USDC volume.

---

## 2. Circle Products, SDKs & Plugins

### 7. Circle App Kit (`@circle-fin/app-kit` & `adapter-viem-v2`)
Connects OrdenFi's viem v2 wallet layer with Circle's cross-chain primitives, powering unified balance snapshots, swap preparation, and Circle Onramp session creation.

### 8. Circle CCTP v2 & Forwarding Service
Powers OrdenFi Bridge in two modes: Fast Direct (0.00 USDC Circle fee, user self-mints) and Auto-Relayer (Circle Forwarding Service delivers gasless destination mints across Arc and EVM chains).

### 9. Circle Iris Attestation API (`/api/circle/iris`)
Polls Circle Iris with adaptive intervals (`1.5s` start, `2s->5s` backoff) to fetch burn attestations and `forwardTxHash` status, keeping interrupted bridges recoverable without double-burning.

### 10. Circle Developer-Controlled Wallets (`Auto-Pilot Vault`)
Powers OrdenFi's server-side Circle Auto-Pilot Vault. Connected users authenticated via SIWE can fund and execute popup-free sends, swaps, and bridges routed through `OrdenFiRouter`.

### 11. Circle User-Controlled Wallets (`w3s-pw-web-sdk`)
Enables non-custodial programmable wallets inside OrdenFi with challenge-based signing, session tokens, and contract execution via `/api/circle/pw/*` without exposing API keys.

### 12. Circle Modular Wallets (`modular-wallets-core`)
Adds modular smart-account session support (`/api/circle/modular/session`) using HttpOnly cookies, preparing OrdenFi for passkey and session-key based account abstraction workflows.

### 13. Circle Onramp (`/api/circle/onramp/session`)
Provides fiat-to-USDC onboarding inside OrdenFi when configured, minting server-side onramp sessions for authenticated users so new users can fund their Arc wallet directly.

### 14. Circle Compliance Engine (`/api/circle/compliance/screen`)
Screens wallet and recipient addresses against Circle's compliance API before execution, helping flag sanctioned or high-risk addresses while failing gracefully if the upstream API is unavailable.

### 15. Circle Smart Contract Platform (SCP) Webhooks
Listens for Circle SCP contract event webhooks at `/api/circle/webhooks/contracts` with strict production signature verification, logging real-time contract activity cleanly.

### 16. Circle x402 Micropayments (`/api/x402/*`)
Implements HTTP 402 pay-per-call APIs (`risk-oracle`, `agent-service`, `gateway`) on Arc. Agents pay sub-cent USDC per request with bound 5-minute challenges and replay protection.

---

## 3. Execution, AI & Site / Blockchain Security

### 17. Kona AI Assistant & Local Agent Vault
Translates natural language into Send, Swap, Bridge, or Batch drafts, executes via wallet or Kona Local Vault, and enforces strict human confirmation and spending policy caps before moving funds.

### 18. Uniswap Universal Router & LI.FI Aggregation
Routes Arc Mainnet swaps through Uniswap Universal Router / Permit2 and LI.FI quotes, checking allowances, slippage, and preflight receipts before routing execution through `OrdenFiRouter`.

### 19. Non-Custodial Contract Guards (`OrdenFiRouter.sol`)
Never holds user funds between transactions, restricts `bridgeCCTP` and `executeSwap` to an owner `allowedTargets` allowlist, resets ERC-20 approvals to `0`, and enforces `nonReentrant`.

### 20. SIWE Auth, Owner Checks & Spending Policy
Authenticates wallet sessions via Sign-In With Ethereum nonces (`/api/auth/*`), enforces `session.address === ownerAddress` on Circle Auto-Pilot Vault routes, and checks agent spending limits.

### 21. Fail-Closed Verification & Replay Protection
Verifies mined native and `OrdenFiRouter.sendNative` transactions (`matchesNativeArcTransfer`) and x402 receipts server-side via RPC, blocking double-spends with unique `txHash` constraints.

### 22. Server Proxy Isolation, Rate Limits & HTTP Headers
Keeps Circle API keys, Kit keys, and Entity Secrets strictly server-side behind rate-limited Zod-validated proxies, backed by HSTS, `X-Frame-Options: DENY`, `nosniff`, and strict CSP headers.
