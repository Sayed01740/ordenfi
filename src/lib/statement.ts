import { formatUnits } from "viem";
import { csvSafe } from "@/lib/dapp/accounting-export";
import { explorerTxUrl } from "@/lib/arc-chain";
import { formatFee, netChanges, readPayment, receiptPath, type ChainReceipt } from "@/lib/payment-receipt";
import type { InvoicePayment } from "@/lib/invoice";
import type { SavedInvoice } from "@/lib/invoice-store";
import { isValidTxHash } from "@/lib/tx-verify";
import type { TransactionRecord } from "@/types";

/** One transaction to look up on Arc, with what this browser knows about it. */
export type StatementSource = { hash: string; type: TransactionRecord["type"]; note: string; at: string; /** An extra step such as an approval. Its hash may be a wallet reference that Arc never sees. */ step?: boolean };
export type StatementRow = { time: string; type: string; token: string; amount: string; name: string; address: string; note: string; hash: string; receipt: boolean };

const DAY_MS = 86_400_000;
const isMainnet = (chain?: string) => chain === "Arc" || chain === "Arc_Mainnet";

function arcHash(tx: TransactionRecord): string | undefined {
  if (tx.type !== "bridge") return isMainnet(tx.fromChain ?? tx.toChain) ? tx.txHash : undefined;
  if (isMainnet(tx.toChain)) return tx.bridgeState?.destinationTxHash ?? tx.txHash;
  // A finished bridge out of Arc carries the other chain's hash; the Arc side is the burn.
  const burn = (tx.bridgeResult as { burnTxHash?: unknown } | undefined)?.burnTxHash;
  return isMainnet(tx.fromChain) ? (typeof burn === "string" ? burn : tx.bridgeState?.burnTxHash ?? tx.txHash) : undefined;
}

/** Transactions that Arc Mainnet may have recorded, each once. The chain decides which of them count. */
export function statementSources(transactions: readonly TransactionRecord[], invoices: readonly SavedInvoice[]): StatementSource[] {
  const sources = new Map<string, StatementSource>();
  const add = (hash: string | undefined, source: Omit<StatementSource, "hash">) => {
    if (hash && isValidTxHash(hash) && !sources.has(hash.toLowerCase())) sources.set(hash.toLowerCase(), { hash: hash.toLowerCase(), ...source });
  };
  for (const { invoice, payments } of invoices) {
    for (const payment of payments as InvoicePayment[]) add(payment.txHash, { type: "send", note: `Invoice ${invoice.number}`, at: payment.paidAt });
  }
  for (const tx of transactions) {
    if (tx.executionMode === "demo" || Number.isNaN(Date.parse(tx.createdAt))) continue;
    const note = tx.type === "swap" ? `${tx.token} to ${tx.tokenOut ?? "token"}`
      : tx.type === "bridge" ? `${(tx.fromChain ?? "").replace(/_/g, " ")} to ${(tx.toChain ?? "").replace(/_/g, " ")}`
        : tx.recipientLabel ?? "";
    add(arcHash(tx), { type: tx.type, note, at: tx.createdAt });
  }
  // Approvals are separate transactions with their own fee. Added last so the payment itself keeps its hash.
  for (const tx of transactions) {
    if (tx.executionMode === "demo" || Number.isNaN(Date.parse(tx.createdAt))) continue;
    const extra = tx.type === "bridge"
      ? (isMainnet(tx.fromChain) ? [tx.bridgeState?.approvalTxHash] : [])
      : (isMainnet(tx.fromChain ?? tx.toChain) ? (tx.steps ?? []).map((step) => step.txHash) : []);
    for (const hash of extra) add(hash, { type: tx.type, note: "Approval or extra step", at: tx.createdAt, step: true });
  }
  return [...sources.values()];
}

/** UTC months with activity, newest first, always including the current one. */
export function statementMonths(sources: readonly StatementSource[], now = new Date()): string[] {
  return [...new Set([now.toISOString(), ...sources.map((s) => new Date(s.at).toISOString())].map((iso) => iso.slice(0, 7)))].sort().reverse();
}

