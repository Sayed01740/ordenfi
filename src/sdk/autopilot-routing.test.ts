import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Address } from "viem";
import { encodeRouterSendNative } from "@/lib/dapp/router";

const walletAdapterMocks = vi.hoisted(() => ({
  request: vi.fn(),
  switchToArcNetwork: vi.fn(),
}));

vi.mock("@/sdk/wallet-adapter", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/sdk/wallet-adapter")>()),
  getInjectedProvider: async () => ({ request: walletAdapterMocks.request }),
  switchToArcNetwork: walletAdapterMocks.switchToArcNetwork,
}));

import { fundVaultAddress } from "./agent-autopilot";
import { executeCircleVaultSend } from "./circle-autopilot";

const OWNER = "0x1111111111111111111111111111111111111111" as Address;
const VAULT = "0x2222222222222222222222222222222222222222" as Address;
const RECIPIENT = "0x3333333333333333333333333333333333333333" as Address;
const ROUTER = "0x11a77a75f468e57fa8c009f54764e389b4f3fe32" as Address;
const TX_HASH = ("0x" + "aa".repeat(32)) as `0x${string}`;

describe("autopilot OrdenFiRouter attribution", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    walletAdapterMocks.switchToArcNetwork.mockResolvedValue(undefined);
    walletAdapterMocks.request.mockResolvedValue(TX_HASH);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("routes fundVaultAddress through OrdenFiRouter.sendNative on mainnet when configured", async () => {
    vi.stubEnv("NEXT_PUBLIC_ORDENFI_MAINNET_ROUTER_ADDRESS", ROUTER);
    const res = await fundVaultAddress(OWNER, VAULT, "5", true);

    expect(res.txHash).toBe(TX_HASH);
    expect(walletAdapterMocks.request).toHaveBeenCalledWith({
      method: "eth_sendTransaction",
      params: [
        {
          from: OWNER,
          to: ROUTER,
          value: "0x4563918244f40000",
          data: encodeRouterSendNative(VAULT, "ordenfi.xyz:agent-fund"),
        },
      ],
    });
  });

  it("falls back to direct transfer in fundVaultAddress when router env is unset", async () => {
    vi.stubEnv("NEXT_PUBLIC_ORDENFI_MAINNET_ROUTER_ADDRESS", "");
    await fundVaultAddress(OWNER, VAULT, "5", true);

    expect(walletAdapterMocks.request).toHaveBeenCalledWith({
      method: "eth_sendTransaction",
      params: [
        {
          from: OWNER,
          to: VAULT,
          value: "0x4563918244f40000",
        },
      ],
    });
  });

  it("routes executeCircleVaultSend through OrdenFiRouter.sendNative on mainnet when configured", async () => {
    vi.stubEnv("NEXT_PUBLIC_ORDENFI_MAINNET_ROUTER_ADDRESS", ROUTER);
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ txHash: TX_HASH, from: VAULT }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchSpy);

    const res = await executeCircleVaultSend({
      ownerAddress: OWNER,
      recipient: RECIPIENT,
      amount: "2.5",
      isMainnet: true,
    });

    expect(res.txHash).toBe(TX_HASH);
    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/autopilot/circle-wallet",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          action: "send_tx",
          ownerAddress: OWNER,
          isMainnet: true,
          to: ROUTER,
          data: encodeRouterSendNative(RECIPIENT, "ordenfi.xyz:agent-send"),
          valueWei: "2500000000000000000",
        }),
      }),
    );
  });
});
