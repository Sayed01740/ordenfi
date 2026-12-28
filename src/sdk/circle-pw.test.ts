import { afterEach, expect, it, vi } from "vitest";

vi.mock("@circle-fin/w3s-pw-web-sdk", () => ({ W3SSdk: class {} }));
import { verifyEmailCode } from "./circle-pw";

afterEach(() => vi.unstubAllGlobals());

type Done = (error: unknown, result: unknown) => void;

function fakeSdk() {
  const state = { done: (() => {}) as Done, resend: () => {} };
  const sdk = {
    getDeviceId: async () => "device-1",
    updateConfigs: vi.fn((_configs: unknown, done: Done) => { state.done = done; }),
    setOnResendOtpEmail: (fn: () => void) => { state.resend = fn; },
    verifyOtp: vi.fn(),
  };
  return { sdk: sdk as never, spies: sdk, state };
}

const codeSent = () => Response.json({ deviceToken: "d", deviceEncryptionKey: "k", otpToken: "o" });

it("waits for the right code, allowing a wrong try and a resend", async () => {
  const send = vi.fn(async () => codeSent());
  vi.stubGlobal("fetch", send);
  const { sdk, spies, state } = fakeSdk();
  const login = verifyEmailCode(sdk, "a@example.com");
  await vi.waitFor(() => expect(spies.verifyOtp).toHaveBeenCalledTimes(1));

  state.done({ code: 155134, message: "wrong" }, undefined);
  state.resend();
  await vi.waitFor(() => expect(spies.verifyOtp).toHaveBeenCalledTimes(2));
  expect(send).toHaveBeenCalledTimes(2);

  state.done(undefined, { userToken: "token", encryptionKey: "key" });
  expect(await login).toEqual({ userToken: "token", encryptionKey: "key" });
});

it("stops when the code has expired or could not be sent", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => codeSent()));
  const { sdk, spies, state } = fakeSdk();
  const login = verifyEmailCode(sdk, "a@example.com");
  const expired = expect(login).rejects.toThrow("expired");
  await vi.waitFor(() => expect(spies.verifyOtp).toHaveBeenCalled());
  state.done({ code: 155130, message: "expired" }, undefined);
  await expired;

  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "Could not send" }, { status: 502 })));
  await expect(verifyEmailCode(fakeSdk().sdk, "a@example.com")).rejects.toThrow("Could not send");
});
