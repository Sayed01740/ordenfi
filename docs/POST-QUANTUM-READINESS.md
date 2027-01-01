# OrdenFi Post-Quantum Readiness Roadmap

Aligned with Circle's **March 31, 2027** Post-Quantum Readiness Targets (`https://www.circle.com/blog/circles-post-quantum-readiness-targets`) and Arc Network's official Post-Quantum architecture (`https://docs.arc.io/arc/concepts/post-quantum-security`).

## 1. Controls Active Today
- **Protocol Inheritance:** OrdenFi relies on Circle CCTP v2, Forwarding Service, Iris Attestation API, and Arc Mainnet (`5042`). Circle's March 31, 2027 target covers its most sensitive keys (high-value administration, minting, and custody); OrdenFi benefits from that work without managing those keys. Later phases may still require OrdenFi changes: Circle's [roadmap whitepaper](https://6778953.fs1.hubspotusercontent-na1.net/hubfs/6778953/PDFs/quantum_paper.pdf) plans to end ECDSA support in its final phase and warns that this may break existing contracts. ECDSA-only paths here include the optional `permit` in `OrdenFiRouterV3` and SIWE sign-in.
- **Transport Protection (`X25519MLKEM768`):** `ordenfi.xyz` sits behind Cloudflare TLS 1.3; keep Post-Quantum Hybrid Key Agreement (`X25519MLKEM768`) enabled in Cloudflare SSL/TLS settings to mitigate harvest-now, decrypt-later threats.
- **Admin Key Rotation Readiness:** Not every deployed contract can move its admin role to a multisig or PQ-ready smart account:
  - `OrdenFiRouter` (and V2/V3, which inherit it) and `OrdenFiRegistry` can, with `transferOwnership`.
  - `OrdenFiEscrow` cannot as currently deployed on Arc Mainnet (`0x206ffcc9510E9ffF0F0262D2d7485D8Cc13f023F`) and Arc Testnet (`0x3c3E16f6E30f9Df54d9A78e74446cEda2919FB2c`): the deployed bytecode has no arbitrator handover. The current source adds a two-step one (`transferArbitrator`, then `acceptArbitrator` from the new address), which takes effect only with a new deployment.
  - `OrdenFiDisperse` has no owner or admin key, so there is nothing to rotate.
- **Zero Cleartext Secret Exposure:** No private keys or unhashed sensitive user secrets are logged on-chain or in analytics.

## 2. Available on Arc Mainnet (Future Opt-in Integration)
- **PQ Signature Verify Precompile (`0x1800000000000000000000000000000000000004`):** Live on Arc Mainnet for `SLH-DSA-SHA2-128s` (NIST FIPS 205) verification.
- Can be integrated later as an **opt-in PQ Guardian / 2FA** module for high-value escrow or treasury approvals without altering the default 1-click user workflow. Circle labels the interface experimental and recommends pairing it with a classical signature, not relying on it alone.
- **Circle PQ Registry (live, not yet used by OrdenFi):** Links an existing address to a post-quantum public key in a timestamped, append-only record. See the [developer docs](https://developers.circle.com/pq-registry).

  | Contract | Networks | Mainnet | Testnet |
  |---|---|---|---|
  | `PQRegistry` | Arc and other supported EVM chains | `0x878231F41DA08c3F5dE43a3dD552634262De2BD8` | `0x316987154ce657B7Fb0BA56F67Fb784966774A5e` |
  | `PQSignatureLog` | Arc only | `0xE87B0bd9e1e8a2Bee9dF891DbE562d132803CF07` | `0x550167Fa4b0AB26964dbd2f5934C09138b3b9EBB` |

  - **Candidates:** router owner, escrow arbitrator, treasury, and Auto-Pilot wallets. Each address must call `register(scheme, payload)` itself, once per chain. Contracts with no way to make that call, such as the escrow and disperse contracts, cannot register.
  - **Limits:** Registration does not protect funds, validate the key, prove ownership, or guarantee recovery.
  - **Unused wallets:** Registering from a never-used address reveals its classical public key. Use a commit-and-reveal entry in `PQSignatureLog`, submitted from a separate account.
  - **Monitoring:** Someone who compromises a wallet can replace or revoke its registration, so watch `Registered` and `Revoked` events.

## 3. Ecosystem Milestones (2027+)
- **Native PQ Wallet Signing (`EIP-8141` Frame Transactions):** `src/sdk/wallet-adapter.ts` and `src/blockchain/eip5792-batch.ts` isolate wallet RPC calls so native PQ transaction signing can be plugged in once finalized on Arc and browser wallets.
- **Arc Privacy Sector (APS):** Confidential execution with HPKE + X-Wing KEM (`X25519 + ML-KEM-768`) once launched on Arc Mainnet.
