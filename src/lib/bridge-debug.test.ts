import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { attachBridgeProviderDiagnostics } from "./bridge-debug";

const PERMIT_SIGNATURE = "0xpermitsignature";
const LOGIN_SIGNATURE = "0xloginsignature";

let sent: string[] = [];

function wallet() {
  return {
    request: vi.fn(async ({ method }: { method: string; params?: unknown[] }) => {
      if (method === "personal_sign") return LOGIN_SIGNATURE;
      if (method.startsWith("eth_signTypedData")) return PERMIT_SIGNATURE;
      return "0x13b2";
    }),
  };
}

beforeEach(() => {
  sent = [];
  const storage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  vi.stubGlobal("window", { localStorage: storage, sessionStorage: storage });
  vi.stubGlobal("navigator", { userAgent: "test" });
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
    sent.push(init.body);
    return new Response();
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("bridge wallet recording", () => {
  it("records a bridge request but never what was signed or the signature", async () => {
    const provider = wallet();
    const stop = attachBridgeProviderDiagnostics(provider, "bridge", "bridge-1");

    await provider.request({ method: "eth_chainId" });
    const permit = await provider.request({ method: "eth_signTypedData_v4", params: ["0xme", "permit-contents"] });
    const login = await provider.request({ method: "personal_sign", params: ["login-contents", "0xme"] });
    stop();

    expect(permit).toBe(PERMIT_SIGNATURE);
    expect(login).toBe(LOGIN_SIGNATURE);
    const log = sent.join("\n");
    expect(log).toContain("0x13b2");
    expect(log).toContain("eth_signTypedData_v4");
    for (const secret of [PERMIT_SIGNATURE, LOGIN_SIGNATURE, "permit-contents", "login-contents"]) {
      expect(log).not.toContain(secret);
    }
  });

  it("does not log signed contents when the wallet rejects", async () => {
    const provider = { request: async (_args: { method: string; params?: unknown[] }) => { throw new Error("User rejected"); } };
    const stop = attachBridgeProviderDiagnostics(provider, "bridge", "bridge-1");
    await expect(provider.request({ method: "personal_sign", params: ["login-contents"] })).rejects.toThrow("User rejected");
    stop();
    expect(sent.join("\n")).toContain("User rejected");
    expect(sent.join("\n")).not.toContain("login-contents");
  });

  it("stops when the bridge ends, and records the next bridge under its own id", async () => {
    const provider = wallet();
    const stopFirst = attachBridgeProviderDiagnostics(provider, "bridge", "bridge-1");
    stopFirst();
    expect(await provider.request({ method: "eth_chainId" })).toBe("0x13b2");
    expect(sent).toHaveLength(0);

    const stopSecond = attachBridgeProviderDiagnostics(provider, "bridge", "bridge-2");
    stopFirst();
    await provider.request({ method: "eth_chainId" });
    stopSecond();
    expect(sent).toHaveLength(2);
    expect(sent.every((body) => JSON.parse(body).sessionId === "bridge-2")).toBe(true);
  });
});
