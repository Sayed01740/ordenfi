const APPROVAL_MODE_STORAGE_KEY = "agfusion_approval_mode_v1";

/**
 * Default safe reusable cap for 6-decimal stablecoins (1,000 USDC/EURC/USDT).
 * Never uses unlimited uint256 max approvals.
 */
const STABLECOIN_REUSABLE_CAP_UNITS = 1_000n * 1_000_000n;

export type ApprovalPolicyMode = "capped" | "exact";

export function getApprovalPolicyMode(): ApprovalPolicyMode {
  if (typeof window === "undefined") return "capped";
  try {
    const raw = window.localStorage?.getItem(APPROVAL_MODE_STORAGE_KEY);
    if (raw === "exact" || raw === "capped") return raw;
  } catch {
    // Ignore storage access errors
  }
  return "capped";
}

export function setApprovalPolicyMode(mode: ApprovalPolicyMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage?.setItem(APPROVAL_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage access errors
  }
}

/**
 * Resolve the ERC-20 approval amount to reduce repeat EOA signatures and gas fees
 * while keeping exposure strictly bounded (never uint256 max).
 */
export function resolveApprovalAmount(params: {
  requiredAmount: bigint;
  decimals: number;
  tokenSymbol?: string;
  mode?: ApprovalPolicyMode;
}): bigint {
  const { requiredAmount, decimals, tokenSymbol } = params;
  if (requiredAmount <= 0n) return 0n;

  const mode = params.mode ?? getApprovalPolicyMode();
  if (mode === "exact") return requiredAmount;

  const sym = (tokenSymbol || "").trim().toUpperCase();
  const isStablecoin =
    decimals === 6 &&
    (sym === "" || sym === "USDC" || sym === "USDC.E" || sym === "EURC" || sym === "USDT");

  if (!isStablecoin) return requiredAmount;
  return requiredAmount > STABLECOIN_REUSABLE_CAP_UNITS
    ? requiredAmount
    : STABLECOIN_REUSABLE_CAP_UNITS;
}
