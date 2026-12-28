import { afterEach, expect, it, vi } from "vitest";
import { absoluteApiUrl } from "./tools";

afterEach(() => vi.unstubAllEnvs());

it.each([
  ["https://agfusion.vercel.app", "https://ordenfi.xyz/api/rpc"],
  ["https://ordenfi.xyz/", "https://ordenfi.xyz/api/rpc"],
  ["http://localhost:3000", "http://localhost:3000/api/rpc"],
])("server calls with the app address %s go to %s", (appUrl, expected) => {
  vi.stubEnv("NEXT_PUBLIC_APP_URL", appUrl);
  expect(absoluteApiUrl("/api/rpc")).toBe(expected);
});

it("uses the deployment's own address when none is set", () => {
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
  vi.stubEnv("VERCEL_URL", "preview.vercel.app");
  expect(absoluteApiUrl("/api/rpc")).toBe("https://preview.vercel.app/api/rpc");
});
