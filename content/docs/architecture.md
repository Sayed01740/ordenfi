Ordenfi is one Next.js application and a small set of contracts. The browser builds transactions, your wallet signs them, and the server supplies prices and data.

## The parts

| Part | What it does | Talks to |
|---|---|---|
| Browser app | Forms, Kona, saved lists and invoices | API routes, your wallet, Arc |
| API routes | Prices, rate limits and the volume index | KyberSwap, Uniswap, LI.FI, Circle, the AI provider |
| MCP server | Prepares links for AI apps | Arc, KyberSwap |
| Your wallet | Shows each transaction and signs it | Arc |
| Contracts | Swaps, batches and escrow | USDC, exchanges and CCTP on Arc |

## A swap from start to finish

1. The browser asks the API routes for quotes. API keys stay on the server.
2. The app compares the results after gas and checks for a large loss.
3. It builds a call to RouterV3 and simulates it against Arc.
4. Your wallet shows the transaction and you sign it.
5. The router calls the chosen exchange, checks the minimum and pays you.
6. The app watches Arc for the receipt and updates your activity list.

## Where data lives

| Data | Location |
|---|---|
| Money, escrows and payment history | Arc |
| Saved payroll lists and invoices | Your browser |
| Protocol volume and transaction records | Ordenfi's database |
| Keys to your wallet | Your wallet only |
| Keys to an Auto-Pilot vault | Circle, used by Ordenfi's server |

## Circle services in use

- **CCTP** moves USDC between chains.
- **Developer-Controlled Wallets** hold Auto-Pilot vaults.
- **App Kit** supports the Unified Balance and Buy USDC screens.

## Code map

| Folder | Contents |
|---|---|
| `src/app` | Pages and API routes |
| `src/components` | Screens and forms |
| `src/blockchain` | Quotes, bridging and transaction building |
| `src/ai` | Kona |
| `src/lib/mcp` | MCP tools |
| `contracts` | Solidity source, tests and deployment records |
| `content/docs` | The text of these pages |
