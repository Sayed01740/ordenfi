An Ordenfi invoice is a link. Your client opens it, checks the details and pays in USDC on Arc Mainnet. The page reads the payment from Arc and changes to paid.

## Create an invoice

1. Open **Receive** and choose **Invoice**.
2. Enter an invoice number, your name or business, and the amount.
3. Add a client name, description and due date if you want them.
4. Check the receiving address and copy the link.

## Invoice status

| Status | Meaning |
|---|---|
| Unpaid | No matching payment found |
| Partly paid | Payments through the link add up to less than the total |
| Paid | Payments through the link cover the total |
| Overdue | The due date has passed without a payment |

> [!NOTE]
> Only payments made through the invoice link are matched. USDC sent straight to your address still arrives, but the invoice stays unpaid.

## What is stored where

- The invoice details are inside the link. Anyone with the link can read them, so leave out private information.
- Your list of invoices is saved in your browser for that wallet. It does not appear on other devices and is lost if you clear site data.
- The payment itself is on Arc and is public.

## Print an invoice

A paid invoice has a **Print or save as PDF** button. Before it is paid, use your browser's print command. An invoice is not a tax document in every country, so check your local rules.
