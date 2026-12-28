Ordenfi has an MCP server, so Claude, ChatGPT, Cursor and other AI apps can check balances, get quotes and prepare payments on Arc.

**It cannot move money.** The server holds no keys. When you ask for a payment, the AI app gives you a link. The link opens a filled-in form in Ordenfi, where you check it and sign with your own wallet.

## Connect

The server address is `https://ordenfi.xyz/api/mcp`. It uses Streamable HTTP and needs no account or API key.

### Claude and ChatGPT

Open the connector settings, add a custom connector and paste the address. Custom connectors may depend on your plan.

### Claude Code

```bash
claude mcp add --transport http ordenfi https://ordenfi.xyz/api/mcp
```

### Cursor

```json
{
  "mcpServers": {
    "ordenfi": { "url": "https://ordenfi.xyz/api/mcp" }
  }
}
```

## Things to ask

```text
What is the USDC balance of 0x… on Arc?
Quote 100 USDC to EURC.
Prepare a payroll: 0x… gets 250 and 0x… gets 400.
Open my saved payroll called "Team".
Make an invoice for 500 USDC, number INV-014, due on 31 January.
Has this invoice been paid? <link>
```

## Tools

| Tool | What it does |
|---|---|
| `get_network_info` | Chain ID, explorer, gas token and token addresses |
| `get_balances` | USDC, EURC and cirBTC balance of an address |
| `get_swap_quote` | Indicative mainnet price from KyberSwap |
| `get_escrow` | Reads one escrow by its task ID |
| `get_invoice_status` | Checks on Arc whether an invoice link was paid |
| `prepare_swap` | Link to a filled-in swap |
| `prepare_payment` | Link to a filled-in USDC payment |
| `prepare_payroll` | Link to a batch, about 40 payments per link |
| `prepare_saved_payroll` | Link that opens a list saved in your browser |
| `prepare_invoice` | Link to a filled-in USDC invoice on mainnet |
| `prepare_escrow` | Link to a filled-in USDC or EURC escrow |

Tools that support testnet use mainnet unless you ask for testnet.

## Stay safe

- Compare every address and amount in the form with what you asked for. AI apps can copy an address wrongly.
- Only open Ordenfi links that start with `https://ordenfi.xyz/`.
- The details sit after the `#` in the link, which browsers do not send to our server. Your AI app does see them.
