Arc charges network fees in USDC. Ordenfi adds a fee only where the table says so.

## What each action costs

| Action | Network gas | Ordenfi fee | Other costs |
|---|---|---|---|
| Send | Yes | None | None |
| Swap | Yes | None at present | Pool fees and price impact, included in the quote |
| Batch payment | Yes | None | None |
| Payment link or invoice | Paid by the payer | None | None |
| Escrow | Yes, for each step | 0.5% when the worker is paid | None |
| Bridge | Yes | None | Circle, relayer or LI.FI fees, shown before you sign |

The swap router can charge up to 1%. That fee is set to 0 now. Ordenfi can change it, and the contract does not allow more than 1%.

## Measured gas

Costs are at 30 gwei, the usual price in December 2026. Gas prices change, so treat these as a guide.

| Action | Gas used | Cost in USDC | Basis |
|---|---|---|---|
| Send | 63,000 | 0.0019 | Middle of 29 real transactions |
| Bridge from Arc | 165,000 | 0.0050 | Middle of 8 real transactions |
| Swap | 347,000 | 0.010 | Middle of 63 real transactions |
| Token approval | 39,000 | 0.0012 | Estimate |
| Batch payment to 10 people | 269,000 | 0.0081 | Simulated |
| Batch payment to 50 people | 1,210,000 | 0.036 | Simulated |

The real transactions went through the Ordenfi routers on Arc Mainnet up to block 39,118,311. Ten separate payments would use about 630,000 gas, so a batch of ten uses less than half.

## Work out a cost

```text
cost in USDC = gas used × gas price in gwei ÷ 1,000,000,000
```

Your wallet shows the estimate before you sign. A failed transaction still costs gas.
