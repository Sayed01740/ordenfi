import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "./route";

vi.mock("@/lib/shared-rate-limit", () => ({ sharedRateLimit: async () => ({ ok: true }) }));

const circle = vi.fn();
beforeEach(() => {
  vi.stubEnv("CIRCLE_API_KEY", "key");
  vi.stubGlobal("fetch", circle);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  circle.mockReset();
});

const ask = (body: unknown) =>
  POST(new Request("http://localhost/api/circle/pw/token", { method: "POST", body: JSON.stringify(body) }));

it("never gives a user token for an email alone", async () => {
  const response = await ask({ email: "someone@example.com" });
  expect(response.status).toBe(400);
  expect(circle).not.toHaveBeenCalled();
});

it("only asks Circle to email a code, and drops anything that could open the wallet", async () => {
  circle.mockResolvedValue(Response.json({
    data: { deviceToken: "d", deviceEncryptionKey: "k", otpToken: "o", userToken: "SECRET", encryptionKey: "SECRET" },
  }));
  const response = await ask({ email: "Someone@Example.com", deviceId: "device-1" });
  expect(await response.json()).toEqual({ deviceToken: "d", deviceEncryptionKey: "k", otpToken: "o" });
  expect(circle).toHaveBeenCalledTimes(1);
  expect(circle.mock.calls[0][0]).toBe("https://api.circle.com/v1/w3s/users/email/token");
  expect(JSON.parse(circle.mock.calls[0][1].body)).toMatchObject({ email: "someone@example.com", deviceId: "device-1" });
});

it("fails closed when Circle cannot send the code", async () => {
  circle.mockResolvedValue(Response.json({ code: 155138, message: "smtp detail" }, { status: 400 }));
  const response = await ask({ email: "someone@example.com", deviceId: "device-1" });
  expect(response.status).toBe(502);
  expect(JSON.stringify(await response.json())).not.toContain("smtp detail");
});
