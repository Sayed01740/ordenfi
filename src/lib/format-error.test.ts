import { describe, expect, it } from "vitest";
import { formatErrorMessage } from "./format-error";

describe("formatErrorMessage", () => {
  it("extracts Error messages and prefers viem shortMessage", () => {
    expect(formatErrorMessage(new Error("Insufficient USDC"))).toBe("Insufficient USDC");
    const viemLike = Object.assign(new Error("Long verbose trace"), {
      shortMessage: "Execution reverted for user.",
    });
    expect(formatErrorMessage(viemLike)).toBe("Execution reverted for user.");
  });

  it("never returns [object Object] for plain EIP-1193 or nested RPC objects", () => {
    expect(formatErrorMessage({ code: 4001, message: "User rejected the request." })).toBe(
      "User rejected the request.",
    );
    expect(formatErrorMessage({ error: { message: "Gas estimation failed" } })).toBe(
      "Gas estimation failed",
    );
    expect(formatErrorMessage({ code: 4001 })).toBe("Transaction was rejected in your wallet.");
    expect(formatErrorMessage("[object Object]", "Fallback message")).toBe("Fallback message");
    expect(formatErrorMessage({}, "Fallback message")).toBe("Fallback message");
  });
});
