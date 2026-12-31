> [!WARNING]
> No external firm has audited Ordenfi. Use amounts you can afford to lose, and test with a small payment first.

## What protects you

- **Your wallet signs.** Outside an Auto-Pilot vault, nothing moves without your signature.
- **Minimum output.** The router measures what it received and cancels the swap if it is below your minimum.
- **Allowed exchanges.** The router can call only the exchange contracts on its list.
- **No leftover approvals.** The router clears its own approvals to exchanges at the end of each swap.
- **Loss check.** The Swap screen makes you accept a loss of 5% or more.
- **Token check.** Lookalike tokens cannot take the name of USDC, EURC or cirBTC.
- **No resend.** The app does not send a transaction again after it was submitted.

## What you have to trust

| You trust | Because |
|---|---|
| Ordenfi's owner wallet | One wallet, not a multisig, controls the router settings and decides escrow disputes. [Details](/docs/contracts) |
| Ordenfi's website | A compromised site could show you a harmful transaction. Read what your wallet shows |
| Exchanges and bridges | Swaps and bridges depend on KyberSwap, Uniswap, LI.FI and Circle |
| Your browser and device | Only for money in an [Auto-Pilot](/docs/auto-pilot) vault, because its key is stored there |
| Stablecoin issuers | Circle can freeze USDC and EURC at an address |

## How the code is tested

The contracts have unit, fuzz and invariant tests in Foundry. GitHub Actions also runs Slither, Semgrep and CodeQL. The app has its own test suite and dependency checks. You can read the [test files](https://github.com/Sayed01740/ordenfi/tree/main/contracts/test) and the [workflow runs](https://github.com/Sayed01740/ordenfi/actions).

## Report a vulnerability

Write to support@ordenfi.xyz. Do not open a public issue. Include the contract or page, the steps to reproduce it and the possible effect. There is no paid bug bounty at present.

The contact is also in [security.txt](https://ordenfi.xyz/.well-known/security.txt).

## Protect yourself

- Type `ordenfi.xyz` or use a bookmark. Do not follow links from strangers.
- Confirm a new payment address by phone or in person.
- Keep your recovery phrase offline and never type it into a website.
- Remove approvals you no longer need.
