import { describe, expect, it } from "vitest";
import { cleanErrorText, isExpectedError } from "./error-text";

const KEY = "ab".repeat(32);
const ADDRESS = "0x" + "1a".repeat(20);

describe("cleanErrorText", () => {
  it.each([
    [`failed for 0x${KEY}`, KEY],
    [`failed for ${KEY}`, KEY],
    [`signature 0x${KEY}${KEY}1b`, KEY],
    [`to ${ADDRESS}`, ADDRESS],
    ["from someone@example.com", "someone@example.com"],
    ["https://rpc.example/v1?key=topsecret", "topsecret"],
    ["https://ordenfi.xyz/invoice#i=payload", "payload"],
    ["Authorization: Bearer abc.def", "abc.def"],
    ['{"apiKey":"TEST_API_KEY:one:two"}', "one:two"],
    ["eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.c2lnbmF0dXJlLXZhbHVl", "eyJzdWIi"],
    ["bad phrase: legal winner thank year wave sausage worth useful legal winner thank yellow", "sausage"],
  ])("hides the private part of %s", (text, secret) => {
    expect(cleanErrorText(text, 500)).not.toContain(secret);
  });

  it("keeps what is needed to find the fault", () => {
    const stack = "TypeError: x is undefined\n    at Swap (https://ordenfi.xyz/_next/static/chunks/app/page-1f2e3d4c.js:1:2345)";
    expect(cleanErrorText(stack, 500)).toBe(stack);
    expect(cleanErrorText("Swap reverted: TRANSFER_FROM_FAILED after 12 seconds", 500)).toBe("Swap reverted: TRANSFER_FROM_FAILED after 12 seconds");
  });

  it("handles anything thrown and stays short", () => {
    const loop: Record<string, unknown> = {};
    loop.self = loop;
    for (const value of [undefined, null, 4, loop, new Error("x"), { message: "y" }]) expect(typeof cleanErrorText(value, 50)).toBe("string");
    expect(cleanErrorText("hello ".repeat(5_000), 100).length).toBeLessThanOrEqual(100);
  });
});

it("does not count the user pressing Reject as a fault", () => {
  expect(isExpectedError({ code: 4001 })).toBe(true);
  expect(isExpectedError(new Error("User rejected the request."))).toBe(true);
  expect(isExpectedError(new Error("Transaction was rejected in your wallet."))).toBe(true);
  expect(isExpectedError(new Error("Circle rejected the kit key"))).toBe(false);
  expect(isExpectedError(new Error("execution reverted"))).toBe(false);
});
