# OrdenFi Post-Quantum Readiness Roadmap

Aligned with Circle's **March 31, 2027** Post-Quantum Readiness Targets (`https://www.circle.com/blog/circles-post-quantum-readiness-targets`) and Arc Network's official Post-Quantum architecture (`https://docs.arc.io/arc/concepts/post-quantum-security`).

## 1. Zero-Breaking-Change Controls Active Today
- **Protocol Inheritance:** OrdenFi relies on Circle CCTP v2, Forwarding Service, Iris Attestation API, and Arc Mainnet (`5042`). As Circle upgrades its minting, relayer, and custody keys ahead of March 31, 2027, OrdenFi inherits those upgrades with zero breaking changes.
- **Transport Protection (`X25519MLKEM768`):** `ordenfi.xyz` sits behind Cloudflare TLS 1.3; keep Post-Quantum Hybrid Key Agreement (`X25519MLKEM768`) enabled in Cloudflare SSL/TLS settings to mitigate harvest-now, decrypt-later threats.
- **Admin Key Rotation Readiness:** `OrdenFiRouter`, `OrdenFiDisperse`, and `OrdenFiEscrow` support `transferOwnership`, enabling clean admin key rotation to multisig or PQ-ready signers without contract redeployment.
- **Zero Cleartext Secret Exposure:** No private keys or unhashed sensitive user secrets are logged on-chain or in analytics.

## 2. Available on Arc Mainnet (Future Opt-in Integration)
- **PQ Signature Verify Precompile (`0x1800000000000000000000000000000000000004`):** Live on Arc Mainnet for `SLH-DSA-SHA2-128s` (NIST FIPS 205) verification.
- Can be integrated later as an **opt-in PQ Guardian / 2FA** module for high-value escrow or treasury approvals without altering the default 1-click user workflow.

## 3. Ecosystem Milestones (2027+)
- **Native PQ Wallet Signing (`EIP-8141` Frame Transactions):** `src/sdk/wallet-adapter.ts` and `src/blockchain/eip5792-batch.ts` isolate wallet RPC calls so native PQ transaction signing can be plugged in once finalized on Arc and browser wallets.
- **Arc Privacy Sector (APS):** Confidential execution with HPKE + X-Wing KEM (`X25519 + ML-KEM-768`) once launched on Arc Mainnet.
