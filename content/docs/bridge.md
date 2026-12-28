Bridge moves USDC between Arc and other chains. It uses Circle's Cross-Chain Transfer Protocol (CCTP): USDC is burned on the first chain and minted on the second, so you always hold USDC issued by Circle.

## Move USDC

1. Open **Bridge** and choose the source and destination.
2. Enter an amount and pick how it settles.
3. Review the fees and confirm in your wallet.
4. Keep the page open while Circle confirms the burn. The steps update as they finish.

## Supported chains

Arc, Base, Ethereum, Arbitrum, Optimism, Polygon, Avalanche, Unichain, Linea, HyperEVM and World Chain. You can also send to Sui.

## Settlement options

| Option | Who finishes the transfer | Cost |
|---|---|---|
| Automatic mint | Circle's relayer mints for you | Relayer fee, shown before you sign |
| Manual mint | You sign a second transaction on the destination | Gas on the destination chain |
| LI.FI route | A route found by LI.FI | Shown in the quote |

With manual mint you need the destination chain's own gas token.

## If a transfer stops halfway

Your USDC is not lost once it has been burned. Circle keeps a signed record that allows the mint.

1. Do not start a second transfer.
2. Open the transfer in your activity list.
3. Choose **Resume bridge** or retry, then follow the remaining step.

If it still does not finish, write to support@ordenfi.xyz with the source transaction hash. Never share your recovery phrase.
