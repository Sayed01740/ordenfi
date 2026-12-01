import { NextRequest, NextResponse } from "next/server";
import { isAddress, type Address, type Hex } from "viem";
import { z } from "zod";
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
  if (!isCircleDevWalletConfigured()) {
    return NextResponse.json(
      {
        error:
          "Circle Developer-Controlled Wallets is not configured on the server. Set CIRCLE_API_KEY and CIRCLE_ENTITY_SECRET.",
      },
      { status: 503 },
    );
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = postBodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid request payload." },
      { status: 400 },
    );
  }

  const body = parsed.data;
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
