import { BlockList, isIP } from "node:net";

/**
 * Simple in-memory rate limiter (single instance).
 * For multi-instance prod, swap to Redis.
 */

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();

export function rateLimit(
  key: string,
  opts: { windowMs: number; max: number },
): { ok: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || now >= b.resetAt) {
    if (buckets.size >= 10_000) {
      for (const [k, v] of buckets) {
        if (now >= v.resetAt) buckets.delete(k);
        if (buckets.size < 8_000) break;
      }
    }
    b = { count: 0, resetAt: now + opts.windowMs };
    buckets.set(key, b);
  }
  b.count += 1;
  const remaining = Math.max(0, opts.max - b.count);
  if (b.count > opts.max) {
    return { ok: false, remaining: 0, resetAt: b.resetAt };
  }
  return { ok: true, remaining, resetAt: b.resetAt };
}

/** Cloudflare's published addresses: https://www.cloudflare.com/ips/ (checked 2027-01-01). */
const CLOUDFLARE_RANGES = [
  "173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22", "141.101.64.0/18",
  "108.162.192.0/18", "190.93.240.0/20", "188.114.96.0/20", "197.234.240.0/22", "198.41.128.0/17",
  "162.158.0.0/15", "104.16.0.0/13", "104.24.0.0/14", "172.64.0.0/13", "131.0.72.0/22",
  "2400:cb00::/32", "2606:4700::/32", "2803:f800::/32", "2405:b500::/32", "2405:8100::/32",
  "2a06:98c0::/29", "2c0f:f248::/32",
];

let cloudflare: BlockList | undefined;

function isCloudflare(ip: string): boolean {
  const version = isIP(ip);
  if (!version) return false;
  if (!cloudflare) {
    cloudflare = new BlockList();
    for (const range of CLOUDFLARE_RANGES) {
      const [network, bits] = range.split("/");
      cloudflare.addSubnet(network, Number(bits), network.includes(":") ? "ipv6" : "ipv4");
    }
  }
  return cloudflare.check(ip, version === 6 ? "ipv6" : "ipv4");
}

/** One home or phone holds a whole IPv6 /64, so its many addresses count as one visitor. */
function visitorKey(ip: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1];
  if (isIP(ip) !== 6) return ip;
  const [head, tail] = new URL(`http://[${ip.split("%")[0]}]`).hostname.slice(1, -1).split("::");
  const start = head ? head.split(":") : [];
  const end = tail ? tail.split(":") : [];
  const groups = [...start, ...Array<string>(8 - start.length - end.length).fill("0"), ...end];
  return `${groups.slice(0, 4).join(":")}::/64`;
}

/**
 * The visitor's address, for rate limits.
 * Vercel sets x-vercel-forwarded-for to whoever connected to it. For ordenfi.xyz that is Cloudflare,
 * so the visitor is in cf-connecting-ip. Anyone can send that header straight to Vercel, so it counts
 * only when the connection really came from Cloudflare.
 */
export function clientIp(req: Request): string {
  const cfIp = req.headers.get("cf-connecting-ip")?.trim();
  const vercelIp = req.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
  if (vercelIp) return visitorKey(cfIp && isIP(cfIp) && isCloudflare(vercelIp) ? cfIp : vercelIp);
  if (cfIp) return visitorKey(cfIp);
  const real = req.headers.get("x-real-ip")?.trim();
  if (real) return visitorKey(real);
  const forwarded = req.headers.get("x-forwarded-for")?.split(",").map((p) => p.trim()).filter(Boolean);
  return visitorKey(forwarded?.at(-1) || "unknown");
}

/** Periodic cleanup to avoid unbounded memory */
setInterval(() => {
  const now = Date.now();
  for (const [k, b] of buckets) {
    if (now >= b.resetAt) buckets.delete(k);
  }
}, 60_000).unref?.();
