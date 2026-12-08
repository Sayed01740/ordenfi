import { describe, expect, it } from "vitest";
import { keccak256, toHex } from "viem";
import { aggregateOrdenFiActions, ARC_MAINNET_ROUTER_BASELINE } from "./protocol-volume";

const ACTION_SEND_NATIVE = keccak256(toHex("SEND_NATIVE"));
const ACTION_BRIDGE_CCTP = keccak256(toHex("BRIDGE_CCTP"));
const ACTION_SWAP = keccak256(toHex("SWAP"));

describe("aggregateOrdenFiActions", () => {
  it("aggregates native USDC (18 dec), ERC-20 USDC (6 dec), and agent tags accurately", () => {
    const res = aggregateOrdenFiActions([
      {
        actionType: ACTION_SEND_NATIVE,
        tokenIn: "0x0000000000000000000000000000000000000000",
        amountIn: 3_500_000_000_000_000_000n,
        tag: "ordenfi.xyz:send",
      },
      {
        actionType: ACTION_BRIDGE_CCTP,
        tokenIn: "0x3600000000000000000000000000000000000000",
        amountIn: 100_052_449n,
        tag: "ordenfi.xyz:bridge:auto-relayer",
      },
      {
        actionType: ACTION_SWAP,
        tokenIn: "0x3600000000000000000000000000000000000000",
        amountIn: 50_000_000n,
        tag: "ordenfi.xyz:swap:lifi",
      },
      {
        actionType: ACTION_SEND_NATIVE,
        tokenIn: "0x0000000000000000000000000000000000000000",
        amountIn: 5_000_000_000_000_000_000n,
        tag: "ordenfi.xyz:agent-fund",
      },
      {
        actionType: ACTION_SWAP,
        tokenIn: "0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c1",
        amountIn: 45_936_138n,
        tag: "ordenfi.xyz:swap:lifi",
      },
    ]);

    expect(res).toEqual({
      totalUsdc: 158.552449,
      sendUsdc: 3.5,
      bridgeUsdc: 100.052449,
      swapUsdc: 50,
      agentUsdc: 5,
      totalEvents: 5,
      usdcEvents: 4,
    });
  });

  it("accumulates incremental events on top of the Arc Mainnet baseline checkpoint", () => {
    const res = aggregateOrdenFiActions(
      [
        {
          actionType: ACTION_SEND_NATIVE,
          tokenIn: "0x0000000000000000000000000000000000000000",
          amountIn: 2_000_000_000_000_000_000n,
          tag: "ordenfi.xyz:agent-send",
        },
      ],
      ARC_MAINNET_ROUTER_BASELINE,
    );

    expect(res.totalUsdc).toBe(Math.round((ARC_MAINNET_ROUTER_BASELINE.totalUsdc + 2) * 1_000_000) / 1_000_000);
    expect(res.agentUsdc).toBe(2);
    expect(res.totalEvents).toBe(ARC_MAINNET_ROUTER_BASELINE.totalEvents + 1);
    expect(res.usdcEvents).toBe(ARC_MAINNET_ROUTER_BASELINE.usdcEvents + 1);
  });
});
