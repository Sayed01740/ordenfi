/**
 * Arc-style fee presentation: gas as a dollar line item (USDC), not a market variable.
 * Aligns with Arc public messaging on predictable USDC-native costs.
 */

export type FeeLineItem = {
  id: string;
  label: string;
  amountUsdc: number;
  note?: string;
};

export type FeeQuote = {
  /** Total in USDC (≈ USD on Arc) */
  totalUsdc: number;
  currency: "USDC";
  lineItems: FeeLineItem[];
  /** Human label for UI */
  headline: string;
  /** Arc network tip */
  tip: string;
};

const ARC_BASE_GAS = 0.002; // Measured Arc Mainnet OrdenFiRouter.sendNative (~0.0019 USDC)
const ARC_BRIDGE_GAS = 0.005; // Measured Arc Mainnet OrdenFiRouter.bridgeCCTP (~0.0050 USDC)
const ARC_SWAP_GAS = 0.013; // Measured Arc Mainnet OrdenFiRouter.executeSwap (~0.0131 USDC)
const BRIDGE_PROTOCOL = 0.0186; // Circle Forwarding Service med-tier relayer fee (~0.0186 USDC)
const SWAP_PROTOCOL = 0.0;
const SEND_PROTOCOL = 0.0;
const X402_BASE = 0.001;

export function formatUsdc(amount: number, digits = 4): string {
  if (!Number.isFinite(amount)) return "— USDC";
  if (amount === 0) return "0 USDC";
  if (amount > 0 && amount < 0.0001) return "<0.0001 USDC";
  return `${amount.toFixed(digits)} USDC`;
}

/** ~Arc public messaging: fees denominated in digital dollars */
export function quoteSendFee(amount?: string): FeeQuote {
  const gas = ARC_BASE_GAS;
  return {
    totalUsdc: gas + SEND_PROTOCOL,
    currency: "USDC",
    lineItems: [
      {
        id: "gas",
        label: "Network gas (USDC)",
        amountUsdc: gas,
        note: "Native gas on Arc — no separate ETH token",
      },
    ],
    headline: formatUsdc(gas + SEND_PROTOCOL),
    tip: "Gas is a line item in USDC, not a volatile token market.",
  };
}

export function quoteBridgeFee(amount?: string, mode: "fast-direct" | "auto-relayer" = "fast-direct"): FeeQuote {
  const n = Math.max(0, Number(amount) || 0);
  if (mode === "fast-direct") {
    // Zero-Fee CCTP v2 direct burn (Option 1)
    // Circle bridge fee is 0.0000 USDC; only tiny Arc settlement gas applies (~0.001 USDC).
    const arcGas = 0.0011;
    return {
      totalUsdc: arcGas,
      currency: "USDC",
      lineItems: [
        {
          id: "protocol",
          label: "Circle CCTP Protocol Fee",
          amountUsdc: 0,
          note: "0.00 USDC · Fast Direct Mint",
        },
        {
          id: "gas",
          label: "Arc Gas (USDC)",
          amountUsdc: arcGas,
          note: "Native gas on Arc",
        },
      ],
      headline: formatUsdc(arcGas),
      tip: "0.00 USDC Circle fee — self-mint on destination.",
    };
  }

  // Auto-Relayer Mode (Option 2)
  const gas = ARC_BRIDGE_GAS;
  const protocol = BRIDGE_PROTOCOL + (n > 0 ? n * 0.0000325 : 0);
  const total = gas + protocol;
  return {
    totalUsdc: total,
    currency: "USDC",
    lineItems: [
      {
        id: "protocol",
        label: "Cross-chain relayer fee",
        amountUsdc: protocol,
      },
      {
        id: "gas",
        label: "Arc settlement gas (USDC)",
        amountUsdc: gas,
      },
    ],
    headline: formatUsdc(total),
    tip: "Gasless destination mint handled by Circle forwarder.",
  };
}

export function quoteSwapFee(amount?: string): FeeQuote {
  const _n = Math.max(0, Number(amount) || 0);
  const gas = ARC_SWAP_GAS;
  const protocol = SWAP_PROTOCOL;
  const total = gas + protocol;
  return {
    totalUsdc: total,
    currency: "USDC",
    lineItems: [
      { id: "gas", label: "Network gas (USDC)", amountUsdc: gas },
    ],
    headline: formatUsdc(total),
    tip: "0% OrdenFi fee — only Arc network gas applies.",
  };
}

export function quoteX402Fee(tool = "risk_oracle"): FeeQuote {
  const amount = X402_BASE;
  return {
    totalUsdc: amount,
    currency: "USDC",
    lineItems: [
      {
        id: "x402",
        label: `x402 micropayment · ${tool}`,
        amountUsdc: amount,
        note: "HTTP 402 · agent-payable API on Arc",
      },
    ],
    headline: formatUsdc(amount, 6),
    tip: "Machine-to-machine payment — sub-cent, USDC on Arc.",
  };
}

export function quotePayrollBatchFee(recipientCount: number): FeeQuote {
  const count = Math.max(1, recipientCount);
  const gas = count === 1 ? ARC_BASE_GAS : 0.002 + count * 0.0008;
  return {
    totalUsdc: gas,
    currency: "USDC",
    lineItems: [
      {
        id: "batch_gas",
        label: count === 1 ? "Network gas (USDC)" : `Single-sig batch gas × ${count} payouts`,
        amountUsdc: gas,
      },
    ],
    headline: formatUsdc(gas),
    tip: "Estimated Arc USDC gas for the batch via OrdenFiDisperse.",
  };
}

export function feeFromUsd(feeUsd?: number): FeeQuote {
  const n = typeof feeUsd === "number" ? feeUsd : ARC_BASE_GAS;
  return {
    totalUsdc: n,
    currency: "USDC",
    lineItems: [
      { id: "total", label: "Estimated total (USDC)", amountUsdc: n },
    ],
    headline: formatUsdc(n),
    tip: "Quoted in USDC on Arc — budgetable by finance teams.",
  };
}
