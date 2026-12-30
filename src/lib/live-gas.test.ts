import { describe, expect, it } from "vitest";
import { summarizePaidGas } from "./live-gas";
import { PAID_GAS, type PaidGas } from "./paid-gas";

const row = (action: PaidGas["action"], block: number, feeUsdc: number): PaidGas => ({ action, block, feeUsdc, txHash: `0x${block}` });

describe("summarizePaidGas", () => {
  it("takes the middle fee and links the newest transaction", () => {
    expect(summarizePaidGas([row("swap", 3, 0.01), row("swap", 9, 0.5), row("swap", 5, 0.02)])).toEqual({ swap: { feeUsdc: 0.02, count: 3, txHash: "0x9" } });
  });

  it("uses only the 20 newest, and leaves out an action nobody has done", () => {
    const rows = Array.from({ length: 30 }, (_, index) => row("send", index, index < 10 ? 100 : 1));
    expect(summarizePaidGas(rows)).toEqual({ send: { feeUsdc: 1, count: 20, txHash: "0x29" } });
  });

  it("starts from distinct real transactions", () => {
    expect(new Set(PAID_GAS.map((paid) => paid.txHash)).size).toBe(PAID_GAS.length);
    expect(PAID_GAS.every((paid) => /^0x[0-9a-f]{64}$/.test(paid.txHash) && paid.feeUsdc > 0)).toBe(true);
  });
});
