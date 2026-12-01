# Security Policy — OrdenFi

## Supported Versions

Security fixes are actively maintained on the `main` and `master` branches powering [https://ordenfi.xyz](https://ordenfi.xyz).

## Security Architecture

- **Primary Wallet Custody:** Standard transfers, swaps, and Circle CCTP v2 bridges are signed locally by the user's connected wallet.
- **Policy-Capped Auto-Pilot Vaults:** Optional Auto-Pilot sub-wallets use Circle Developer-Controlled Wallets isolated from the user's main wallet, with explicit per-transaction USDC limits and 1-click full withdrawal.
- **Secret Isolation:** `CIRCLE_API_KEY`, `CIRCLE_ENTITY_SECRET`, `UNISWAP_API_KEY`, and quote session secrets are stored strictly server-side and never exposed to client bundles.
- **On-Chain & API Guardrails:** Rate limiting, strict Zod schema validation, and fail-closed mainnet feature gates protect all settlement endpoints.

## Reporting a Vulnerability

Please report security issues responsibly via:

- **Email:** [support@ordenfi.xyz](mailto:support@ordenfi.xyz)
- **RFC 9116 Contact:** [https://ordenfi.xyz/.well-known/security.txt](https://ordenfi.xyz/.well-known/security.txt)

Please do not open public GitHub issues for undisclosed vulnerabilities. We aim to acknowledge reports within 24 hours.
