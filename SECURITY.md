# Security Policy

## Supported Versions & In-Scope Contracts (Arc Mainnet, Chain ID 5042)

| Component | Address / Scope | Status |
|---|---|---|
| `OrdenFiRouterV3` | `0xA207bB7C8550311A5D255Eb6f78207935f2e7523` | Active (Primary Swap Router) |
| `OrdenFiRouterV2` | `0x0123735279dbF2E327B7ac1071fB470bd72e9CA5` | Active |
| `OrdenFiRouter` | `0x11A77a75f468E57Fa8C009F54764E389B4f3fE32` | Active (Send / Bridge / Legacy Swap) |
| Web App & API | `https://ordenfi.xyz` (`src/app/api/**`) | Active |

## Security Architecture Highlights

- **Non-custodial execution:** All user funds remain in the user's wallet; `OrdenFiRouterV3` resets all ERC-20 and Permit2 allowances to `0` at the end of every swap (`_cleanupV3Input`).
- **Allowlisted targets only:** Router calls revert on any non-allowlisted target (`TargetNotAllowed`).
- **Reentrancy & slippage protection:** `nonReentrant` guard + balance-delta `minAmountOut` verification.
- **Automated verification:** Foundry unit, fuzz (`256 runs`), and stateful invariant (`256 runs / 128,000 calls`) tests plus Slither static analysis run via GitHub Actions.

## Reporting a Vulnerability

If you discover a security vulnerability in OrdenFi's smart contracts, API routes, or frontend:

1. **Do not** disclose the issue publicly or exploit it on mainnet.
2. Open a **GitHub Private Vulnerability Report** under the repository's **Security -> Advisories** tab, or contact the OrdenFi engineering team directly with:
   - Affected contract/endpoint and chain/network
   - Step-by-step reproduction or Foundry PoC
   - Potential impact assessment
3. We aim to acknowledge reports within **24 hours** and provide a remediation timeline within **72 hours**.
