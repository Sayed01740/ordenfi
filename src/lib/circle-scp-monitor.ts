import { createVerify, randomUUID } from "node:crypto";

export type MonitoredContractEvent = {
  id: string;
  notificationType: string;
  blockchain: string;
  contractAddress: string;
  txHash: string;
  eventName: string;
  topics: string[];
  data: string;
  timestamp: string;
  receivedAt: string;
  signatureVerified: boolean;
};

const MAX_RECENT_EVENTS = 100;
const recentContractEvents: MonitoredContractEvent[] = [];
const publicKeyCache = new Map<string, { pem: string; expiresAt: number }>();

const CIRCLE_PUBLIC_KEY_URL = "https://api.circle.com/v2/notifications/publicKey";
const CIRCLE_EVENT_MONITORS_URL = "https://api.circle.com/v1/w3s/contracts/monitors";

/**
 * Verifies Circle's ECDSA (`X-Circle-Signature` + `X-Circle-Key-Id`) webhook header
 * when both headers and `CIRCLE_API_KEY` are present.
 */
export async function verifyCircleWebhookSignature(params: {
  rawBody: string;
  signature?: string | null;
  keyId?: string | null;
}): Promise<boolean> {
  const signature = params.signature?.trim();
  const keyId = params.keyId?.trim();
  const apiKey = process.env.CIRCLE_API_KEY?.trim();
  if (!signature || !keyId || !apiKey) return false;

  try {
    let pem = publicKeyCache.get(keyId)?.pem;
    if (!pem || (publicKeyCache.get(keyId)?.expiresAt ?? 0) <= Date.now()) {
      const res = await fetch(`${CIRCLE_PUBLIC_KEY_URL}/${encodeURIComponent(keyId)}`, {
        headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
        signal: AbortSignal.timeout(4_000),
        cache: "no-store",
      });
      if (!res.ok) return false;
      const json = (await res.json().catch(() => null)) as {
        data?: { publicKey?: string };
      } | null;
      const rawKey = json?.data?.publicKey?.trim();
      if (!rawKey) return false;
      pem = rawKey.includes("BEGIN PUBLIC KEY")
        ? rawKey
        : `-----BEGIN PUBLIC KEY-----\n${rawKey}\n-----END PUBLIC KEY-----`;
      publicKeyCache.set(keyId, { pem, expiresAt: Date.now() + 60 * 60 * 1000 });
    }

    const verifier = createVerify("SHA256");
    verifier.update(params.rawBody);
    verifier.end();
    return verifier.verify(pem, Buffer.from(signature, "base64"));
  } catch {
    return false;
  }
}

export function recordMonitoredContractEvent(
  payload: Record<string, unknown>,
  signatureVerified: boolean,
): MonitoredContractEvent | null {
  const notificationType = String(payload.notificationType || "");
  const notification = payload.notification;
  if (!notification || typeof notification !== "object" || Array.isArray(notification)) {
    return null;
  }
  const n = notification as Record<string, unknown>;
  const contractAddress = String(n.contractAddress || "").toLowerCase();
  const txHash = String(n.txHash || "");
  const eventName = String(n.eventName || n.eventSignature || notificationType || "unknown");
  const blockchain = String(n.blockchain || "ARC");
  if (!contractAddress || !txHash) return null;

  const entry: MonitoredContractEvent = {
    id: `${txHash.slice(0, 14)}-${Date.now()}`,
    notificationType: notificationType || "contracts.eventLog",
    blockchain,
    contractAddress,
    txHash,
    eventName,
    topics: Array.isArray(n.topics) ? n.topics.map(String) : [],
    data: String(n.data || "0x"),
    timestamp: String(payload.timestamp || new Date().toISOString()),
    receivedAt: new Date().toISOString(),
    signatureVerified,
  };

  recentContractEvents.unshift(entry);
  if (recentContractEvents.length > MAX_RECENT_EVENTS) {
    recentContractEvents.length = MAX_RECENT_EVENTS;
  }
  return entry;
}

export function getRecentMonitoredContractEvents(limit = 25): MonitoredContractEvent[] {
  return recentContractEvents.slice(0, Math.max(1, Math.min(limit, MAX_RECENT_EVENTS)));
}

export async function createCircleEventMonitor(params: {
  blockchain: string;
  contractAddress: string;
  eventSignature: string;
}): Promise<{ ok: boolean; status: number; monitor?: unknown; error?: string }> {
  const apiKey = process.env.CIRCLE_API_KEY?.trim();
  if (!apiKey) {
    return { ok: false, status: 503, error: "CIRCLE_API_KEY is not configured." };
  }
  const res = await fetch(CIRCLE_EVENT_MONITORS_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      idempotencyKey: randomUUID(),
      blockchain: params.blockchain,
      contractAddress: params.contractAddress,
      eventSignature: params.eventSignature,
    }),
    signal: AbortSignal.timeout(8_000),
    cache: "no-store",
  });
  const data = await res.json().catch(() => null);
  return res.ok
    ? { ok: true, status: res.status, monitor: data }
    : { ok: false, status: res.status, error: JSON.stringify(data) };
}

export function clearMonitoredEventsForTest(): void {
  recentContractEvents.length = 0;
}
