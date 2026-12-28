# Contributing to Ordenfi

Thank you for helping. Small, focused changes are the easiest to review.

## Report a bug

Open an [issue](https://github.com/Sayed01740/ordenfi/issues/new/choose) with the steps, the network and a transaction hash if there is one. Report security problems in private, as described in [SECURITY.md](.github/SECURITY.md).

Never post a recovery phrase, private key or API key.

## Change the docs

The text of [ordenfi.xyz/docs](https://ordenfi.xyz/docs) is in `content/docs`. Edit the Markdown file and open a pull request. The search, `llms.txt` and the Markdown downloads are built from the same files.

To add a page, create `content/docs/<slug>.md` and add it to `src/lib/docs/nav.ts`. Do not put a `#` title in the file. The tests check links, addresses and MCP tool names.

Write only what you have checked in the code or on Arc. Do not describe Ordenfi as audited or promise the best price.

## Change the code

1. Set up the project with the steps in the [README](README.md#run-it-locally).
2. For a large change, open an issue first so we can agree on the approach.
3. Add a test for the behavior you change.
4. Run the checks:

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

For contracts, also run `forge test -vv` in `contracts`.

## Rules for code that moves money

- The user must see the real amount and address before signing.
- Never resend a transaction after it was submitted.
- Use 6 decimals for USDC as a token and 18 for native value on Arc.
- Match tokens by address, never by symbol.
- Keep keys on the server and out of `NEXT_PUBLIC_` variables.

## Pull requests

Explain what changes for the user and how you tested it. Add a screenshot for visual changes. By contributing you agree that your work is under the [MIT license](LICENSE).

Be respectful. Harassment, spam and scam links are removed.
