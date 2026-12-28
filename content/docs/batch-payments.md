Batch payments send USDC to up to 200 people in one transaction, with one signature. Use it for salaries, contractors, grants or refunds.

## Pay a list

1. Open **Batch Payments**.
2. Add people by hand, paste rows or import a CSV or TSV file up to 256 KB.
3. Fix any row marked with a problem.
4. Review the total and sign.

All payments in the transaction succeed together or fail together. If the batch contract is not available, the app sends the payments one at a time, each with its own signature, and shows the result of each.

## File format

The first row must name the columns. `label` is optional.

```csv
address,amount,label
0x1111111111111111111111111111111111111111,250,Example person A
0x2222222222222222222222222222222222222222,1200.50,Example person B
```

> [!WARNING]
> The addresses above are placeholders. Replace them before you pay anyone.

## Save a list for next month

Give the batch a name and choose **Save list for next time**. When you open it again you can see when it was last paid. If someone in a saved list has a new address, the app warns you, because a changed address is a common sign of fraud. Confirm it with the person another way.

Saved lists stay in your browser for that wallet. They are not on our servers and are lost if you clear site data, so keep your own copy.

## Cost

A batch costs less gas than separate payments. See [Fees and gas](/docs/fees).

## After you pay

Each batch has one receipt for the whole payment and one for each person. See [Receipts and statements](/docs/receipts).
