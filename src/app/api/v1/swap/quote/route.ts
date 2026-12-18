import { NextResponse } from "next/server";
import { isAddress } from "viem";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { getArcDexSwapQuote } from "@/blockchain/production-swap";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_PARTNER_FEE_BPS = 100;

/**
 * OrdenFi Developer API v1 — Swap Quote & Optional Partner Fee Preview
 * Non-breaking public endpoint for partner integrators and AI agents.
 */
export async function GET(req: Request) {
  const rl = rateLimit(`dev-api-swap-quote:${clientIp(req)}`, { windowMs: 60_000, max: 60 });
  if (!rl.ok) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  const url = new URL(req.url);
  const tokenIn = (url.searchParams.get("tokenIn") || "USDC").trim();
  const tokenOut = (url.searchParams.get("tokenOut") || "EURC").trim();
  const amount = (url.searchParams.get("amount") || "").trim();
  const chain = (url.searchParams.get("chain") || "Arc_Mainnet").trim() as "Arc_Mainnet" | "Arc_Testnet";
  const slippageBpsRaw = Number(url.searchParams.get("slippageBps") || "100");
  const partnerRecipient = url.searchParams.get("partnerRecipient")?.trim() || undefined;
  const partnerFeeBpsRaw = Number(url.searchParams.get("partnerFeeBps") || "0");

  if (!amount || !Number.isFinite(Number(amount)) || Number(amount) <= 0) {
    return NextResponse.json({ error: "invalid_amount" }, { status: 400 });
  }
  if (!Number.isInteger(slippageBpsRaw) || slippageBpsRaw < 10 || slippageBpsRaw > 500) {
    return NextResponse.json({ error: "invalid_slippage_bps" }, { status: 400 });
  }
  if (!Number.isInteger(partnerFeeBpsRaw) || partnerFeeBpsRaw < 0 || partnerFeeBpsRaw > MAX_PARTNER_FEE_BPS) {
    return NextResponse.json({ error: "partner_fee_bps_out_of_range", max: MAX_PARTNER_FEE_BPS }, { status: 400 });
  }
  if (partnerFeeBpsRaw > 0 && (!partnerRecipient || !isAddress(partnerRecipient))) {
    return NextResponse.json({ error: "invalid_partner_recipient" }, { status: 400 });
  }

  try {
    const quote = await getArcDexSwapQuote({
      amount,
      tokenIn,
      tokenOut,
      chain: chain === "Arc_Testnet" ? "Arc_Testnet" : "Arc_Mainnet",
      slippageBps: slippageBpsRaw,
    });

    const grossOut = Number(quote.amountOut);
    const partnerFeeAmount =
      partnerFeeBpsRaw > 0 && Number.isFinite(grossOut)
        ? Number(((grossOut * partnerFeeBpsRaw) / 10_000).toFixed(6))
        : 0;
    const netAmountOut =
      Number.isFinite(grossOut) ? Number(Math.max(0, grossOut - partnerFeeAmount).toFixed(6)) : quote.amountOut;

    return NextResponse.json(
      {
        ok: true,
        apiVersion: "v1",
        chain: chain === "Arc_Testnet" ? "Arc_Testnet" : "Arc_Mainnet",
        tokenIn,
        tokenOut,
        amountIn: amount,
        grossAmountOut: quote.amountOut,
        netAmountOut: String(netAmountOut),
        minimumAmountOut: quote.minimumAmountOut,
        route: quote.route,
        slippageBps: quote.slippageBps,
        partnerFeeBps: partnerFeeBpsRaw,
        ...(partnerRecipient ? { partnerRecipient } : {}),
        partnerFeeAmount: String(partnerFeeAmount),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Quote unavailable";
    return NextResponse.json({ ok: false, error: message }, { status: 422 });
  }
}
