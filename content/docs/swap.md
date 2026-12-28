Swap exchanges one Arc token for another. Ordenfi has no pools of its own. It asks several sources for a price and sends your trade through the one you choose.

## Make a swap

1. Open **Swap** and pick the two tokens.
2. Enter an amount. Quotes load on their own.
3. Check what you receive, the price impact and the minimum received.
4. Confirm in your wallet.

## Where prices come from

| Tab | What it does |
|---|---|
| Auto (Best) | Compares the sources below and ranks them after gas |
| KyberSwap | Aggregates pools on Arc |
| Uniswap | Quotes Uniswap V3 and V4 pools |
| LI.FI | Aggregates pools and exchanges |

Auto compares only these sources at the moment you ask. Another app may find a better price, and prices can move before your trade is included.

## Protection against a bad price

**Price impact.** Every tab compares your quote with a market price. If you would lose 5% or more, the swap button stays off until you tick a box to accept the loss. A new quote asks again.

**Unknown price.** If Ordenfi has no market price for a token, it says so. Check the rate yourself before you continue.

**Slippage.** Slippage is how far the price may move against you before the trade is cancelled. The default is 1% and you can choose from 0.1% to 5%. If the output would be lower than your minimum, the contract reverts and you keep your tokens. You still pay gas.

> [!NOTE]
> Swaps prepared in chat by Kona do not have the 5% check yet. Use the Swap screen for large amounts.

## Tokens that are not in the list

Paste a token's contract address into the search box. Ordenfi reads its name and decimals from Arc. Anyone can create a token, so confirm the address with the project first.

## Approvals

USDC and EURC support signed permits on some routes, so you may not need a separate approval transaction. Other tokens need one approval first. See [Wallets](/docs/wallets).

## On testnet

Arc Testnet has little liquidity. Test swaps can show prices that are far from the market.
