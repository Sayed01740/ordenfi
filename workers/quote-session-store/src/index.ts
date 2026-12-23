export interface D1RunResult {
  success: boolean;
  meta: { changes: number };
}

export interface D1AllResult<T = Record<string, unknown>> {
  success: boolean;
  results?: T[];
}

export interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  run(): Promise<D1RunResult>;
  all?<T = Record<string, unknown>>(): Promise<D1AllResult<T>>;
}

export interface D1Database {
  prepare(query: string): D1Statement;
}

export interface Env {
  DB: D1Database;
  API_TOKEN: string;
}

export interface ScheduledController {
  scheduledTime: number;
  cron: string;
}

const CHAIN_ID = 5042;
const MAX_SESSION_TTL_SECONDS = 300;
const HASH_PATTERN = /^[a-f0-9]{64}$/;
const ACCOUNT_PATTERN = /^0x[0-9a-f]{40}$/;

function json(body: Record<string, unknown>, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", "Content-Type": "application/json" },
  });
}

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let i = 0; i < left.length; i += 1) {
    mismatch |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }
  return mismatch === 0;
}

function authorized(request: Request, token: string): boolean {
  if (!token || token.length < 32) return false;
  const header = request.headers.get("authorization") || "";
  const prefix = "Bearer ";
  if (!header.startsWith(prefix)) return false;
  return constantTimeEqual(header.slice(prefix.length), token);
}

async function readBody(request: Request, maxBytes = 4096): Promise<Record<string, unknown> | null> {
  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (declaredLength > maxBytes || !request.body) return null;

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } catch {
    await reader.cancel().catch(() => undefined);
    return null;
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return value !== null && typeof value === "object" && !Array.isArray(value)
      ? value as Record<string, unknown>
      : null;
  } catch {
    return null;
  }
}

