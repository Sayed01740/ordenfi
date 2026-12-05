import { afterEach, describe, expect, it } from "vitest";
import {
  encodeRouterBridgeCCTP,
  encodeRouterSendNative,
  getOrdenFiRouterAddress,
} from "@/lib/dapp/router";

describe("OrdenFiRouter client helper", () => {
  const origMainnet = process.env.NEXT_PUBLIC_ORDENFI_MAINNET_ROUTER_ADDRESS;
  const origTestnet = process.env.NEXT_PUBLIC_ORDENFI_TESTNET_ROUTER_ADDRESS;
  const origShared = process.env.NEXT_PUBLIC_ORDENFI_ROUTER_ADDRESS;

  afterEach(() => {
    process.env.NEXT_PUBLIC_ORDENFI_MAINNET_ROUTER_ADDRESS = origMainnet;
    process.env.NEXT_PUBLIC_ORDENFI_TESTNET_ROUTER_ADDRESS = origTestnet;
    process.env.NEXT_PUBLIC_ORDENFI_ROUTER_ADDRESS = origShared;
  });

  it("returns undefined when router address is not configured (safe fallback)", () => {
    delete process.env.NEXT_PUBLIC_ORDENFI_MAINNET_ROUTER_ADDRESS;
    delete process.env.NEXT_PUBLIC_ORDENFI_TESTNET_ROUTER_ADDRESS;
    delete process.env.NEXT_PUBLIC_ORDENFI_ROUTER_ADDRESS;
    expect(getOrdenFiRouterAddress(true)).toBeUndefined();
    expect(getOrdenFiRouterAddress(false)).toBeUndefined();
  });

  it("returns configured mainnet/testnet router addresses", () => {
    process.env.NEXT_PUBLIC_ORDENFI_MAINNET_ROUTER_ADDRESS = "0x1111111111111111111111111111111111111111";
    process.env.NEXT_PUBLIC_ORDENFI_TESTNET_ROUTER_ADDRESS = "0x2222222222222222222222222222222222222222";
    expect(getOrdenFiRouterAddress(true)).toBe("0x1111111111111111111111111111111111111111");
    expect(getOrdenFiRouterAddress(false)).toBe("0x2222222222222222222222222222222222222222");
  });

  it("encodes sendNative and bridgeCCTP calldata cleanly", () => {
    const sendData = encodeRouterSendNative("0x3333333333333333333333333333333333333333", "ordenfi.xyz:send");
    expect(sendData.startsWith("0x")).toBe(true);

    const bridgeData = encodeRouterBridgeCCTP({
      tokenMessenger: "0x28b5a0e9C621a5BadaA536219b3a228C8168cf5d",
      usdc: "0x3600000000000000000000000000000000000000",
      amount: 1_000_000n,
      destinationDomain: 6,
      mintRecipient: "0x0000000000000000000000003333333333333333333333333333333333333333",
      destinationCaller: "0x0000000000000000000000000000000000000000000000000000000000000000",
      maxFee: 0n,
      minFinalityThreshold: 1000,
      hookData: "0x",
    });
    expect(bridgeData.startsWith("0x")).toBe(true);
  });
});
