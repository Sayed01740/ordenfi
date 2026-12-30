import { afterEach, describe, expect, it, vi } from "vitest";

const volume = vi.hoisted(() => vi.fn());
vi.mock("@/lib/live-gas", () => ({ getGasFigures: () => ({}) }));
vi.mock("@/lib/protocol-volume", () => ({ getArcMainnetProtocolVolume: volume }));

const totals = { totalUsdc: 10, swapUsdc: 5, sendUsdc: 3, bridgeUsdc: 2, totalEvents: 4, source: "rpc-incremental" };
const chain = (id: string) => vi.stubGlobal("fetch", vi.fn(async () => ({ json: async () => [{ id: 0, result: id }, { id: 1, result: "0x10" }] })));
const load = async () => { vi.resetModules(); return (await import("./live-network")).getLiveNetwork(); };

afterEach(() => vi.unstubAllGlobals());

describe("getLiveNetwork", () => {
  it("returns the block and complete totals", async () => {
    chain("0x13b2");
    volume.mockResolvedValue(totals);
    expect(await load()).toEqual({ block: 16, gas: {}, volume: { total: 10, swap: 5, send: 3, bridge: 2, actions: 4, counting: false } });
  });

  it.each([{ catchingUp: true }, { partial: true }, { degraded: true }, { source: "baseline" }])("says totals are incomplete for %o", async (state) => {
    chain("0x13b2");
    volume.mockResolvedValue({ ...totals, ...state });
    expect((await load()).volume?.counting).toBe(true);
  });

  it("shows no totals when they cannot be read, and refuses another network", async () => {
    chain("0x13b2");
    volume.mockRejectedValue(new Error("down"));
    expect((await load()).volume).toBeNull();
    chain("0x4cef52");
    await expect(load()).rejects.toThrow("Arc did not answer");
  });
});
