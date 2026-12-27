import { clientIp, rateLimit } from "@/lib/rate-limit";
import {
  getArcMainnetProtocolVolume,
  subscribeProtocolVolumeUpdates,
  type ProtocolVolumeSummary,
} from "@/lib/protocol-volume";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Viewers on one instance share a single chain scan per refresh window. */
const REFRESH_MS = 5_000;

export async function GET(req: Request) {
  const rl = rateLimit(`analytics-stream:${clientIp(req)}`, { windowMs: 60_000, max: 30 });
  if (!rl.ok) {
    return new Response(JSON.stringify({ error: "rate_limited" }), {
      status: 429,
      headers: { "Content-Type": "application/json" },
    });
  }

  const encoder = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      let lastSignature = "";

      const sendEvent = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          closed = true;
        }
      };

      const maybeEmitSummary = (summary: ProtocolVolumeSummary | null) => {
        if (!summary || closed) return;
        const sig = `${summary.lastScannedBlock}:${summary.totalUsdc}:${summary.totalEvents}:${Boolean(summary.degraded)}`;
        if (sig === lastSignature) return;
        lastSignature = sig;
        sendEvent("protocol-volume", summary);
      };

      const unsubscribe = subscribeProtocolVolumeUpdates((summary) => {
        maybeEmitSummary(summary);
      });

      const refreshTimer = setInterval(async () => {
        if (closed) return;
        try {
          const fresh = await getArcMainnetProtocolVolume();
          maybeEmitSummary(fresh);
        } catch {
          // Ignore transient RPC errors
        }
      }, REFRESH_MS);

      const pingTimer = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`: ping\n\n`));
        } catch {
          closed = true;
        }
      }, 15_000);

      // Gracefully close before Vercel function timeout; EventSource auto-reconnects
      const closeTimer = setTimeout(() => {
        cleanup();
      }, 50_000);

      cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(refreshTimer);
        clearInterval(pingTimer);
        clearTimeout(closeTimer);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // Already closed
        }
      };

      req.signal.addEventListener("abort", cleanup);

      try {
        const initial = await getArcMainnetProtocolVolume({ fast: true });
        maybeEmitSummary(initial);
        maybeEmitSummary(await getArcMainnetProtocolVolume());
      } catch {
        // Keep stream open for retries
      }
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
