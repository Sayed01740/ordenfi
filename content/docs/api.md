These endpoints are public and need no key. The base address is `https://ordenfi.xyz`. Limits are on [Errors and limits](/docs/errors-and-limits).

> [!NOTE]
> The endpoints return prices and unsigned transaction data. They cannot sign or send anything. They have no uptime guarantee, and prices are indicative until a trade is confirmed on Arc.

## Get a swap quote

`GET /api/kyberswap/route`

Returns a KyberSwap route on Arc Mainnet.

| Parameter | Required | Description |
|---|---|---|
| `tokenIn` | Yes | Address of the token you pay with |
| `tokenOut` | Yes | Address of the token you receive |
| `amountIn` | Yes | Whole number in the token's smallest unit. 1 USDC is `1000000` |
| `includedSources` | No | Comma-separated list of exchanges to use |

```bash
curl "https://ordenfi.xyz/api/kyberswap/route?tokenIn=0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c1&tokenOut=0x3600000000000000000000000000000000000000&amountIn=1000000"
```

The response is shortened here:

```json
{
  "code": 0,
  "message": "successfully",
  "data": {
    "routeSummary": {
      "tokenIn": "0xbef5f6d51cb62b58e6a8f77868681825c6fe21c1",
      "amountIn": "1000000",
      "amountInUsd": "1.0679894422171112",
      "tokenOut": "0x3600000000000000000000000000000000000000",
      "amountOut": "1068854",
      "amountOutUsd": "1.0686932789297376",
      "gas": "330498",
      "gasUsd": "0.009814314622578667",
      "route": []
    }
  }
}
```

## Build a swap transaction

`POST /api/kyberswap/route`

Turns a route into transaction data. Send the `routeSummary` from the quote without changing it.

| Field | Required | Description |
|---|---|---|
| `routeSummary` | Yes | The object returned by the quote |
| `sender` | Yes | Address that will send the transaction |
| `recipient` | No | Address that receives the output. Defaults to `sender` |
| `slippageTolerance` | No | Basis points from 10 to 500. Defaults to 100 |

Simulate the result with `eth_call` before you ask a user to sign it.

## Get a Uniswap quote

`POST /api/uniswap/quote`

| Field | Required | Description |
|---|---|---|
| `address` | Yes | Wallet that will make the swap |
| `chainId` | Yes | `5042` |
| `tokenIn`, `tokenOut` | Yes | `USDC`, `EURC`, `cirBTC` or a token address |
| `amount` | Yes | Decimal amount as text, such as `"10.5"` |
| `slippageBps` | No | From 10 to 500. Defaults to 100 |

## Testnet quote

`GET /api/v1/swap/quote`

Returns an Arc Testnet quote when you pass `chain=Arc_Testnet`. It does not serve mainnet, where you should use `/api/kyberswap/route`.

| Parameter | Required | Description |
|---|---|---|
| `chain` | Yes | `Arc_Testnet` |
| `amount` | Yes | Decimal amount, such as `10` |
| `tokenIn`, `tokenOut` | No | Symbols. Default to `USDC` and `EURC` |
| `slippageBps` | No | From 10 to 500. Defaults to 100 |
| `partnerFeeBps` | No | From 0 to 100, to preview a partner fee |
| `partnerRecipient` | With a partner fee | Address that would receive the partner fee |

## Cross-chain routes

`GET /api/kybercross?action=networks` lists supported networks. `action=providers` lists bridges, and `action=status&txHash=0x…` returns the state of a transfer.

`POST /api/kybercross` accepts `quote`, `build` or `quote-and-build` in the `action` field. A quote needs `from_chain`, `from_token`, `from_token_decimals`, `from_address`, `to_chain`, `to_token`, `to_token_decimals` and `amount` in the smallest unit.

Arc may not be in the network list. Check it before you build on this endpoint.

## Protocol volume

`GET /api/analytics/protocol-volume`

Volume recorded through Ordenfi's contracts on Arc, in USDC.

| Field in `data` | Description |
|---|---|
| `totalUsdc` | All recorded volume |
| `swapUsdc`, `sendUsdc`, `bridgeUsdc`, `agentUsdc` | Volume by type |
| `lastScannedBlock`, `latestChainBlock` | How far the index has read |
| `catchingUp`, `degraded` | `true` if the numbers may be behind |
| `updatedAt` | Time of the last update |

## Token list

`GET /api/lifi/tokens?chains=5042`

Tokens on the given chains with address, decimals and logo. A token being in the list does not mean it is safe.

## MCP

`POST /api/mcp` is for AI apps. See [Claude, ChatGPT and Cursor](/docs/mcp).
