# Security policy

## Report a vulnerability

Email **support@ordenfi.xyz**. Please do not open a public issue or test an exploit on mainnet.

Include:

- the contract address, page or API route
- the network
- steps to reproduce it, or a Foundry test
- what an attacker could do

We aim to reply within 24 hours. There is no paid bug bounty at present.

## In scope

| Component | Address or location |
|---|---|
| OrdenFiRouterV3 | `0xa207bb7c8550311a5d255eb6f78207935f2e7523` |
| OrdenFiRouterV2 | `0x0123735279dbF2E327B7ac1071fB470bd72e9CA5` |
| OrdenFiRouter | `0x11a77a75f468e57fa8c009f54764e389b4f3fe32` |
| OrdenFiDisperse | `0x1E24dB5F90a5BaF8e11A4736F835Dfc43dCB23a0` |
| OrdenFiEscrow | `0x206ffcc9510E9ffF0F0262D2d7485D8Cc13f023F` |
| OrdenFiRegistry | `0x06B16942e9bcE49b38281704eDBeE4CAE28FD884` |
| App, API and MCP server | `https://ordenfi.xyz` |

All addresses are on Arc Mainnet (5042). Only the `main` branch receives fixes.

## Audit status

No external firm has audited Ordenfi. The contracts have unit, fuzz and invariant tests, and GitHub Actions runs Slither, Semgrep and CodeQL. [docs/SECURITY-AUDIT.md](../docs/SECURITY-AUDIT.md) is our own review, not a third-party audit.

What protects users and what they have to trust, including the single owner wallet, is described on the [security page](https://ordenfi.xyz/docs/security).
