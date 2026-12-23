import { NextResponse } from "next/server";
import { createPublicClient, http, type Hex } from "viem";
import { arcMainnetChain } from "@/lib/arc-chain";
import { getSessionUser } from "@/lib/session";
import { listTransactions, persistTransaction } from "@/lib/tx-store";
import { persistTxSchema } from "@/lib/validation";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { isDbConfigured } from "@/lib/db";
import { isD1TxStoreConfigured, listTransactionsFromD1, persistTransactionToD1 } from "@/lib/d1-tx-store";
import { redactTransactionForClient } from "@/lib/public-api";
import { notifyLiveTransactionRecorded } from "@/lib/protocol-volume";
import type { TransactionRecord } from "@/types";
import { z } from "zod";
import { readLimitedJson } from "@/lib/read-limited-json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const addressQuery = z
  .string()
  .regex(/^0x[a-fA-F0-9]{40}$/)
  .optional();

const transactionStepsSchema = z.array(z.object({
  name: z.string().min(1).max(100),
  state: z.enum(["pending", "active", "success", "error", "noop"]),
  txHash: z.string().min(1).max(128).optional(),
  message: z.string().max(500).optional(),
  nativeTransferSender: z.string().regex(/^0x[a-fA-F0-9]{40}$/).optional(),
})).max(100);

/**
 * List transactions belonging to the authenticated session only.
 * An arbitrary ?address= / ?wallet= must never select another wallet's history.
 */
const CONFIRMED_TX_STATUSES = new Set(["success", "completed", "confirmed"]);

