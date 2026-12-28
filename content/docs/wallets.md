Ordenfi works with browser wallets that support EIP-6963. The wallet window lists MetaMask, Rabby, Phantom, Coinbase Wallet, OKX Wallet, Trust Wallet, Rainbow and Brave Wallet, and it also shows other compatible wallets it finds in your browser.

On a phone, open Ordenfi inside your wallet app's own browser. The wallet window has links that do this.

## What you may be asked to sign

| Request | When | Costs gas |
|---|---|---|
| Transaction | Every payment, swap, bridge or escrow step | Yes |
| Token approval | Before a contract can use an ERC-20 token | Yes |
| Permit signature | Some USDC and EURC swaps, in place of an approval | No |
| Sign-in message | To prove the wallet is yours for account features | No |

Read the amount and the address in your wallet, not only on the page. The wallet shows what will really happen.

## Token approvals

An approval lets a contract move a set amount of one token. Ordenfi asks for either the exact amount or, for stablecoins on some routes, a reusable allowance of up to 1,000. An unlimited approval is used only when you choose it.

You can remove an approval at any time by setting it to zero in your wallet or on the block explorer.

## Recovery phrases

> [!WARNING]
> Ordenfi never asks for your recovery phrase or private key. Nobody from Ordenfi will ask for it by email, chat or phone. If someone does, they are trying to steal from you.
