import { afterEach, expect, it, vi } from "vitest";
import { resolveSiweOrigin } from "./siwe";

afterEach(() => vi.unstubAllEnvs());

const origin = (appUrl: string) => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", appUrl);
  return resolveSiweOrigin(new Request("https://ordenfi.xyz/api/auth/nonce", { headers: { host: "ordenfi.xyz" } }));
};

it.each(["https://agfusion.vercel.app", "https://ordenfi.xyz", "https://ordenfi.xyz/"])(
  "names ordenfi.xyz in the sign-in message when the app address is %s",
  (appUrl) => expect(origin(appUrl)).toEqual({ domain: "ordenfi.xyz", uri: "https://ordenfi.xyz" }),
);

it("still ignores a site that is not ours", () => {
  vi.stubEnv("NEXT_PUBLIC_APP_DOMAIN", "ordenfi.xyz");
  expect(origin("https://example.com").domain).toBe("ordenfi.xyz");
});
