import { keccak256, toHex, type Address } from "viem";
import { createArcReadClient, durableChainFact, withArcRpc } from "@/lib/arc-rpc-server";
import { getOrdenFiRouterAddress } from "@/lib/dapp/router";
import { refFromTag, type InvoicePayment } from "@/lib/invoice";

const ACTION_EVENT = {
  type: "event",
  name: "OrdenFiAction",
  inputs: [
    { name: "user", type: "address", indexed: true },
    { name: "actionType", type: "bytes32", indexed: true },
    { name: "tokenIn", type: "address", indexed: true },
    { name: "recipient", type: "address", indexed: false },
    { name: "amountIn", type: "uint256", indexed: false },
    { name: "tag", type: "string", indexed: false },
  ],
} as const;
const SEND_NATIVE = keccak256(toHex("SEND_NATIVE"));

/** Invoices did not exist before this block, so an older start is pointless. */
export const FIRST_INVOICE_BLOCK = 38_610_000;
/** Widest log range the Arc RPC accepts. Ranges sit on a fixed grid so every request shares them. */
const RANGE = 10_000;
/** RPC nodes can trail each other, so only ranges this far behind the head are kept. */
const SETTLED_DEPTH = 200;
const STEP = 8;
const TIME_BUDGET_MS = 6_000;

async function readRange(router: Address, from: number, to: number): Promise<InvoicePayment[]> {
  const client = createArcReadClient();
  const logs = await withArcRpc(() =>
    client.getLogs({ address: router, event: ACTION_EVENT, args: { actionType: SEND_NATIVE }, fromBlock: BigInt(from), toBlock: BigInt(to), strict: true }),
  );
  const payments: InvoicePayment[] = [];
  for (const log of logs) {
    const ref = refFromTag(log.args.tag);
    if (!ref || log.removed) continue;
    const block = await withArcRpc(() => client.getBlock({ blockNumber: log.blockNumber }));
    payments.push({
      ref,
      to: log.args.recipient,
      payer: log.args.user,
      amount: log.args.amountIn.toString(),
      txHash: log.transactionHash,
      block: Number(log.blockNumber),
      paidAt: new Date(Number(block.timestamp) * 1000).toISOString(),
    });
  }
  return payments;
}

export type InvoicePaymentPage = {
  payments: InvoicePayment[];
  /** Continue from here. Everything earlier is settled and has been read. */
  next: number;
  /** False when the time budget ran out before reaching the head. */
  complete: boolean;
};

/** Reads page after page up to the head. Throws rather than return an unfinished search, which would look like "unpaid". */
export async function readAllInvoicePayments(fromBlock: number, maxPages = 3): Promise<InvoicePayment[]> {
  const payments: InvoicePayment[] = [];
  let next = fromBlock;
  for (let i = 0; i < maxPages; i++) {
    const page = await readInvoicePayments(next);
    payments.push(...page.payments);
    next = page.next;
    if (page.complete) return payments;
  }
  throw new Error("payment_search_incomplete");
}

/** Every invoice payment since a block. It is public chain data, and asking for all of it does not reveal which invoice is of interest. */
export async function readInvoicePayments(fromBlock: number): Promise<InvoicePaymentPage> {
  const router = getOrdenFiRouterAddress(true);
  if (!router) throw new Error("router_not_configured");
  const head = Number(await withArcRpc(() => createArcReadClient().getBlockNumber()));
  const payments: InvoicePayment[] = [];
  const startedAt = Date.now();
  let next = Math.floor(Math.max(fromBlock, FIRST_INVOICE_BLOCK) / RANGE) * RANGE;

  while (next + RANGE - 1 <= head - SETTLED_DEPTH) {
    if (Date.now() - startedAt >= TIME_BUDGET_MS) return { payments, next, complete: false };
    const starts: number[] = [];
    for (let from = next; from + RANGE - 1 <= head - SETTLED_DEPTH && starts.length < STEP; from += RANGE) starts.push(from);
    const ranges = await Promise.all(
      starts.map((from) => durableChainFact(`invoice-payments:${router.toLowerCase()}:${from}`, () => readRange(router, from, from + RANGE - 1))),
    );
    payments.push(...ranges.flat());
    next += starts.length * RANGE;
  }
  for (let from = next; from <= head; from += RANGE) payments.push(...(await readRange(router, from, Math.min(from + RANGE - 1, head))));
  return { payments, next, complete: true };
}
