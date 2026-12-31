## My transaction is pending

Do not send it again. Open it on the [explorer](https://explorer.arc.io) and look at its status.

- **Success:** it worked. Reload the page to update your balance.
- **Failed:** nothing was transferred, but gas was used.
- **Not found:** your wallet may not have sent it. Check the wallet's own activity list.

## My swap failed

| Message or symptom | What to do |
|---|---|
| Slippage or minimum received | The price moved. Get a new quote, or raise slippage a little |
| Not enough USDC for gas | Keep at least 0.05 USDC in the wallet |
| Quote expired | Refresh the quote and confirm sooner |
| No route found | Try a smaller amount or a different tab |
| The button is off and a loss is shown | You would lose 5% or more. Try a smaller amount or another pair |

## My wallet is on the wrong network

Choose the network button in the app and approve the switch. If the wallet refuses, add Arc by hand with the values on [Networks and tokens](/docs/networks).

## My wallet does not appear

1. Unlock the wallet extension and reload the page.
2. Turn off other wallet extensions if they conflict.
3. On a phone, open Ordenfi inside the wallet app's browser.

## Rabby says "Listed by: None"

Rabby shows this, and "Site popularity: Very Low", for sites that are new to it. [Wallets](/docs/wallets) explains both notices and what to check before you connect.

## My bridge stopped

Do not start a second transfer. Open it in your activity list and choose **Resume bridge** or retry. More detail is on [Bridge](/docs/bridge).

## My invoice still says unpaid

The client may have sent USDC straight to your address, not through the invoice link. Check your wallet's activity on the explorer. Only payments through the link are matched.

## My saved lists or invoices are missing

They are stored in one browser, for one wallet. Check that you are using the same browser, profile and wallet address. If site data was cleared, they cannot be restored.

## Get help

Write to support@ordenfi.xyz with the transaction hash, the network and what you expected. Support will never ask for your recovery phrase or for a payment.
