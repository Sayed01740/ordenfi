import { NextRequest, NextResponse } from "next/server";
import { isAddress, type Address, type Hex } from "viem";
import { z } from "zod";
import { getSessionUser } from "@/lib/session";
import { clientIp } from "@/lib/rate-limit";
import { sharedRateLimit } from "@/lib/shared-rate-limit";
import { readLimitedJson } from "@/lib/read-limited-json";
import {
  executeCircleVaultTx,
  getOrCreateCircleVault,
  isCircleDevWalletConfigured,
  signCircleVaultMessage,
  signCircleVaultTypedData,
  withdrawCircleVaultUsdc,
} from "@/lib/circle-dev-wallet";

const evmAddressSchema = z.string().refine((v) => isAddress(v), "Invalid 0x address");

const postBodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("init"),
    ownerAddress: evmAddressSchema,
    isMainnet: z.boolean(),
  }),
  z.object({
    action: z.literal("send_tx"),
    ownerAddress: evmAddressSchema,
    isMainnet: z.boolean(),
    chainId: z.number().int().positive().optional(),
    to: evmAddressSchema,
    data: z.string().regex(/^0x([0-9a-fA-F]{2})*$/).optional(),
    valueWei: z.string().regex(/^\d+$/).optional(),
  }),
  z.object({
    action: z.literal("withdraw"),
    ownerAddress: evmAddressSchema,
    isMainnet: z.boolean(),
    amountUsdc: z.string().optional(),
  }),
  z.object({
    action: z.literal("sign_message"),
    ownerAddress: evmAddressSchema,
    isMainnet: z.boolean(),
    chainId: z.number().int().positive().optional(),
    message: z.string().min(1),
  }),
  z.object({
    action: z.literal("sign_typed_data"),
    ownerAddress: evmAddressSchema,
    isMainnet: z.boolean(),
    chainId: z.number().int().positive().optional(),
    typedData: z.unknown(),
  }),
]);

export async function GET(req: NextRequest) {
  const rl = await sharedRateLimit(`circle-wallet-get:${clientIp(req)}`, { windowMs: 60_000, max: 60 });
  if (!rl.ok) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  if (!isCircleDevWalletConfigured()) {
    return NextResponse.json({
      configured: false,
      reason: "CIRCLE_API_KEY and CIRCLE_ENTITY_SECRET are required for Circle Developer-Controlled Vaults.",
    });
  }

  const ownerAddress = req.nextUrl.searchParams.get("ownerAddress")?.trim() || "";
  const isMainnet = req.nextUrl.searchParams.get("network") === "mainnet";

  if (!ownerAddress) {
    return NextResponse.json({ configured: true });
  }

  if (!isAddress(ownerAddress)) {
    return NextResponse.json({ error: "Invalid ownerAddress parameter." }, { status: 400 });
  }

  const user = await getSessionUser();
  if (!user || user.id === "ephemeral" || user.id.startsWith("mem_")) {
    return NextResponse.json(
      { error: "authentication_required", message: "Sign in with your wallet to access Circle Auto-Pilot Vault." },
      { status: 401 },
    );
  }
  if (user.address.toLowerCase() !== ownerAddress.toLowerCase()) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  try {
    const vault = await getOrCreateCircleVault(ownerAddress, isMainnet);
    return NextResponse.json({
      configured: true,
      ...vault,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to load Circle Auto-Pilot Vault.";
    return NextResponse.json({ configured: true, error: msg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const rl = await sharedRateLimit(`circle-wallet-post:${clientIp(req)}`, { windowMs: 60_000, max: 30 });
  if (!rl.ok) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  if (!isCircleDevWalletConfigured()) {
    return NextResponse.json(
      {
        error:
          "Circle Developer-Controlled Wallets is not configured on the server. Set CIRCLE_API_KEY and CIRCLE_ENTITY_SECRET.",
      },
      { status: 503 },
    );
  }

  const user = await getSessionUser();
  if (!user || user.id === "ephemeral" || user.id.startsWith("mem_")) {
    return NextResponse.json(
      { error: "authentication_required", message: "Sign in with your wallet to use Circle Auto-Pilot Vault." },
      { status: 401 },
    );
  }

  const bodyResult = await readLimitedJson(req, 64 * 1024);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.reason === "too_large" ? "request_too_large" : "Invalid JSON body." },
      { status: bodyResult.reason === "too_large" ? 413 : 400 },
    );
  }

  const parsed = postBodySchema.safeParse(bodyResult.value);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid request payload." },
      { status: 400 },
    );
  }

  const body = parsed.data;
  if (user.address.toLowerCase() !== body.ownerAddress.toLowerCase()) {
    return NextResponse.json(
      { error: "forbidden", message: "Session wallet does not match ownerAddress." },
      { status: 403 },
    );
  }
  try {
    switch (body.action) {
      case "init": {
        const vault = await getOrCreateCircleVault(body.ownerAddress, body.isMainnet);
        return NextResponse.json({ configured: true, ...vault });
      }
      case "send_tx": {
        const res = await executeCircleVaultTx({
          ownerAddress: body.ownerAddress,
          isMainnet: body.isMainnet,
          chainId: body.chainId,
          to: body.to as Address,
          data: body.data as Hex | undefined,
          valueWei: body.valueWei,
        });
        return NextResponse.json(res);
      }
      case "withdraw": {
        const res = await withdrawCircleVaultUsdc({
          ownerAddress: body.ownerAddress,
          isMainnet: body.isMainnet,
          amountUsdc: body.amountUsdc,
        });
        return NextResponse.json(res);
      }
      case "sign_message": {
        const signature = await signCircleVaultMessage({
          ownerAddress: body.ownerAddress,
          isMainnet: body.isMainnet,
          chainId: body.chainId,
          message: body.message,
        });
        return NextResponse.json({ signature });
      }
      case "sign_typed_data": {
        const signature = await signCircleVaultTypedData({
          ownerAddress: body.ownerAddress,
          isMainnet: body.isMainnet,
          chainId: body.chainId,
          typedData: body.typedData,
        });
        return NextResponse.json({ signature });
      }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Circle Auto-Pilot action failed.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