/** The app's own time can differ slightly from the block's, so look a day either side. */
export function sourcesNear(sources: readonly StatementSource[], month: string): StatementSource[] {
  const [year, m] = month.split("-").map(Number);
  const from = Date.UTC(year, m - 1, 1) - DAY_MS;
  const to = Date.UTC(year, m, 1) + DAY_MS;
  return sources.filter((s) => Date.parse(s.at) >= from && Date.parse(s.at) < to);
}

const TYPE_LABEL: Record<TransactionRecord["type"], string> = { send: "Payment", swap: "Swap", bridge: "Bridge", unified_spend: "Payment", deploy: "Contract" };

/** How one transaction changed this wallet. Amounts and times come from Arc, never from the browser's history. */
export function statementRows(wallet: string, receipt: ChainReceipt, source: StatementSource, names: ReadonlyMap<string, string>): StatementRow[] {
  const me = wallet.toLowerCase();
  const base = { time: receipt.time, note: source.note, hash: receipt.hash };
  const rows: StatementRow[] = [];
  const payment = readPayment(receipt);
  if (payment?.payer === me) {
    for (const { address, amount } of payment.recipients) {
      rows.push({ ...base, type: "Payment", token: payment.token, amount: `-${formatUnits(amount, payment.decimals)}`, name: names.get(address) ?? "", address, receipt: true });
    }
  } else {
    for (const [token, { decimals, net }] of netChanges(receipt)) {
      const amount = net.get(me);
      if (!amount) continue;
      const payer = payment ? payment.payer : "";
      const type = payment ? "Received" : TYPE_LABEL[source.type];
      rows.push({ ...base, type, token, amount: formatUnits(amount, decimals), name: names.get(payer) ?? "", address: payer, receipt: Boolean(payment) });
    }
  }
  if (receipt.sender === me && receipt.fee > 0n) {
    rows.push({ ...base, type: "Network fee", token: "USDC", amount: `-${formatFee(receipt.fee)}`, name: "", address: "", note: receipt.success ? source.note : "Failed transaction", receipt: false });
  }
  return rows;
}

const HEADERS = ["Date (UTC)", "Type", "Token", "Amount", "Name", "Address", "Note", "Network", "Transaction", "Explorer", "Receipt"];

export function statementCsv(rows: readonly StatementRow[], origin: string): string {
  const lines = [...rows].sort((a, b) => a.time.localeCompare(b.time)).map((row) => [
    csvSafe(row.time.slice(0, 19).replace("T", " ")),
    csvSafe(row.type),
    csvSafe(row.token),
    // Left bare so spreadsheets read money going out as a number.
    row.amount,
    csvSafe(row.name),
    csvSafe(row.address),
    csvSafe(row.note),
    csvSafe("Arc Mainnet"),
    csvSafe(row.hash),
    csvSafe(explorerTxUrl(row.hash, 5042)),
    csvSafe(row.receipt ? `${origin}${receiptPath({ hash: row.hash, network: "Arc_Mainnet", to: row.type === "Payment" ? row.address : undefined })}` : ""),
  ].join(","));
  return [HEADERS.map(csvSafe).join(","), ...lines].join("\r\n");
}

/** Reads every transaction, a few at a time. One unreadable transaction fails the whole statement rather than leaving a gap. */
export async function buildStatement(params: {
  wallet: string;
  month: string;
  sources: readonly StatementSource[];
  names: ReadonlyMap<string, string>;
  read: (hash: string) => Promise<ChainReceipt | null>;
  onProgress?: (done: number, total: number) => void;
}): Promise<{ rows: StatementRow[]; missing: number }> {
  const queue = sourcesNear(params.sources, params.month);
  const rows: StatementRow[] = [];
  let missing = 0;
  let next = 0;
  let done = 0;
  const work = async () => {
    while (next < queue.length) {
      const source = queue[next++];
      const receipt = await params.read(source.hash);
      if (!receipt) {
        if (!source.step && new Date(source.at).toISOString().startsWith(params.month)) missing += 1;
      } else if (receipt.time.startsWith(params.month)) rows.push(...statementRows(params.wallet, receipt, source, params.names));
      params.onProgress?.(++done, queue.length);
    }
  };
  await Promise.all([work(), work(), work()]);
  return { rows, missing };
}
