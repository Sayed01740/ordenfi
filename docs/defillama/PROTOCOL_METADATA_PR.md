# DefiLlama profile and wallet listing requests

Checked on 31 December 2026. The payment volume pull request is open. The texts below are ready to paste and have not been sent.

## Where things stand

| Item | Now | Who can change it |
|---|---|---|
| DefiLlama listing | Live, id `9584`, since 5 December 2026 | Done |
| X and GitHub links | Present | Done |
| Website link (`url`) | Empty | DefiLlama. It adds links [after some time or traction](https://docs.llama.fi/list-your-project/how-to-update-project-metadata), and a reviewer said the same about Ordenfi on 18 December |
| Description | One vague line | Correction 1 |
| Category | AI Agents | Keep |
| Rabby "Listed by" | Empty list | A directory that Rabby reads |
| Rabby "Site popularity" | `very_low` | Real use only. Rabby says it cannot edit this |

Rabby's connect window shows both notices. MetaMask's window does not have these two lines, and `ordenfi.xyz` is not on MetaMask's phishing list.

Rabby takes "Listed by" from its own service (`third_party_collect_list`). Two sources are confirmed: DeBank (shown for achswap.app) and DappRadar (shown in [this Rabby reply](https://github.com/RabbyHub/Rabby/issues/3221)). DefiLlama is not confirmed as a source. Ordenfi is on DefiLlama and the list is still empty.

## What people do on Ordenfi

Counted from the contracts on Arc, from launch to block 39,260,199 (31 December 2026):

| Activity | Value in USDC | On DefiLlama |
|---|---|---|
| Swaps | About 467 | Yes |
| Sends and invoice payments | About 263, plus 9.2 EURC, from 24 wallets | Waiting for review: [pull request 12618](https://github.com/DefiLlama/dimension-adapters/pull/12618) |
| Bridge from Arc | About 150, from 4 wallets | No, see section 4 |
| Batch payments | 6 | Waiting for review: [pull request 12618](https://github.com/DefiLlama/dimension-adapters/pull/12618) |
| Escrow | 1.05 held, one small payout | Yes, as TVL |

## 1. DefiLlama correction

Open [Metadata corrections](https://defillama.com/protocol-correction) with the project team account, choose Ordenfi and select **Suggest edit**. The fallback is an email to metadata@defillama.com from the ordenfi.xyz address.

**Description**

> AI agent app for USDC on Arc. Type what you want, and the agent finds the route and prepares sends, swaps and bridges for wallet approval. With Auto-Pilot on, it runs them from a separate agent wallet, up to a limit per transaction. Also has batch payments, invoices and escrow.

**Category**

> AI Agents (no change)

**Website**

> https://ordenfi.xyz

**Reason**

> The current description does not say what the product does. The new one describes the live AI agent and the actions it can take: send, swap and bridge. The category stays AI Agents. Please also add the website link when the listing qualifies for one.

**Evidence**

- https://ordenfi.xyz/docs/kona
- https://ordenfi.xyz/docs/auto-pilot
- https://ordenfi.xyz/docs/send
- https://ordenfi.xyz/docs/batch-payments
- https://ordenfi.xyz/docs/bridge
- https://ordenfi.xyz/docs/swap
- https://ordenfi.xyz/docs/contracts
- https://github.com/DefiLlama/dimension-adapters/blob/master/aggregators/ordenfi/index.ts
- https://github.com/Sayed01740/ordenfi

Do not send an audit link. No external firm has audited the contracts, and `SECURITY.md` is a policy, not an audit.

## 2. Follow-up to Rabby

Post on [RabbyHub/Rabby issue 4383](https://github.com/RabbyHub/Rabby/issues/4383), which was closed without a reply.

> Thanks for reviewing. We understand that site popularity follows real usage and cannot be edited, so this is only about "Listed by".
>
> Ordenfi has been listed on DefiLlama since 5 December 2026: https://defillama.com/protocol/ordenfi
>
> In issue 4067 you pointed another project to https://debank.com/proposal. That page returns 404 for us, both in the address bar and through older proposal links. Where should a protocol on Arc (chain ID 5042) apply for a DeBank listing now? And does "Listed by" read DefiLlama?
>
> Website: https://ordenfi.xyz
> Contracts: https://ordenfi.xyz/docs/contracts
> Source: https://github.com/Sayed01740/ordenfi

## 3. Do not do these

- Do not buy traffic or run bots to raise the popularity level.
- Do not move money in and out of escrow or swap with yourself to raise TVL or volume.
- Do not tell users to press "Ignore all". The [wallet docs](https://ordenfi.xyz/docs/wallets) explain the notices instead.
- Do not pay a service that promises to remove wallet warnings.
- Do not connect a wallet to DappRadar to submit. It announced its closure in November 2025, and the site now online has no submission page we could find.

## 4. Later, when it is true

- **Bridge volume:** DefiLlama removed the bridge adapter from [our pull request](https://github.com/DefiLlama/dimension-adapters/pull/11793) because it counted CCTP only. Send it again once more than one bridge is recorded on-chain.
- **Escrow fees:** the 0.5% escrow fee is not in the fees adapter. One escrow has paid out so far, so the fee is close to zero. Add it when escrows pay out regularly.
- **Audit:** add the report link after an external audit.
