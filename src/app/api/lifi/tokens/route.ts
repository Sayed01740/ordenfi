import { NextRequest, NextResponse } from "next/server";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { isLookalikeToken } from "@/lib/token-safety";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LIFI_TOKENS_URL = "https://li.quest/v1/tokens";

export async function GET(req: NextRequest) {
  const rl = rateLimit(`lifi-tokens:${clientIp(req)}`, { windowMs: 60_000, max: 60 });
  if (!rl.ok) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  const chainsParam = req.nextUrl.searchParams.get("chains")?.trim() || "5042,8453";
  if (!/^\d+(,\d+)*$/.test(chainsParam)) {
    return NextResponse.json({ error: "Invalid chains parameter." }, { status: 400 });
  }

  const headers: Record<string, string> = { Accept: "application/json" };
  const apiKey = process.env.LIFI_API_KEY?.trim();
  if (apiKey) headers["x-lifi-api-key"] = apiKey;

  try {
    const res = await fetch(`${LIFI_TOKENS_URL}?chains=${encodeURIComponent(chainsParam)}`, {
      method: "GET",
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !data) {
      return NextResponse.json(
        { error: "Failed to load LI.FI tokens." },
        { status: res.status >= 400 ? res.status : 502 },
      );
    }

    // Best-effort logo enrichment for Arc Mainnet (5042) tokens missing logoURI
    const tokensMap = (data.tokens && typeof data.tokens === "object"
      ? (data.tokens as Record<string, Array<Record<string, unknown>>>)
      : null);
    const arcTokens = tokensMap?.["5042"];
    if (Array.isArray(arcTokens) && arcTokens.length > 0) {
      const missingAddrs = arcTokens
        .filter(
          (t) =>
            !t.logoURI &&
            typeof t.address === "string" &&
            /^0x[a-fA-F0-9]{40}$/.test(t.address) &&
            t.address !== "0x0000000000000000000000000000000000000000",
        )
        .map((t) => String(t.address).toLowerCase());

      if (missingAddrs.length > 0) {
        const logoByAddr = new Map<string, string>();
        const chunks: string[][] = [];
        for (let i = 0; i < missingAddrs.length; i += 30) {
          chunks.push(missingAddrs.slice(i, i + 30));
        }
        await Promise.all(
          chunks.map(async (chunk) => {
            try {
              const gtRes = await fetch(
                `https://api.geckoterminal.com/api/v2/networks/arc/tokens/multi/${chunk.join(",")}`,
                {
                  headers: { Accept: "application/json" },
                  signal: AbortSignal.timeout(3_000),
                },
              );
              if (!gtRes.ok) return;
              const gtJson = (await gtRes.json().catch(() => null)) as {
                data?: Array<{ attributes?: { address?: string; image_url?: string | null } }>;
              } | null;
              for (const item of gtJson?.data ?? []) {
                const addr = item.attributes?.address?.toLowerCase();
                const img = item.attributes?.image_url;
                if (addr && img && !img.includes("missing.png")) {
                  logoByAddr.set(addr, img);
                }
              }
            } catch {
              // Non-blocking enrichment; ignore timeout/network errors
            }
          }),
        );
        if (logoByAddr.size > 0) {
          for (const t of arcTokens) {
            if (!t.logoURI && typeof t.address === "string") {
              const img = logoByAddr.get(t.address.toLowerCase());
              if (img) t.logoURI = img;
            }
          }
        }
      }

      // Also merge active Arc Mainnet pool tokens from GeckoTerminal (best-effort)
      const knownAddrs = new Set(
        arcTokens
          .map((t) => (typeof t.address === "string" ? t.address.toLowerCase() : ""))
          .filter(Boolean),
      );
      const poolEndpoints = [
        "https://api.geckoterminal.com/api/v2/networks/arc/trending_pools?include=base_token,quote_token",
        "https://api.geckoterminal.com/api/v2/networks/arc/pools?include=base_token,quote_token&page=1",
      ];
      await Promise.all(
        poolEndpoints.map(async (ep) => {
          try {
            const pRes = await fetch(ep, {
              headers: { Accept: "application/json" },
              signal: AbortSignal.timeout(3_000),
            });
            if (!pRes.ok) return;
            const pJson = (await pRes.json().catch(() => null)) as {
              included?: Array<{
                type?: string;
                attributes?: {
                  address?: string;
                  name?: string;
                  symbol?: string;
                  decimals?: number;
                  image_url?: string | null;
                };
              }>;
            } | null;
            for (const inc of pJson?.included ?? []) {
              if (inc.type !== "token" || !inc.attributes) continue;
              const addr = inc.attributes.address?.trim();
              const symbol = inc.attributes.symbol?.trim();
              const decimals = inc.attributes.decimals;
              if (
                !addr ||
                !symbol ||
                !/^0x[a-fA-F0-9]{40}$/.test(addr) ||
                addr === "0x0000000000000000000000000000000000000000" ||
                knownAddrs.has(addr.toLowerCase()) ||
                typeof decimals !== "number"
              ) {
                continue;
              }
              knownAddrs.add(addr.toLowerCase());
              const img = inc.attributes.image_url;
              arcTokens.push({
                chainId: 5042,
                address: addr,
                symbol,
                name: inc.attributes.name || symbol,
                decimals,
                ...(img && !img.includes("missing.png") ? { logoURI: img } : {}),
              });
            }
          } catch {
            // Non-blocking enrichment
          }
        }),
      );

      // Merge whitelisted KyberSwap Arc tokens & logos (pages 1-2, best-effort)
      try {
        const kyPages = await Promise.all(
          [1, 2].map((page) =>
            fetch(
              `https://ks-setting.kyberswap.com/api/v1/tokens?chainIds=5042&page=${page}&pageSize=100`,
              { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(3_000) },
            )
              .then((r) => (r.ok ? r.json() : null))
              .catch(() => null),
          ),
        );
        for (const kyRaw of kyPages) {
          const kyJson = kyRaw as {
            data?: {
              tokens?: Array<{
                address?: string;
                symbol?: string;
                name?: string;
                decimals?: number;
                logoURI?: string;
                isWhitelisted?: boolean;
              }>;
            };
          } | null;
          for (const kt of kyJson?.data?.tokens ?? []) {
            if (!kt.address || !kt.symbol || typeof kt.decimals !== "number") continue;
            const lower = kt.address.toLowerCase();
            if (knownAddrs.has(lower)) {
              if (kt.logoURI) {
                const existing = arcTokens.find(
                  (t) => typeof t.address === "string" && t.address.toLowerCase() === lower,
                );
                if (existing && !existing.logoURI) existing.logoURI = kt.logoURI;
              }
              continue;
            }
            if (!kt.isWhitelisted) continue;
            knownAddrs.add(lower);
            arcTokens.push({
              chainId: 5042,
              address: kt.address,
              symbol: kt.symbol,
              name: kt.name || kt.symbol,
              decimals: kt.decimals,
              verificationStatus: "verified",
              ...(kt.logoURI ? { logoURI: kt.logoURI } : {}),
            });
          }
        }
      } catch {
        // Non-blocking KyberSwap token enrichment
      }
    }

    // Pool data includes tokens that reuse Circle's symbols (e.g. a memecoin called "USDC").
    for (const [chainId, list] of Object.entries(tokensMap ?? {})) {
      if (!tokensMap || !Array.isArray(list)) continue;
      tokensMap[chainId] = list.filter(
        (t) => !isLookalikeToken(Number(chainId), { symbol: String(t.symbol ?? ""), address: String(t.address ?? "") }),
      );
    }

    return NextResponse.json(data, {
      headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "LI.FI token fetch failed.";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
