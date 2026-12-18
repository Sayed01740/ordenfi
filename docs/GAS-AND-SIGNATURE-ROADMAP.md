# Gas & Single-Signature Optimization Roadmap

Zero-breaking-change upgrades to minimize wallet signatures and gas fees across OrdenFi workflows.

## Option 1 — Zero-Contract-Change
1. **EIP-5792 `wallet_sendCalls` Batching (Implemented — Dec 2026):**
   - Implemented in `src/blockchain/eip5792-batch.ts` (`trySendBatchCalls`) with automatic EOA fallback.
   - Wired across `src/blockchain/bridge-kit-service.ts`, `src/blockchain/lifi-service.ts`, `src/lib/dapp/disperse.ts`, and `src/blockchain/live-send.ts`.
   - Bundles `ERC20.approve(...)` + router/bridge/swap execution into a single atomic signature on EIP-5792 capable wallets, while falling back transparently to the 2-step `approve -> execute` flow on standard EOA wallets.
2. **Reusable Capped Approval (Implemented — Dec 2026):**
   - Implemented in `src/blockchain/approval-policy.ts` (`resolveApprovalAmount`) and wired into `src/blockchain/bridge-kit-service.ts` and `src/blockchain/lifi-service.ts`.
   - Uses a bounded 1,000-unit reusable cap for 6-decimal stablecoins (`USDC`, `EURC`, `USDT`) — never `uint256 max` — so repeat swaps/bridges on standard EOA wallets skip approval popups and save `~0.0012-0.0015 USDC` gas per transaction. (Configurable via `localStorage` key `agfusion_approval_mode_v1 = "exact"`).

## Option 2 — `OrdenFiRouterV2` + Future Gasless Relayer
- `OrdenFiRouterV2` (`0x0123735279dbF2E327B7ac1071fB470bd72e9CA5`) is deployed & verified on Arc Mainnet with `SwapExecutedV2` telemetry and partner fee sharing.
- Next optional step: add an `OrdenFiSponsoredExecutor` + Relayer endpoint for 100% gasless off-chain Permit2 swaps.
