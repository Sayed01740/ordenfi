# Ordenfi MCP server

`https://ordenfi.xyz/api/mcp` lets Claude, ChatGPT, Cursor and other [MCP](https://modelcontextprotocol.io) apps work with Ordenfi on Arc. Streamable HTTP, stateless, no sign-in.

**It cannot move money.** It holds no keys. The `prepare_` tools return a link that opens the filled-in form on Ordenfi, where the user checks it and signs with their own wallet.

## Connect

- **Claude / ChatGPT:** add a custom connector with the URL above.
- **Cursor:** `{ "mcpServers": { "ordenfi": { "url": "https://ordenfi.xyz/api/mcp" } } }`
- **Claude Code:** `claude mcp add --transport http ordenfi https://ordenfi.xyz/api/mcp`

## Tools

| Tool | What it does |
|---|---|
| `get_network_info` | Chain ID, explorer, gas token and official token addresses |
| `get_balances` | USDC, EURC and cirBTC balances of an address |
| `get_swap_quote` | Indicative Arc Mainnet quote (KyberSwap) |
| `get_escrow` | Reads an escrow from the contract by task ID |
| `prepare_swap` | Link to a filled-in swap (USDC, EURC, cirBTC) |
| `prepare_payment` | Link to a filled-in USDC payment |
| `prepare_payroll` | Link to a filled-in batch, about 40 payments per link |
| `prepare_escrow` | Link to a filled-in USDC or EURC escrow |

`network` defaults to `mainnet`; pass `testnet` to practise.

## How links work

A draft is stored after `#draft=` in the URL. Browsers do not send that part to the server, so recipients and amounts stay out of our logs. The MCP request itself does contain them; the endpoint does not store or log them.

`src/lib/action-draft.ts` validates each draft twice: when the link is made and again when it is opened, because anyone can write a link. Addresses with a wrong checksum are rejected. A draft made for one network cannot be submitted on the other.

## Code

- `src/app/api/mcp/route.ts`: transport and JSON-RPC
- `src/lib/mcp/tools.ts`: tools
- `src/lib/action-draft.ts`: draft validation and links

## Local testnet server

`node mcp/server.mjs` is an older stdio server for Arc Testnet with network, balance, gas and batch-plan helpers. Use the online server for anything else.
