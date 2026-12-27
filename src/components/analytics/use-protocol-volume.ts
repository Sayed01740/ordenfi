"use client";

import { useEffect, useState } from "react";
import type { ProtocolVolumeSummary } from "@/lib/protocol-volume";
import {
  isFresherSummary,
  onProtocolVolumePublished,
  readCachedProtocolVolume,
  writeCachedProtocolVolume,
} from "@/lib/protocol-volume-cache";

const TICK_MS = 5_000;
/** The stream reports every ~5s, so this much silence means it is not delivering. */
const STREAM_SILENT_MS = 15_000;
const STALE_MS = 45_000;

export type ProtocolFeedStatus = "connecting" | "live" | "syncing" | "delayed";

/**
 * Live protocol volume: server stream first, polling whenever the stream is
 * silent. Pauses while the tab is hidden and catches up when it returns.
 */
export function useProtocolVolume(initial: ProtocolVolumeSummary | null) {
  const [summary, setSummary] = useState<ProtocolVolumeSummary | null>(initial);
  const [loading, setLoading] = useState(!initial);
  const [lastReceivedAt, setLastReceivedAt] = useState<number | null>(null);
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    let source: EventSource | null = null;
    let polling = false;
    let lastStreamAt = Date.now();

    const accept = (next: ProtocolVolumeSummary | null | undefined, fromServer = true) => {
      if (!active || !next || typeof next.totalUsdc !== "number") return;
      setSummary((prev) => (isFresherSummary(next, prev) ? next : prev));
      setLoading(false);
      if (fromServer) {
        const receivedAt = Date.now();
        setLastReceivedAt(receivedAt);
        setNow(receivedAt);
        writeCachedProtocolVolume(next);
      }
    };

    const poll = async (fast = false) => {
      if (polling) return;
      polling = true;
      try {
        const res = await fetch(`/api/analytics/protocol-volume${fast ? "?fast=1" : ""}`, { cache: "no-store" });
        if (res.ok) accept(((await res.json()) as { data?: ProtocolVolumeSummary | null }).data);
      } catch {
        // Retried on the next tick; the badge shows the delay.
      } finally {
        polling = false;
        if (active) setLoading(false);
      }
    };

    const connect = () => {
      if (typeof EventSource === "undefined") return;
      source?.close();
      source = new EventSource("/api/analytics/stream");
      source.addEventListener("protocol-volume", (ev) => {
        lastStreamAt = Date.now();
        try {
          accept(JSON.parse((ev as MessageEvent<string>).data) as ProtocolVolumeSummary);
        } catch {
          // Ignore a malformed message; the next one replaces it.
        }
      });
    };

    accept(readCachedProtocolVolume(), false);
    void poll(true);
    connect();

    const tick = setInterval(() => {
      if (document.hidden) return;
      setNow(Date.now());
      if (Date.now() - lastStreamAt < STREAM_SILENT_MS) return;
      void poll();
      // The browser reconnects dropped streams itself, but gives up after an HTTP error.
      if (source?.readyState === EventSource.CLOSED) connect();
    }, TICK_MS);

    const onVisibility = () => {
      if (document.hidden) {
        source?.close();
        return;
      }
      void poll();
      connect();
    };
    document.addEventListener("visibilitychange", onVisibility);
    const unsubscribe = onProtocolVolumePublished((next) => accept(next));

    return () => {
      active = false;
      clearInterval(tick);
      document.removeEventListener("visibilitychange", onVisibility);
      unsubscribe();
      source?.close();
    };
  }, []);

  const ageMs = lastReceivedAt !== null && now !== null ? Math.max(0, now - lastReceivedAt) : null;
  let status: ProtocolFeedStatus = "live";
  if (ageMs === null) status = "connecting";
  else if (ageMs > STALE_MS || summary?.degraded) status = "delayed";
  // "baseline" totals come from storage and have not been checked against the chain yet.
  else if (summary?.catchingUp || summary?.source === "baseline") status = "syncing";
  else if (summary?.partial) status = "delayed";

  return { summary, loading, status, ageMs };
}
