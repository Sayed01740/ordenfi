## Does Ordenfi hold my money?

No, with two exceptions that you choose. Money in an [escrow](/docs/escrow) is held by a contract until it is released or refunded. Money in an [Auto-Pilot](/docs/auto-pilot) vault is in a separate wallet whose key is stored in your browser, and Kona can spend it up to your limit. Everything else stays in your own wallet until you sign.

## Has Ordenfi been audited?

No external firm has audited the contracts. They have automated tests, fuzz tests and static analysis, which find some problems but do not replace an audit. See [Security and risks](/docs/security).

## Do I need ETH?

Not on Arc. Gas is paid in USDC. If you bridge from another chain, you need that chain's gas token there.

## Does Ordenfi find the best price?

It compares KyberSwap, Uniswap and LI.FI and ranks them after gas. It does not check every market, so it cannot promise the best price anywhere.

## Can I set a limit order or a repeating buy?

No. Those features were removed in December 2026 because they did not run on their own while the app was closed.

## Can I cancel a payment?

Not after Arc confirms it. You can ask the recipient to send it back.

## Is my activity private?

Transactions on Arc are public. Saved lists and invoices stay in your browser. Messages to Kona go to an AI provider.

## Which countries can use it?

Rules differ by country, and some services inside the app, such as buying USDC, may not be available everywhere. You are responsible for following local law.

## Is the code open?

Yes, under the MIT license on [GitHub](https://github.com/Sayed01740/ordenfi).
