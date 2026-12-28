Escrow holds USDC or EURC in a contract while work is done. The client funds it, the worker submits proof, and the client releases the money.

## How it works

1. **Create.** The client enters the worker's address, amount, deadline and a description, then funds the escrow.
2. **Submit.** The worker adds a link or hash as proof of the work.
3. **Release.** The client releases the payment. The client can also release before proof is submitted.

## If something goes wrong

| Situation | What happens |
|---|---|
| Deadline passes and no proof was submitted | Anyone can trigger a full refund to the client |
| Proof was submitted and the client does nothing | The money stays in escrow. Either side can open a dispute |
| Either side opens a dispute | The arbiter pays the worker or refunds the client |

> [!WARNING]
> Ordenfi is the arbiter for every escrow, using a single wallet. It can only decide disputed escrows, and only by paying the worker or refunding the client. Do not use escrow if you are not comfortable with that.

## Fee

The contract keeps 0.5% when the worker is paid. Refunds have no fee. The contract limits the fee to 5%, and Ordenfi can change it within that limit, including for escrows that are already open.

## Good practice

- Set a deadline with room for delays. The app allows 1 hour to 1 year.
- Write down what counts as finished before you fund it.
- Descriptions and proof links are stored on Arc and are public.
