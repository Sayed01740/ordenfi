import type { TransactionRecord } from "@/types";

function workerConfig(): { baseUrl: string; token: string } | null {
  const baseUrl = (
    process.env.ORDENFI_QUOTE_SESSION_STORE_URL ??
    process.env.AGFUSION_QUOTE_SESSION_STORE_URL ??
    ""
  )
    .trim()
    .replace(/\/+$/, "");
  const token = (
    process.env.ORDENFI_QUOTE_SESSION_STORE_TOKEN ??
    process.env.AGFUSION_QUOTE_SESSION_STORE_TOKEN ??
    ""
  ).trim();

  if (!baseUrl.startsWith("https://") || token.length < 32) {
    return null;
  }
  return { baseUrl, token };
}

export function isD1TxStoreConfigured(): boolean {
  return workerConfig() !== null;
}

export async function persistTransactionToD1(
  tx: TransactionRecord,
  walletAddress?: string,
): Promise<boolean> {
  const cfg = workerConfig();
  if (!cfg) return false;

  try {
    const res = await fetch(`${cfg.baseUrl}/v1/transactions/record`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        clientId: tx.id,
        walletAddress: walletAddress?.toLowerCase(),
        type: tx.type,
        status: tx.status,
        amount: tx.amount,
        token: tx.token,
        tokenOut: tx.tokenOut,
        fromChain: tx.fromChain,
        toChain: tx.toChain,
        recipient: tx.recipient,
        txHash: tx.txHash,
        explorerUrl: tx.explorerUrl,
        executionMode: tx.executionMode || "live",
        message: tx.message,
        stepsJson: JSON.stringify(tx.steps || []),
      }),
      cache: "no-store",
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function listTransactionsFromD1(opts: {
  walletAddress?: string;
  limit?: number;
  since?: Date;
  /** Report an unavailable store instead of returning an empty list. */
  throwOnError?: boolean;
}): Promise<Array<TransactionRecord & { walletAddress?: string }>> {
  const cfg = workerConfig();
  if (!cfg) return [];

  try {
    const params = new URLSearchParams();
    if (opts.walletAddress) params.set("wallet", opts.walletAddress.toLowerCase());
    if (opts.since) params.set("since", String(Math.floor(opts.since.getTime() / 1000)));
    if (opts.limit) params.set("limit", String(opts.limit));
    const res = await fetch(`${cfg.baseUrl}/v1/transactions/list?${params.toString()}`, {
      headers: { Authorization: `Bearer ${cfg.token}` },
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`transaction store responded ${res.status}`);
    const data = (await res.json()) as { transactions?: Array<Record<string, unknown>> };
    return (data.transactions || []).map((r) => {
      let steps: TransactionRecord["steps"] = [];
      if (typeof r.steps_json === "string") {
        try {
          steps = JSON.parse(r.steps_json) as TransactionRecord["steps"];
        } catch {
          steps = [];
        }
      }
      return {
        id: String(r.client_id || ""),
        walletAddress: typeof r.wallet_address === "string" ? r.wallet_address : undefined,
        type: String(r.type || "send") as TransactionRecord["type"],
        status: String(r.status || "pending") as TransactionRecord["status"],
        amount: String(r.amount || "0"),
        token: String(r.token || "USDC"),
        tokenOut: typeof r.token_out === "string" ? r.token_out : undefined,
        fromChain: typeof r.from_chain === "string" ? (r.from_chain as TransactionRecord["fromChain"]) : undefined,
        toChain: typeof r.to_chain === "string" ? (r.to_chain as TransactionRecord["toChain"]) : undefined,
        recipient: typeof r.recipient === "string" ? r.recipient : undefined,
        txHash: typeof r.tx_hash === "string" ? r.tx_hash : undefined,
        explorerUrl: typeof r.explorer_url === "string" ? r.explorer_url : undefined,
        executionMode: (r.execution_mode === "demo" ? "demo" : "live") as "live" | "demo",
        message: typeof r.message === "string" ? r.message : undefined,
        steps,
        createdAt: new Date(Number(r.created_at || 0) * 1000).toISOString(),
      };
    });
  } catch (err) {
    if (opts.throwOnError) throw err;
    return [];
  }
}
