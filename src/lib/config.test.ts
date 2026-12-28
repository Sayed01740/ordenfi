import { afterEach, expect, it, vi } from "vitest";
import { getAppConfigPublic } from "./config";

afterEach(() => vi.unstubAllEnvs());

it("the public config says a key is set without revealing any of it", () => {
  vi.stubEnv("KIT_KEY", "KIT_KEY:kitidkitid:kitsecretWXYZ");
  vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-QRSTUVsecretvalue");
  const config = getAppConfigPublic();
  expect(config.kitKeyConfigured).toBe(true);
  expect(config.llmConfigured).toBe(true);
  const text = JSON.stringify(config);
  expect(text).not.toMatch(/WXYZ|kitid|sk-a|QRST/);
  expect(text).not.toMatch(/anthropic|bazaarlink|googleapis/i);
  expect(Object.keys(config).filter((key) => /hint|prefix|len$|shape/i.test(key))).toEqual([]);
});
