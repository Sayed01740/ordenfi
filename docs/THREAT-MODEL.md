# OrdenFi Threat Model & Trust Boundaries

Methodology aligned with `cloudflare/security-audit-skill` (source-first, trust-boundary verification).

---

## 1. Principals & Assets

| Principal | Trust Level | Assets / Capabilities |
|---|---|---|
| **Browser User (EOA Wallet)** | Untrusted | Signs transactions & EIP-2612/Permit2 typed data in Rabby/MetaMask; never sends private keys to OrdenFi servers. |
| **Authenticated SIWE User** | Session-bound | Holds `AGFusion_session` HMAC/DB token bound to verified `0x` address (`src/lib/session.ts`). |
| **Anonymous HTTP Caller** | Untrusted | Can reach public quote/RPC/analytics routes within IP rate limits. |
| **OrdenFi Server Runtime** | Trusted | Holds `KYBERSWAP_API_KEY`, `AUTH_SECRET`, `CIRCLE_KIT_KEY`, DB credentials (`server-only`, never exposed to browser). |
| **On-Chain Contracts (`OrdenFiRouterV3` etc.)** | Immutable / Owner-guarded | Non-custodial; `onlyOwner` governs `allowedTargets`, `permit2Targets`, and `protocolFeeBps`. |

---

## 2. Trust Boundaries & Verified Controls

1. **Session & Authentication (`src/lib/session.ts`)**
   - Uses `crypto.randomBytes(32)` + SHA-256 DB token hashing, or HMAC-SHA256 (`timingSafeEqual`) signed fallback bound to `address` + `exp`.
   - Production fails closed if `AUTH_SECRET` is missing (`throw new Error("AUTH_SECRET is required...")`).
2. **Circle Proxy (`src/app/api/circle/proxy/route.ts`)**
   - Strict method + path allowlist: `POST` only and `path === "/v1/stablecoinKits/swap"` only (blocks arbitrary Circle API SSRF/key abuse with `403`).
   - Enforces `64 KB` max body (`readLimitedText`) + JSON validation + IP rate limit (`60 req/min`).
3. **JSON-RPC Proxy (`src/app/api/rpc/route.ts`)**
   - Chain allowlist (`chainKey`) prevents arbitrary upstream URL injection; IP rate limit (`600 req/min`); write calls routed only to `eth_chainId`-verified healthy upstreams without blind retries.
4. **KyberCross & KyberSwap Proxies (`src/app/api/kybercross/route.ts`, `src/app/api/kyberswap/route.ts`)**
   - Keeps `KYBERSWAP_API_KEY` server-side; Zod-validates addresses, decimals, and base-unit integer amounts (`^\d+$`), with `readLimitedJson` (`128 KB`) and IP rate limits.
5. **Uniswap Mainnet Swap Gate (`src/app/api/uniswap/swap/route.ts`, `src/blockchain/uniswap-mainnet-adapter.ts`)**
   - Validates Universal Router 2.1.2 calldata, chain ID (`5042`), sender, minimum output, deadline (`<= 30m`), Permit2 EIP-712 signature, and `eth_call` simulation before returning unsigned transaction data.
6. **Transaction History & Analytics (`src/app/api/transactions/route.ts`, `src/lib/protocol-volume.ts`)**
   - `GET /api/transactions` enforces authenticated SIWE session (`401` otherwise) so one user cannot read another wallet's server history.
   - Router volume (`ingestArcTxHash`) decodes confirmed on-chain receipts from Arc RPC (`OrdenFiAction` / `SwapExecutedV2`), preventing arbitrary volume inflation on router events.

---

## 3. Hardening Notes (Low / Informational)

| ID | Component | Observation | Risk | Recommended Hardening |
|---|---|---|---|---|
| `OF-API-01` | `src/app/api/transactions/route.ts` (`POST`) | Accepts unauthenticated `walletAddress` fallback when SIWE is optional; router events are on-chain verified, but bypass-route rows in `mergeRecordedLiveTxVolume` rely on stored `txHash` + `amount`. | Low / Informational | Verify `txHash` receipt on-chain (`status === "success"`) before persisting or counting non-router bypass transactions. |
| `OF-DEP-01` | `package.json` (`npm audit --omit=dev`) | 9 transitive advisories (`ws`, `websocket-driver`) via `viem` / `ethers` / `@circle-fin/modular-wallets-core`. | Low (client/server transitive) | Upgrade `@circle-fin/modular-wallets-core` and `viem` once upstream non-breaking releases patch `ws`. |
