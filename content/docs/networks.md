Ordenfi runs on Arc. Other chains appear only as sources and destinations in [Bridge](/docs/bridge).

## Network details

| | Arc Mainnet | Arc Testnet |
|---|---|---|
| Chain ID | `5042` | `5042002` |
| Chain ID in hex | `0x13b2` | `0x4cef52` |
| RPC | `https://rpc.mainnet.arc.io` | `https://rpc.testnet.arc.io` |
| Explorer | [explorer.arc.io](https://explorer.arc.io) | [explorer.testnet.arc.io](https://explorer.testnet.arc.io) |
| Gas token | USDC | USDC |
| Test funds | None | [faucet.circle.com](https://faucet.circle.com) |

## Token addresses on Arc Mainnet

| Token | Address | Decimals |
|---|---|---|
| USDC | `0x3600000000000000000000000000000000000000` | 6 |
| EURC | `0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c1` | 6 |
| cirBTC | `0x171A4217b86A807A64eB94757Db6849fb4bDbAA0` | 8 |

> [!WARNING]
> Anyone can create a token called USDC. Compare the address, not the name. Ordenfi never shows another token under the USDC, EURC or cirBTC name.

## USDC has two forms on Arc

USDC is the gas token and also an ERC-20 token. Both use the same balance.

| Form | Decimals | Used by |
|---|---|---|
| Native | 18 | Gas, `msg.value`, `eth_getBalance` |
| ERC-20 | 6 | `transfer`, `approve`, `balanceOf` |

If you write code for Arc, mixing the two makes an amount wrong by a factor of a trillion. Use 6 decimals with the token contract and 18 with native value.

## Add Arc to a wallet by hand

Most wallets add the network when you connect. If yours does not, enter these values:

```text
Network name: Arc Mainnet
RPC URL: https://rpc.mainnet.arc.io
Chain ID: 5042
Currency symbol: USDC
Block explorer: https://explorer.arc.io
```
