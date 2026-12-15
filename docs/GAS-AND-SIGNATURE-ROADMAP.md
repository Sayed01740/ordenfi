# Gas & Single-Signature Optimization Roadmap

Zero-breaking-change upgrades to minimize wallet signatures and gas fees across OrdenFi workflows.

## Option 1 — Zero-Contract-Change
1. **EIP-5792 `wallet_sendCalls` Batching (Implemented — Dec 2026):**
   - Implemented in `src/blockchain/eip5792-batch.ts` (`trySendBatchCalls`) with automatic EOA fallback.
   - Wired across `src/blockchain/bridge-kit-service.ts`, `src/blockchain/lifi-service.ts`, `src/lib/dapp/disperse.ts`, and `src/blockchain/live-send.ts`.
   - Bundles `ERC20.approve(...)` + router/bridge/swap execution into a single atomic signature on EIP-5792 capable wallets, while falling back transparently to the 2-step `approve -> execute` flow on standard EOA wallets.
2. **Optional Reusable / Capped Approval (Planned):**
   - Update `src/blockchain/bridge-kit-service.ts` and `src/blockchain/lifi-service.ts` to offer an optional user-selected capped allowance instead of approving exact `amount` every time, saving `~0.0012-0.0015 USDC` gas and skipping repeat approval signatures on standard EOA wallets.

## Option 2 — `OrdenFiRouter v2` with EIP-2612 Permit / Permit2 (Planned)
- Add `bridgeWithPermit` / `swapWithPermit` on a future `OrdenFiRouter v2` contract so even the first-time bridge/swap requires zero `approve` transaction gas (1 off-chain permit signature + 1 on-chain tx).