async function verifyArcMainnetTxReceipt(params: {
  txHash?: string | null;
  status?: string;
  executionMode?: string;
  fromChain?: string;
  expectedFrom?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if ((params.executionMode || "live") !== "live") return { ok: true };
  if (!CONFIRMED_TX_STATUSES.has(String(params.status || "").toLowerCase())) return { ok: true };
  if (params.fromChain !== "Arc" && params.fromChain !== "Arc_Mainnet") return { ok: true };
  const hash = params.txHash?.trim();
  if (!hash || !/^0x[a-fA-F0-9]{64}$/.test(hash)) {
    return { ok: false, error: "invalid_live_tx_hash" };
  }
  try {
    const rpcUrl = process.env.NEXT_PUBLIC_ARC_RPC_URL?.trim() || "https://rpc.mainnet.arc.io";
    const client = createPublicClient({ chain: arcMainnetChain, transport: http(rpcUrl) });
    const receipt = await Promise.race([
      client.getTransactionReceipt({ hash: hash as Hex }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
    ]);
    if (!receipt) return { ok: false, error: "unverified_live_transaction" };
    if (receipt.status !== "success") return { ok: false, error: "transaction_reverted_onchain" };
    if (
      params.expectedFrom &&
      receipt.from.toLowerCase() !== params.expectedFrom.toLowerCase()
    ) {
      return { ok: false, error: "transaction_sender_mismatch" };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: "unverified_live_transaction" };
  }
}

async function syncLiveProtocolVolume(txHash?: string | null, status?: string, executionMode?: string) {
  if (!txHash || (executionMode || "live") !== "live") return null;
  if (!CONFIRMED_TX_STATUSES.has(String(status || "").toLowerCase())) return null;
  try {
    return await Promise.race([
      notifyLiveTransactionRecorded(txHash),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
    ]);
  } catch {
    return null;
  }
}

export async function GET(req: Request) {
  const rl = rateLimit(`txget:${clientIp(req)}`, {
    windowMs: 60_000,
    max: 60,
  });
  if (!rl.ok) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  const user = await getSessionUser();
  if (!user || user.id === "ephemeral" || user.id.startsWith("mem_")) {
    return NextResponse.json(
      { error: "authentication_required", message: "Sign in to access server transaction history." },
      { status: 401 },
    );
  }

  const url = new URL(req.url);
  const addrRaw = url.searchParams.get("address") || url.searchParams.get("wallet");
  const limitRaw = Number(url.searchParams.get("limit") || 500);
  const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(Math.floor(limitRaw), 1000) : 500;
  const addrParsed = addressQuery.safeParse(addrRaw || undefined);
  if (!addrParsed.success) {
    return NextResponse.json({ error: "invalid_address" }, { status: 400 });
  }

  // Session identity is authoritative. If an address filter is supplied, it
  // may only match the authenticated user's own wallet address.
  const queryAddress = addrParsed.data;
  if (
    queryAddress &&
    queryAddress.toLowerCase() !== (user.address || "").toLowerCase()
  ) {
    return NextResponse.json(
      { error: "forbidden", message: "You can only access your own transaction history." },
      { status: 403 },
    );
  }

  if (!isDbConfigured()) {
    if (isD1TxStoreConfigured()) {
      const transactions = await listTransactionsFromD1({
        walletAddress: queryAddress || user.address,
        limit,
      });
      return NextResponse.json({
        transactions: transactions.map((t) =>
          redactTransactionForClient(t as unknown as Record<string, unknown>),
        ),
        source: "cloudflare_d1",
      });
    }
    return NextResponse.json({
      transactions: [],
      source: "client_storage",
      note: "DB not configured — activity is kept in this browser.",
    });
  }

  const transactions = await listTransactions({
    userId: user.id,
    walletAddress: queryAddress || user.address,
    limit,
  });

  return NextResponse.json({
    transactions: transactions.map((t) =>
      redactTransactionForClient(t as unknown as Record<string, unknown>),
    ),
    source: "database",
  });
}

/**
 * Persist a tx. Auth preferred; also accepts walletAddress for browser-only sessions.
 */
export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(`txpost:${ip}`, { windowMs: 60_000, max: 60 });
  if (!rl.ok) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  const bodyResult = await readLimitedJson(req, 16 * 1024);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.reason === "too_large" ? "request_too_large" : "invalid_request" },
      { status: bodyResult.reason === "too_large" ? 413 : 400 },
    );
  }
  const body = bodyResult.value;

  const parsed = persistTxSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  const d = parsed.data;
  let steps: TransactionRecord["steps"] = [];
  if (d.stepsJson) {
    let rawSteps: unknown;
    try {
      rawSteps = JSON.parse(d.stepsJson);
    } catch {
      return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    }
    const stepsResult = transactionStepsSchema.safeParse(rawSteps);
    if (!stepsResult.success) {
      return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    }
    steps = stepsResult.data;
  }

  const user = await getSessionUser();
  const walletFromBody =
    typeof (body as { walletAddress?: string }).walletAddress === "string" &&
    /^0x[a-fA-F0-9]{40}$/.test((body as { walletAddress: string }).walletAddress)
      ? (body as { walletAddress: string }).walletAddress
      : undefined;

  const walletAddress = user?.address || walletFromBody;
  if (!walletAddress && !user) {
    return NextResponse.json({
      ok: true,
      saved: false,
      note: "Saved in browser only (connect + optional SIWE for server history)",
    });
  }

  const receiptCheck = await verifyArcMainnetTxReceipt({
    txHash: d.txHash,
    status: d.status,
    executionMode: d.executionMode,
    fromChain: d.fromChain,
    expectedFrom: !user ? walletAddress : undefined,
  });
  if (!receiptCheck.ok) {
    return NextResponse.json({ error: receiptCheck.error }, { status: 400 });
  }

  // Without an authenticated SIWE session, only persist confirmed live Arc
  // Mainnet transactions whose on-chain sender (receipt.from) was verified above.
  const isConfirmedLiveArc =
    (d.executionMode || "live") === "live" &&
    CONFIRMED_TX_STATUSES.has(String(d.status || "").toLowerCase()) &&
    (d.fromChain === "Arc" || d.fromChain === "Arc_Mainnet");
  if (!user && !isConfirmedLiveArc) {
    return NextResponse.json({
      ok: true,
      saved: false,
      source: "client_storage",
      note: "Sign in with SIWE to persist pending or cross-chain history on server.",
    });
  }

  if (!isDbConfigured()) {
    if (isD1TxStoreConfigured()) {
      const saved = await persistTransactionToD1(
        {
          id: d.clientId || `tx_${Date.now()}`,
          type: d.type,
          status: d.status as TransactionRecord["status"],
          amount: d.amount,
          token: d.token,
          tokenOut: d.tokenOut,
          fromChain: d.fromChain as TransactionRecord["fromChain"],
          toChain: d.toChain as TransactionRecord["toChain"],
          recipient: d.recipient,
          recipientLabel: d.recipientLabel,
          feeUsd: d.feeUsd,
          txHash: d.txHash,
          explorerUrl: d.explorerUrl,
          executionMode: d.executionMode || "live",
          message: d.message,
          steps,
          createdAt: new Date().toISOString(),
        },
        walletAddress,
      );
      const protocolVolume = await syncLiveProtocolVolume(d.txHash, d.status, d.executionMode);
      return NextResponse.json({
        ok: true,
        saved,
        source: "cloudflare_d1",
        ...(protocolVolume ? { protocolVolume } : {}),
      });
    }
    return NextResponse.json({ ok: true, saved: false, source: "client_storage" });
  }

  const record: TransactionRecord = {
    id: d.clientId || `tx_${Date.now()}`,
    type: d.type,
    status: d.status as TransactionRecord["status"],
    amount: d.amount,
    token: d.token,
    tokenOut: d.tokenOut,
    fromChain: d.fromChain as TransactionRecord["fromChain"],
    toChain: d.toChain as TransactionRecord["toChain"],
    recipient: d.recipient,
    recipientLabel: d.recipientLabel,
    feeUsd: d.feeUsd,
    txHash: d.txHash,
    explorerUrl: d.explorerUrl,
    executionMode: d.executionMode || "live",
    message: d.message,
    steps,
    createdAt: new Date().toISOString(),
  };

  const id = await persistTransaction(record, {
    userId:
      user && user.id !== "ephemeral" && !user.id.startsWith("mem_")
        ? user.id
        : undefined,
    walletAddress,
  });

  const protocolVolume = await syncLiveProtocolVolume(d.txHash, d.status, d.executionMode);

  return NextResponse.json({
    ok: true,
    saved: Boolean(id),
    ...(protocolVolume ? { protocolVolume } : {}),
  });
}
