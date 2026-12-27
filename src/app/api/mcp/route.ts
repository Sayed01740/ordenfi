import { NextResponse } from "next/server";
import { z } from "zod";
import { MCP_TOOLS } from "@/lib/mcp/tools";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { readLimitedJson } from "@/lib/read-limited-json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 45;

/**
 * Remote MCP server (Streamable HTTP, stateless). Public and read-only: tools return
 * data or a link to a filled-in form. It holds no keys and cannot sign or send.
 */
const PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const MAX_BODY_BYTES = 64 * 1024;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, Authorization, MCP-Protocol-Version, Mcp-Session-Id, Last-Event-ID",
  "Access-Control-Max-Age": "86400",
};
const INSTRUCTIONS =
  "Ordenfi prepares USDC payments, payroll, invoices, escrow and swaps on the Arc network. The prepare_ tools never move money: they return a reviewUrl the user opens to check the form and finish it with their own wallet. Always show the user every recipient and amount you were given next to the link. Copy addresses exactly and never guess one. Use mainnet unless the user asks for testnet.";

type RpcId = string | number | null;

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { ...CORS, "Cache-Control": "no-store" } });
const rpcResult = (id: RpcId, result: unknown) => reply({ jsonrpc: "2.0", id, result });
const rpcError = (id: RpcId, code: number, message: string, status = 200) => reply({ jsonrpc: "2.0", id, error: { code, message } }, status);

const TOOL_LIST = MCP_TOOLS.map(({ name, title, description, schema }) => ({
  name,
  title,
  description,
  inputSchema: z.toJSONSchema(schema, { io: "input" }),
  annotations: { title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: name.startsWith("get_") },
}));

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

export function GET() {
  return reply({ error: "This is an MCP server. Add this URL to an AI app as a custom connector." }, 405);
}

export async function POST(req: Request) {
  // AI apps call from shared addresses, so the limit covers many users at once.
  if (!rateLimit(`mcp:${clientIp(req)}`, { windowMs: 60_000, max: 300 }).ok) {
    return rpcError(null, -32000, "Too many requests. Try again in a minute.", 429);
  }
  const version = req.headers.get("mcp-protocol-version");
  if (version && !PROTOCOL_VERSIONS.includes(version)) return rpcError(null, -32000, "Unsupported MCP-Protocol-Version.", 400);

  const body = await readLimitedJson(req, MAX_BODY_BYTES);
  if (!body.ok) return body.reason === "too_large" ? rpcError(null, -32600, "Request is too large.", 413) : rpcError(null, -32700, "Invalid JSON.", 400);
  const message = body.value as { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: Record<string, unknown> } | null;
  if (!message || typeof message !== "object" || Array.isArray(message) || message.jsonrpc !== "2.0") {
    return rpcError(null, -32600, "Send one JSON-RPC 2.0 message per request.", 400);
  }
  // Notifications and responses need no answer.
  if (message.id === undefined || typeof message.method !== "string") return new NextResponse(null, { status: 202, headers: CORS });
  if (typeof message.id !== "string" && typeof message.id !== "number") return rpcError(null, -32600, "Invalid request id.", 400);
  const id = message.id;
  const params = message.params && typeof message.params === "object" ? message.params : {};

  switch (message.method) {
    case "initialize":
      return rpcResult(id, {
        protocolVersion: PROTOCOL_VERSIONS.includes(String(params.protocolVersion)) ? params.protocolVersion : PROTOCOL_VERSIONS[0],
        capabilities: { tools: {} },
        serverInfo: { name: "ordenfi", title: "Ordenfi", version: "1.0.0" },
        instructions: INSTRUCTIONS,
      });
    case "ping":
      return rpcResult(id, {});
    case "tools/list":
      return rpcResult(id, { tools: TOOL_LIST });
    case "tools/call": {
      const tool = MCP_TOOLS.find((t) => t.name === params.name);
      if (!tool) return rpcError(id, -32602, `Unknown tool: ${String(params.name).slice(0, 80)}`);
      const failed = (text: string) => rpcResult(id, { isError: true, content: [{ type: "text", text }] });
      const args = tool.schema.safeParse(params.arguments ?? {});
      if (!args.success) return failed(z.prettifyError(args.error));
      try {
        const result = await tool.run(args.data as never, siteOrigin(req));
        return rpcResult(id, { content: [{ type: "text", text: JSON.stringify(result, null, 2) }], structuredContent: result });
      } catch (error) {
        // Library errors can carry RPC URLs and request details; keep those out of the answer.
        const text = error instanceof Error && error.name === "Error" ? error.message : "This request failed. Try again shortly.";
        return failed(text.slice(0, 600));
      }
    }
    default:
      return rpcError(id, -32601, "Method not found.");
  }
}

/** Links must never point at a host an attacker put in the Host header. */
function siteOrigin(req: Request): string {
  const { hostname, origin } = new URL(req.url);
  return hostname === "localhost" || hostname === "127.0.0.1" ? origin : "https://ordenfi.xyz";
}
