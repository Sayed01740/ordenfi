import { afterEach, describe, expect, it, vi } from "vitest";
import { parseDraftHash } from "@/lib/action-draft";
import { GET, OPTIONS, POST } from "./route";

const A = "0x1111111111111111111111111111111111111111";
const send = (body: unknown, headers: Record<string, string> = {}, url = "https://ordenfi.xyz/api/mcp") =>
  POST(new Request(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) }));
const call = async (name: string, args: unknown, url?: string) =>
  (await (await send({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, {}, url)).json()).result;

describe("MCP endpoint", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("negotiates the protocol version", async () => {
    const init = async (protocolVersion: string) =>
      (await (await send({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion } })).json()).result;
    expect((await init("2025-06-18")).protocolVersion).toBe("2025-06-18");
    expect((await init("1999-01-01")).protocolVersion).toBe("2025-11-25");
    expect((await init("2025-06-18")).capabilities).toEqual({ tools: {} });
  });

  it("lists read-only tools with object schemas", async () => {
    const { result } = await (await send({ jsonrpc: "2.0", id: "x", method: "tools/list" })).json();
    expect(result.tools.map((t: { name: string }) => t.name)).toEqual([
      "get_network_info", "get_balances", "get_swap_quote", "prepare_swap", "prepare_payment", "prepare_payroll", "prepare_escrow", "get_escrow",
    ]);
    for (const tool of result.tools) {
      expect(tool.inputSchema.type).toBe("object");
      expect(tool.annotations.readOnlyHint).toBe(true);
      expect(tool.inputSchema.required ?? []).not.toContain("network");
    }
  });

  it("follows the transport rules", async () => {
    expect((await send({ jsonrpc: "2.0", method: "notifications/initialized" })).status).toBe(202);
    expect(GET().status).toBe(405);
    expect(OPTIONS().status).toBe(204);
    expect((await send("{oops")).status).toBe(400);
    expect((await send([{ jsonrpc: "2.0", id: 1, method: "ping" }])).status).toBe(400);
    expect((await send({ jsonrpc: "2.0", id: 1, method: "ping" }, { "MCP-Protocol-Version": "1.0" })).status).toBe(400);
    expect((await send(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping", params: { x: "a".repeat(70_000) } }))).status).toBe(413);
    expect((await (await send({ jsonrpc: "2.0", id: 1, method: "nope" })).json()).error.code).toBe(-32601);
    expect((await (await send({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "constructor" } })).json()).error.code).toBe(-32602);
  });

  it("prepares payroll as a link the app accepts", async () => {
    const result = await call("prepare_payroll", { label: "Jan", payments: [{ recipient: A, amount: "10", label: "Ana" }, { recipient: A.replaceAll("1", "2"), amount: "2.5" }] });
    expect(result.structuredContent).toMatchObject({ status: "needs_user_signature", network: "Arc Mainnet", total: "12.5 USDC" });
    expect(parseDraftHash(new URL(result.structuredContent.reviewUrl).hash)).toMatchObject({ type: "batch", chain: "Arc_Mainnet", rows: [{ address: A }, { amountUsdc: "2.5" }] });
  });

  it("returns readable tool errors", async () => {
    expect(await call("prepare_payment", { recipient: "0x12", amount: "1" })).toMatchObject({ isError: true });
    expect((await call("prepare_payment", { recipient: A })).content[0].text).toContain("amount");
    expect((await call("prepare_swap", { tokenIn: "USDC", tokenOut: "USDC", amount: "1" })).isError).toBe(true);
  });

  it("never builds links to the requested host", async () => {
    const result = await call("prepare_payment", { recipient: A, amount: "1" }, "https://evil.example/api/mcp");
    expect(result.structuredContent.reviewUrl).toMatch(/^https:\/\/ordenfi\.xyz\/app#draft=/);
  });

  it("formats a live quote and hides upstream failures", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ code: 0, data: { routeSummary: { amountOut: "934567", gasUsd: "0.004" } } })));
    expect((await call("get_swap_quote", { tokenIn: "USDC", tokenOut: "EURC", amount: "1" })).structuredContent.estimatedAmountOut).toBe("0.934567 EURC");
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed https://secret.example/key"); }));
    const failed = await call("get_swap_quote", { tokenIn: "USDC", tokenOut: "EURC", amount: "1" });
    expect(failed.isError).toBe(true);
    expect(failed.content[0].text).not.toContain("secret");
  });
});
