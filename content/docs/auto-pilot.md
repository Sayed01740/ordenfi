Auto-Pilot lets Kona send, swap and bridge small amounts without asking your wallet each time. It is off by default and most people do not need it.

## How it works

Turning it on creates a separate wallet called an Agent Vault. You move USDC into it, and Kona can spend from that vault up to your limit per transaction. Your main wallet is never used without a signature.

- The default limit is 5 USDC per transaction. You can change it.
- The limit applies to each transaction, not to a day. Several payments can add up to more.
- You can withdraw the vault's USDC to your main wallet at any time, from the browser that holds its key.
- Withdraw moves USDC only. If Kona swapped into another token, swap it back to USDC first.

## Understand the trade-off

> [!WARNING]
> The vault's private key is stored in this browser, without encryption. If you clear the site's data or lose the device and have no backup, the money in the vault is lost. Ordenfi cannot recover it.

Anyone who can read this browser's data, such as a harmful extension or another person using the device, can take the money too. Keep only an amount you can afford to lose. Your main wallet's key is never stored by Ordenfi.

The vault belongs to one browser. If you open Ordenfi on another device, you get a different vault with its own address.

## Back up the key

1. Turn Auto-Pilot on and open the **Transfer Fund** tab.
2. Choose **Backup / Restore**, then **Reveal**.
3. Save the key somewhere private, such as a password manager.

To use the vault in another browser, paste the key in the same place and choose **Restore**. Withdraw the balance of the vault already there first, because restoring replaces its key. Never send the key to anyone. Ordenfi will not ask for it.

## Turn it off

Withdraw the balance first, then switch Auto-Pilot off. Turning it off stops Kona from spending but leaves any remaining USDC in the vault.