function validBinding(body: Record<string, unknown>): boolean {
  return typeof body.tokenHash === "string" &&
    HASH_PATTERN.test(body.tokenHash) &&
    typeof body.account === "string" &&
    ACCOUNT_PATTERN.test(body.account) &&
    body.account === body.account.toLowerCase() &&
    body.chainId === CHAIN_ID;
}

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  const safe = /^[\t\r ]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function handleRequest(request: Request, env: Env): Promise<Response> {
  if (!authorized(request, env.API_TOKEN)) return json({ error: "unauthorized" }, 401);

  const url = new URL(request.url);
  const now = Math.floor(Date.now() / 1000);

  if (request.method === "GET" && (url.pathname === "/v1/transactions/list" || url.pathname === "/v1/transactions/export")) {
    const wallet = url.searchParams.get("wallet")?.trim().toLowerCase() || "";
    const since = Number(url.searchParams.get("since") || 0);
    const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || 100), 1), 1000);
    try {
      const stmt = wallet && ACCOUNT_PATTERN.test(wallet)
        ? env.DB.prepare(
            "SELECT client_id, wallet_address, type, status, amount, token, token_out, from_chain, to_chain, recipient, tx_hash, explorer_url, execution_mode, message, steps_json, created_at, updated_at FROM ordenfi_transactions WHERE wallet_address = ? AND created_at >= ? ORDER BY created_at DESC LIMIT ?",
          ).bind(wallet, Number.isFinite(since) ? since : 0, limit)
        : env.DB.prepare(
            "SELECT client_id, wallet_address, type, status, amount, token, token_out, from_chain, to_chain, recipient, tx_hash, explorer_url, execution_mode, message, steps_json, created_at, updated_at FROM ordenfi_transactions WHERE created_at >= ? ORDER BY created_at DESC LIMIT ?",
          ).bind(Number.isFinite(since) ? since : 0, limit);
      const res = stmt.all ? await stmt.all() : { success: false, results: [] };
      if (!res.success) return json({ error: "storage_unavailable" }, 503);
      const rows = res.results || [];
      if (url.pathname === "/v1/transactions/export") {
        const headers = [
          "created_at_iso",
          "wallet_address",
          "type",
          "status",
          "amount",
          "token",
          "token_out",
          "from_chain",
          "to_chain",
          "recipient",
          "tx_hash",
          "explorer_url",
          "execution_mode",
          "client_id",
        ];
        const lines = [
          headers.join(","),
          ...rows.map((r) =>
            [
              new Date(Number(r.created_at || 0) * 1000).toISOString(),
              r.wallet_address,
              r.type,
              r.status,
              r.amount,
              r.token,
              r.token_out,
              r.from_chain,
              r.to_chain,
              r.recipient,
              r.tx_hash,
              r.explorer_url,
              r.execution_mode,
              r.client_id,
            ]
              .map(csvCell)
              .join(","),
          ),
        ];
        return new Response(lines.join("\n"), {
          status: 200,
          headers: {
            "Cache-Control": "no-store",
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": 'attachment; filename="ordenfi-transactions.csv"',
          },
        });
      }
      return json({ ok: true, count: rows.length, transactions: rows });
    } catch {
      return json({ error: "storage_unavailable" }, 503);
    }
  }

  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  if (url.pathname === "/v1/transactions/record") {
    const body = await readBody(request, 16384);
    if (!body) return json({ error: "invalid_request" }, 400);
    const clientId = typeof body.clientId === "string" ? body.clientId.trim() : "";
    const type = typeof body.type === "string" ? body.type.trim() : "";
    const status = typeof body.status === "string" ? body.status.trim() : "";
    const amount = typeof body.amount === "string" ? body.amount.trim() : "";
    const token = typeof body.token === "string" ? body.token.trim() : "";
    if (!clientId || !type || !status || !amount || !token) {
      return json({ error: "invalid_transaction" }, 400);
    }
    const walletRaw = typeof body.walletAddress === "string" ? body.walletAddress.trim().toLowerCase() : "";
    const walletAddress = ACCOUNT_PATTERN.test(walletRaw) ? walletRaw : null;
    try {
      const result = await env.DB.prepare(
        `INSERT INTO ordenfi_transactions (
           client_id, wallet_address, type, status, amount, token, token_out,
           from_chain, to_chain, recipient, tx_hash, explorer_url,
           execution_mode, message, steps_json, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(client_id) DO UPDATE SET
           wallet_address = COALESCE(excluded.wallet_address, ordenfi_transactions.wallet_address),
           status = excluded.status,
           tx_hash = COALESCE(excluded.tx_hash, ordenfi_transactions.tx_hash),
           explorer_url = COALESCE(excluded.explorer_url, ordenfi_transactions.explorer_url),
           message = COALESCE(excluded.message, ordenfi_transactions.message),
           steps_json = COALESCE(excluded.steps_json, ordenfi_transactions.steps_json),
           updated_at = excluded.updated_at`,
      )
        .bind(
          clientId,
          walletAddress,
          type,
          status,
          amount,
          token,
          typeof body.tokenOut === "string" ? body.tokenOut : null,
          typeof body.fromChain === "string" ? body.fromChain : null,
          typeof body.toChain === "string" ? body.toChain : null,
          typeof body.recipient === "string" ? body.recipient : null,
          typeof body.txHash === "string" ? body.txHash : null,
          typeof body.explorerUrl === "string" ? body.explorerUrl : null,
          typeof body.executionMode === "string" ? body.executionMode : "live",
          typeof body.message === "string" ? body.message : null,
          typeof body.stepsJson === "string" ? body.stepsJson : null,
          now,
          now,
        )
        .run();
      if (!result.success) return json({ error: "storage_unavailable" }, 503);
      return json({ ok: true }, 201);
    } catch {
      return json({ error: "storage_unavailable" }, 503);
    }
  }

  const body = await readBody(request, 4096);
  if (!body) return json({ error: "invalid_request" }, 400);
  if (!validBinding(body)) return json({ error: "invalid_binding" }, 400);

  const tokenHash = body.tokenHash as string;
  const account = body.account as string;
  const chainId = body.chainId as number;

  try {
    if (url.pathname === "/v1/sessions/register") {
      const expiresAt = body.expiresAt;
      if (
        !Number.isSafeInteger(expiresAt) ||
        (expiresAt as number) <= now ||
        (expiresAt as number) > now + MAX_SESSION_TTL_SECONDS
      ) {
        return json({ error: "invalid_expiry" }, 400);
      }

      const result = await env.DB.prepare(
        "INSERT INTO arc_quote_sessions (token_hash, account, chain_id, expires_at) VALUES (?, ?, ?, ?)",
      ).bind(tokenHash, account, chainId, expiresAt).run();

      if (!result.success) return json({ error: "storage_unavailable" }, 503);
      return result.meta.changes === 1
        ? json({ ok: true }, 201)
        : json({ error: "session_not_registered" }, 503);
    }

    if (url.pathname === "/v1/sessions/consume") {
      const result = await env.DB.prepare(
        "UPDATE arc_quote_sessions SET consumed_at = ? WHERE token_hash = ? AND account = ? AND chain_id = ? AND expires_at > ? AND consumed_at IS NULL",
      ).bind(now, tokenHash, account, chainId, now).run();

      if (!result.success) return json({ error: "storage_unavailable" }, 503);
      return result.meta.changes === 1
        ? json({ ok: true })
        : json({ error: "invalid_or_consumed_session" }, 409);
    }

    return json({ error: "not_found" }, 404);
  } catch {
    return json({ error: "storage_unavailable" }, 503);
  }
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handleRequest(request, env);
  },
  async scheduled(_controller: ScheduledController, env: Env): Promise<void> {
    const cutoff = Math.floor(Date.now() / 1000) - 86_400;
    await env.DB.prepare(
      "DELETE FROM arc_quote_sessions WHERE token_hash IN (SELECT token_hash FROM arc_quote_sessions WHERE expires_at < ? ORDER BY expires_at LIMIT 500)",
    ).bind(cutoff).run();
  },
};
