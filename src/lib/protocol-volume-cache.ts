import type { ProtocolVolumeSummary } from "@/lib/protocol-volume";

/** v2: v1 entries can hold totals that counted router transactions twice. */
const CACHE_KEY = "ordenfi_protocol_volume_v2";
const UPDATE_EVENT = "ordenfi:protocol-volume";
const PARTIAL_GRACE_MS = 60_000;

/** Decide whether a summary should replace the one on screen. */
export function isFresherSummary(
  next: ProtocolVolumeSummary,
  prev: ProtocolVolumeSummary | null,
): boolean {
  if (!prev) return true;
  if (next.lastScannedBlock < prev.lastScannedBlock) return false;
  const nextTs = Date.parse(next.updatedAt || "");
  const prevTs = Date.parse(prev.updatedAt || "");
  if (next.partial && !prev.partial && nextTs - prevTs < PARTIAL_GRACE_MS) return false;
  if (next.lastScannedBlock > prev.lastScannedBlock) return true;
  return Number.isFinite(nextTs) && Number.isFinite(prevTs) ? nextTs >= prevTs : true;
}

export function readCachedProtocolVolume(): ProtocolVolumeSummary | null {
  if (typeof window === "undefined") return null;
  try {
    const parsed = JSON.parse(window.localStorage.getItem(CACHE_KEY) || "null") as ProtocolVolumeSummary | null;
    return parsed && typeof parsed.totalUsdc === "number" && typeof parsed.lastScannedBlock === "number"
      ? parsed
      : null;
  } catch {
    return null;
  }
}

export function writeCachedProtocolVolume(summary: ProtocolVolumeSummary): void {
  if (typeof window === "undefined") return;
  try {
    if (isFresherSummary(summary, readCachedProtocolVolume())) {
      window.localStorage.setItem(CACHE_KEY, JSON.stringify(summary));
    }
  } catch {
    // Storage may be full or blocked; live updates still work.
  }
}

/** Hand a summary returned by a just-confirmed transaction to an open analytics page. */
export function publishProtocolVolume(summary: ProtocolVolumeSummary | null | undefined): void {
  if (typeof window === "undefined" || !summary || typeof summary.totalUsdc !== "number") return;
  writeCachedProtocolVolume(summary);
  window.dispatchEvent(new CustomEvent(UPDATE_EVENT, { detail: summary }));
}

export function onProtocolVolumePublished(listener: (summary: ProtocolVolumeSummary) => void): () => void {
  const handler = (ev: Event) => listener((ev as CustomEvent<ProtocolVolumeSummary>).detail);
  window.addEventListener(UPDATE_EVENT, handler);
  return () => window.removeEventListener(UPDATE_EVENT, handler);
}
