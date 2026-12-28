Auto-Pilot lets Kona send small payments without asking your wallet each time. It is off by default and most people do not need it.

## How it works

Turning it on gives you a separate wallet called a vault. You move USDC into it, and Kona can spend from that vault up to your limit per transaction. Your main wallet is never used without a signature.

- The default limit is 5 USDC per transaction. You can change it.
- The limit applies to each transaction, not to a day. Several payments can add up to more.
- You can withdraw the vault's USDC to your main wallet at any time.

## Understand the trade-off

> [!WARNING]
> The vault is not self-custody. Its keys are managed through Circle Developer-Controlled Wallets, and Ordenfi's server asks Circle to sign. Keep only an amount you can afford to lose.

This is different from the rest of Ordenfi, where only your own wallet can move your money.

## Turn it off

Withdraw the balance first, then switch Auto-Pilot off. Turning it off stops Kona from spending but leaves any remaining USDC in the vault.
