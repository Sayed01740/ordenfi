<p align="center">
  <a href="https://ordenfi.xyz"><img src="public/og.png" alt="Ordenfi. Your money. In order." width="720"></a>
</p>

<h1 align="center">Ordenfi</h1>

<p align="center">
  Swap, send, bridge, pay a team, invoice a client and hold money in escrow, with USDC on Arc.<br>
  You sign with your own wallet.
</p>

<p align="center">
  <a href="https://github.com/Sayed01740/ordenfi/actions/workflows/ci.yml"><img src="https://github.com/Sayed01740/ordenfi/actions/workflows/ci.yml/badge.svg" alt="CI status"></a>
  <a href="https://github.com/Sayed01740/ordenfi/actions/workflows/contracts-security-audit.yml"><img src="https://github.com/Sayed01740/ordenfi/actions/workflows/contracts-security-audit.yml/badge.svg" alt="Contract checks status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-b9fa0a" alt="MIT license"></a>
  <a href="https://explorer.arc.io"><img src="https://img.shields.io/badge/Arc_Mainnet-5042-b9fa0a" alt="Arc Mainnet, chain ID 5042"></a>
</p>

<p align="center">
  <a href="https://ordenfi.xyz/app"><strong>Open the app</strong></a> ·
  <a href="https://ordenfi.xyz/docs">Docs</a> ·
  <a href="https://ordenfi.xyz/docs/api">API</a> ·
  <a href="https://ordenfi.xyz/docs/mcp">AI apps</a> ·
  <a href="https://ordenfi.xyz/analytics">Analytics</a> ·
  <a href="https://x.com/ordenfi">X</a>
</p>

