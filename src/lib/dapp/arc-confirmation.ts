/**
 * Post-broadcast handling shared by every flow that moves funds.
 *
 * Once a wallet has accepted a transaction, "we have not seen it confirm yet"
 * is not a failure: the transaction can still settle. Callers must record it as
 * pending and must never send a replacement automatically.
 */
import { arcPublicClient } from "@/lib/dapp/erc20";
import { formatErrorMessage } from "@/lib/format-error";
import { isValidTxHash } from "@/lib/tx-verify";

/** The wallet may have sent this transaction, so it must not be sent again automatically. */
export class UnconfirmedSubmissionError extends Error {
  constructor(message = "Your wallet may already have sent this transaction. Check your wallet activity before trying again.") {
    super(message);
    this.name = "UnconfirmedSubmissionError";
  }
}

/** The background transaction watcher replaces this sentence once the receipt arrives. */
export const PENDING_FINALITY_MESSAGE =
  "Submitted — finality is still pending. Do not repeat it; the status updates here automatically.";

const AMBIGUOUS_SEND_ERROR =
  /timed? ?out|timeout|failed to fetch|fetch failed|network ?(error|request failed)|http request failed|already known|nonce too low|socket|connection/i;

/** Sends a fund-moving transaction, separating "not sent" from "may have been sent". */
export async function sendFundsTransaction(
  provider: { request(args: { method: string; params?: unknown[] }): Promise<unknown> },
  tx: Record<string, unknown>,
): Promise<`0x${string}`> {
  let hash: unknown;
  try {
    hash = await provider.request({ method: "eth_sendTransaction", params: [tx] });
  } catch (err) {
    const code = err && typeof err === "object" && "code" in err ? Number((err as { code: unknown }).code) : null;
    const text = `${formatErrorMessage(err, "")} ${err instanceof Error ? err.message : ""}`;
    if (code !== 4001 && AMBIGUOUS_SEND_ERROR.test(text)) throw new UnconfirmedSubmissionError();
    throw err;
  }
  if (typeof hash !== "string" || !isValidTxHash(hash)) throw new UnconfirmedSubmissionError();
  return hash as `0x${string}`;
}

export type ArcConfirmation = {
  status: "success" | "reverted" | "pending";
  /** Differs from the submitted hash when the user sped the transaction up. */
  hash: `0x${string}`;
};

/** Waits for an Arc receipt. A timeout or RPC failure is reported as pending, never as failure. */
export async function confirmArcTransaction(
  hash: string,
  isMainnet: boolean,
  timeout = 90_000,
): Promise<ArcConfirmation> {
  let replaced: "cancelled" | "replaced" | "repriced" | undefined;
  let receipt;
  try {
    receipt = await arcPublicClient(isMainnet).waitForTransactionReceipt({
      hash: hash as `0x${string}`,
      timeout,
      onReplaced: ({ reason }) => { replaced = reason; },
    });
  } catch {
    return { status: "pending", hash: hash as `0x${string}` };
  }
  if (replaced === "cancelled" || replaced === "replaced") {
    throw new Error("This transaction was cancelled in wallet before it confirmed.");
  }
  return { status: receipt.status === "success" ? "success" : "reverted", hash: receipt.transactionHash };
}
