import { formatErrorMessage } from "@/lib/format-error";
import { sleep } from "@/lib/utils";
import { UnconfirmedSubmissionError } from "@/lib/dapp/arc-confirmation";

export interface Eip5792Provider {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
}

export interface BatchCallItem {
  to: string;
  data?: string;
  value?: string;
}

export type BatchCallResult =
  | { supported: false }
  | { supported: true; txHash: `0x${string}`; callId: string };

function isUserRejection(err: unknown): boolean {
  if (err && typeof err === "object" && "code" in err && Number((err as { code: unknown }).code) === 4001) {
    return true;
  }
  const msg = formatErrorMessage(err, "");
  return /4001|user rejected|user denied|rejected the request|cancel/i.test(msg);
}

function isUnsupportedRpcMethod(err: unknown): boolean {
  if (err && typeof err === "object" && "code" in err) {
    const code = Number((err as { code: unknown }).code);
    if (code === -32601 || code === 4200 || code === 5700 || code === 5740) return true;
  }
  const msg = formatErrorMessage(err, "");
  return /unsupported|not supported|not implemented|method not found|does not exist|wallet_sendCalls|wallet_getCapabilities/i.test(
    msg,
  );
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("RPC capability check timed out")), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function supportsAtomicBatch(
  provider: Eip5792Provider,
  from: string,
  chainIdHex: string,
): Promise<boolean> {
  const tryCalls: Array<unknown[]> = [[from, [chainIdHex]], [from]];
  for (const params of tryCalls) {
    try {
      const raw = await withTimeout(
        provider.request({ method: "wallet_getCapabilities", params }),
        2_500,
      );
      if (!raw || typeof raw !== "object") continue;
      const caps = raw as Record<string, Record<string, unknown> | undefined>;
      const chainKey =
        Object.keys(caps).find((k) => k.toLowerCase() === chainIdHex.toLowerCase()) ??
        Object.keys(caps).find((k) => k === "0x0");
      if (!chainKey) continue;
      const entry = caps[chainKey];
      if (!entry || typeof entry !== "object") continue;

      const atomic = entry.atomic as { status?: string } | undefined;
      if (atomic?.status === "supported" || atomic?.status === "ready") {
        return true;
      }
      const atomicBatch = entry.atomicBatch as { supported?: boolean } | undefined;
      if (atomicBatch?.supported === true) {
        return true;
      }
      return false;
    } catch {
      // Try next parameter shape or fall through to unsupported
    }
  }
  return false;
}

/**
 * Attempts to execute multiple contract calls (e.g., ERC-20 approve + router call)
 * as a single atomic wallet signature via EIP-5792 `wallet_sendCalls`.
 *
 * Returns `{ supported: false }` on standard EOA wallets so callers can
 * transparently fall back to the existing sequential `approve` -> `execute` flow.
 * Re-throws immediately if the user explicitly rejects in their wallet, and throws
 * UnconfirmedSubmissionError once the batch was accepted but cannot be tracked.
 */
export async function trySendBatchCalls(
  provider: Eip5792Provider,
  params: {
    chainIdHex: string;
    from: string;
    calls: BatchCallItem[];
    pollTimeoutMs?: number;
    pollIntervalMs?: number;
  },
): Promise<BatchCallResult> {
  if (params.calls.length < 2) return { supported: false };

  const atomicSupported = await supportsAtomicBatch(provider, params.from, params.chainIdHex);
  if (!atomicSupported) {
    return { supported: false };
  }

  let sendResult: unknown;
  try {
    sendResult = await provider.request({
      method: "wallet_sendCalls",
      params: [
        {
          version: "2.0.0",
          chainId: params.chainIdHex,
          from: params.from,
          atomicRequired: true,
          calls: params.calls.map((c) => ({
            to: c.to,
            data: c.data ?? "0x",
            value: c.value ?? "0x0",
          })),
        },
      ],
    });
  } catch (err) {
    if (isUserRejection(err)) throw err;
    if (isUnsupportedRpcMethod(err)) return { supported: false };
    throw new Error(formatErrorMessage(err, "Batch transaction failed in wallet."));
  }

  const callId =
    typeof sendResult === "string"
      ? sendResult
      : sendResult && typeof sendResult === "object" && "id" in sendResult
        ? String((sendResult as { id: unknown }).id)
        : "";
  // The wallet accepted the batch, so falling back would send it a second time.
  if (!callId) throw new UnconfirmedSubmissionError();

  const deadline = Date.now() + (params.pollTimeoutMs ?? 90_000);
  const interval = params.pollIntervalMs ?? 1_000;

  while (Date.now() < deadline) {
    let statusRaw: unknown;
    try {
      statusRaw = await provider.request({
        method: "wallet_getCallsStatus",
        params: [callId],
      });
    } catch (err) {
      if (isUnsupportedRpcMethod(err)) throw new UnconfirmedSubmissionError();
      await sleep(interval);
      continue;
    }

    if (statusRaw && typeof statusRaw === "object") {
      const res = statusRaw as {
        status?: number | string;
        receipts?: Array<{ transactionHash?: string; status?: string }>;
      };
      const statusVal = res.status;
      const confirmed = statusVal === 200 || statusVal === "CONFIRMED";
      const failed =
        (typeof statusVal === "number" && statusVal >= 400) ||
        statusVal === "FAILED" ||
        statusVal === "REVERTED";

      if (failed) {
        throw new Error(`Batched transaction failed (status ${String(statusVal)}).`);
      }

      if (confirmed) {
        const receipts = res.receipts ?? [];
        const txHash =
          receipts[receipts.length - 1]?.transactionHash ?? receipts[0]?.transactionHash;
        if (txHash && /^0x[a-fA-F0-9]{64}$/.test(txHash)) {
          return {
            supported: true,
            callId,
            txHash: txHash as `0x${string}`,
          };
        }
      }
    }

    await sleep(interval);
  }

  throw new UnconfirmedSubmissionError();
}