> [!IMPORTANT]
> No external firm has audited the contracts. Read [what you have to trust](https://ordenfi.xyz/docs/security) before you use large amounts.

## What it does

| | |
|---|---|
| **[Swap](https://ordenfi.xyz/docs/swap)** | Compares KyberSwap, Uniswap V3 and V4, and LI.FI after gas. A loss of 5% or more has to be accepted first |
| **[Send](https://ordenfi.xyz/docs/send)** | USDC, EURC and cirBTC, or pay in one token and deliver another |
| **[Bridge](https://ordenfi.xyz/docs/bridge)** | USDC between Arc and other chains with Circle CCTP |
| **[Batch payments](https://ordenfi.xyz/docs/batch-payments)** | Up to 200 people with one signature, from a saved list or a CSV |
| **[Invoices](https://ordenfi.xyz/docs/invoices)** | A link that reads its paid status from Arc |
| **[Receipts](https://ordenfi.xyz/docs/receipts)** | Printable receipts and a monthly CSV |
| **[Escrow](https://ordenfi.xyz/docs/escrow)** | Holds USDC or EURC until work is delivered |
| **[Kona](https://ordenfi.xyz/docs/kona)** | An assistant that prepares payments for you to approve |

Arc charges gas in USDC. A send costs about $0.002 and a swap about $0.011 ([measured in December 2026](https://ordenfi.xyz/docs/fees)).

## Use it from Claude, ChatGPT or Cursor

Ordenfi has an online MCP server with 11 tools. It holds no keys and cannot move money. It prepares a payment and returns a link, and you sign in your own wallet.

```bash
claude mcp add --transport http ordenfi https://ordenfi.xyz/api/mcp
```

For other apps, add `https://ordenfi.xyz/api/mcp` as a custom connector. The [guide](https://ordenfi.xyz/docs/mcp) lists every tool.

## How it works

```mermaid
flowchart LR
  U[You] --> A[Ordenfi app]
  C[AI app] -->|MCP: prepares a link| A
  A -->|asks for quotes| S[API routes]
  S --> Q[KyberSwap, Uniswap, LI.FI]
  A -->|transaction to review| W[Your wallet]
  W -->|signed| R[Router, Disperse, Escrow on Arc]
  W -->|signed| B[Circle CCTP]
```

The optional Auto-Pilot vault works differently: its key is stored in your browser, and the AI agent signs with it up to a limit you set. It is off by default. [Read the trade-off](https://ordenfi.xyz/docs/auto-pilot).

## Contracts

| Arc Mainnet (5042) | Address |
|---|---|
| OrdenFiRouterV3, current | [`0xa207bb7c8550311a5d255eb6f78207935f2e7523`](https://explorer.arc.io/address/0xa207bb7c8550311a5d255eb6f78207935f2e7523) |
| OrdenFiRouterV2 | [`0x0123735279dbF2E327B7ac1071fB470bd72e9CA5`](https://explorer.arc.io/address/0x0123735279dbF2E327B7ac1071fB470bd72e9CA5) |
| OrdenFiRouter | [`0x11a77a75f468e57fa8c009f54764e389b4f3fe32`](https://explorer.arc.io/address/0x11a77a75f468e57fa8c009f54764e389b4f3fe32) |
| OrdenFiDisperse | [`0x1E24dB5F90a5BaF8e11A4736F835Dfc43dCB23a0`](https://explorer.arc.io/address/0x1E24dB5F90a5BaF8e11A4736F835Dfc43dCB23a0) |
| OrdenFiEscrow | [`0x206ffcc9510E9ffF0F0262D2d7485D8Cc13f023F`](https://explorer.arc.io/address/0x206ffcc9510E9ffF0F0262D2d7485D8Cc13f023F) |
| OrdenFiRegistry | [`0x06B16942e9bcE49b38281704eDBeE4CAE28FD884`](https://explorer.arc.io/address/0x06B16942e9bcE49b38281704eDBeE4CAE28FD884) |

Base and testnet addresses, functions and owner powers are on the [contracts page](https://ordenfi.xyz/docs/contracts). Deployment transactions are in [docs/DEPLOYED.md](docs/DEPLOYED.md).

## Run it locally

You need Node.js 22.

```bash
git clone https://github.com/Sayed01740/ordenfi.git
cd ordenfi
npm install --legacy-peer-deps
cp .env.example .env.local
npm run db:generate
npm run dev
```

Open <http://localhost:3000>. Some features need their own keys in `.env.local`:

| Feature | Variables |
|---|---|
| Uniswap quotes | `UNISWAP_API_KEY` |
| KyberSwap cross-chain routes | `KYBERSWAP_API_KEY` |
| Auto-Pilot vaults held by Circle instead of the browser (not used on ordenfi.xyz) | `CIRCLE_API_KEY`, `CIRCLE_ENTITY_SECRET` |
| Unified Balance and Buy USDC | `KIT_KEY` |
| Kona | `BAZAARLINK_API_KEY`, `BAZAARLINK_BASE_URL`, `BAZAARLINK_MODEL` |
| Analytics and saved transactions | `DATABASE_URL` |

Never commit `.env.local`, and use testnet keys while you develop.

## Test it

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

Contract tests need [Foundry](https://getfoundry.sh):

```bash
cd contracts
git clone --depth 1 --branch v1.16.2 https://github.com/foundry-rs/forge-std lib/forge-std
forge test -vv
```

## Project layout

| Folder | Contents |
|---|---|
| `src/app` | Pages and API routes |
| `src/components` | Screens and forms |
| `src/blockchain` | Quotes, bridging and transaction building |
| `src/ai` | Kona |
| `src/lib/mcp` | MCP tools |
| `content/docs` | Text of [ordenfi.xyz/docs](https://ordenfi.xyz/docs) |
| `contracts` | Solidity source, tests and deployment records |
| `docs` | Internal notes and runbooks, with an [index](docs/README.md) |

## Contribute

Bug reports and pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md). To fix a mistake in the docs, use the **Edit on GitHub** link on the page.

Report security problems in private to support@ordenfi.xyz, as described in [SECURITY.md](.github/SECURITY.md).

## License

[MIT](LICENSE). Ordenfi is an independent project and is not run or endorsed by Circle or Arc.
