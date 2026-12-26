"use client";

export type SwapOrderKind = "dca" | "limit";
export type SwapOrderStatus = "active" | "paused" | "completed";

export interface SwapAutomationOrder {
  id: string;
  kind: SwapOrderKind;
  tokenIn: string;
  tokenOut: string;
  amount: string;
  intervalHours?: number;
  maxRuns?: number;
  runsCompleted: number;
  targetRate?: number;
  status: SwapOrderStatus;
  createdAt: string;
  nextRunAt?: string;
  lastTriggeredAt?: string;
  lastTxHash?: string;
}

const STORAGE_PREFIX = "ordenfi_swap_orders_v1_";

function keyForWallet(walletAddress?: string | null): string {
  return `${STORAGE_PREFIX}${(walletAddress || "default").trim().toLowerCase()}`;
}

export function loadSwapOrders(walletAddress?: string | null): SwapAutomationOrder[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(keyForWallet(walletAddress));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SwapAutomationOrder[]) : [];
  } catch {
    return [];
  }
}

export function saveSwapOrders(
  walletAddress: string | null | undefined,
  orders: SwapAutomationOrder[],
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(keyForWallet(walletAddress), JSON.stringify(orders));
  } catch {
    // Ignore storage quota errors
  }
}

export function isSwapOrderReady(
  order: SwapAutomationOrder,
  liveRate: number | null,
  nowMs = Date.now(),
): boolean {
  if (order.status !== "active") return false;
  if (order.kind === "dca") {
    if (!order.nextRunAt) return true;
    const dueMs = Date.parse(order.nextRunAt);
    return Number.isFinite(dueMs) && nowMs >= dueMs;
  }
  if (order.kind === "limit") {
    if (liveRate === null || !Number.isFinite(liveRate) || !order.targetRate) return false;
    return liveRate >= order.targetRate;
  }
  return false;
}
