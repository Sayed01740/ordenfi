import { describe, expect, it } from "vitest";
import {
  arcOnSameNetwork,
  assertSameNetworkType,
  bridgeChainForWallet,
  bridgeRouteProblem,
  bridgeTokenFromText,
} from "./bridge-route";
import { EVM_MAINNET_BRIDGE_CHAINS, EVM_TESTNET_BRIDGE_CHAINS, getEvmBridgeChains } from "./cctp-chains";
import { CHAINS, chainForNetwork, resolveChain } from "./chains";

const NAMES = ["arc", "base", "ethereum", "arbitrum", "optimism", "polygon", "avalanche", "unichain", "linea", "hyperevm", "world chain"];

describe("chain names", () => {
  it.each([true, false])("a plain name follows the active network (mainnet: %s)", (isMainnet) => {
    expect(NAMES.map((n) => resolveChain(n, isMainnet)).sort()).toEqual([...getEvmBridgeChains(isMainnet)].sort());
  });

  it("a name that says its network keeps it", () => {
    expect(resolveChain("polygon amoy", true)).toBe("Polygon_Amoy_Testnet");
    expect(resolveChain("base sepolia", true)).toBe("Base_Sepolia");
    expect(resolveChain("arbitrum mainnet", false)).toBe("Arbitrum");
  });

  it("pairs every bridge chain with a chain on the other network", () => {
    expect(EVM_MAINNET_BRIDGE_CHAINS.map((c) => chainForNetwork(c, false)).sort()).toEqual([...EVM_TESTNET_BRIDGE_CHAINS].sort());
    for (const c of EVM_MAINNET_BRIDGE_CHAINS) expect(CHAINS[c].testnet).toBe(false);
  });
});

describe("bridge routes", () => {
  it("refuses to mix a testnet with a mainnet, both ways", () => {
    expect(bridgeRouteProblem("Arc_Mainnet", "Polygon_Amoy_Testnet", "USDC")).toMatch(/testnet.*Did you mean Polygon\?/);
    expect(bridgeRouteProblem("Avalanche_Fuji", "Arc_Mainnet", "USDC")).toMatch(/testnet/);
    expect(() => assertSameNetworkType("Arc_Mainnet", "Polygon_Amoy_Testnet")).toThrow(/testnet/);
  });

  it("lets every pair the Bridge page offers through", () => {
    for (const isMainnet of [true, false]) {
      const chains = getEvmBridgeChains(isMainnet);
      for (const from of chains) for (const to of chains) {
        if (from === to) continue;
        expect(bridgeRouteProblem(from, to, "USDC")).toBeNull();
        expect(() => assertSameNetworkType(from, to)).not.toThrow();
        expect(bridgeChainForWallet(from, isMainnet)).toBe(from);
      }
    }
  });

  it("refuses networks and tokens it cannot bridge", () => {
    expect(bridgeRouteProblem("Arc_Mainnet", "Sonic", "USDC")).toMatch(/can't bridge with Sonic/);
    expect(bridgeRouteProblem("Arc_Mainnet", "Base", "USDT")).toMatch(/can't bridge USDT/);
    expect(bridgeRouteProblem("Arc_Mainnet", "Arc_Mainnet", "USDC")).toMatch(/different/);
  });

  it("does not turn a named testnet into real money on a mainnet wallet", () => {
    expect(bridgeChainForWallet("Polygon_Amoy_Testnet", true)).toBe("Polygon_Amoy_Testnet");
    expect(bridgeChainForWallet("Polygon", false)).toBe("Polygon_Amoy_Testnet");
    expect(bridgeChainForWallet("Arc_Testnet", true)).toBe("Arc_Mainnet");
  });

  it("bridge and pay lands on the Arc network the money came from", () => {
    expect(arcOnSameNetwork("Base")).toBe("Arc_Mainnet");
    expect(arcOnSameNetwork("Base_Sepolia")).toBe("Arc_Testnet");
  });
});

describe("bridgeTokenFromText", () => {
  it.each([
    ["Bridge 5 USDC from Arc to Base", "USDC"],
    ["Bridge 5 EURC from Arc to Base", "EURC"],
    ["bridge 0.01 cirbtc from arc to ethereum", "cirBTC"],
    ["Bridge 1 WETH from Arc to Ethereum", "wETH"],
    ["Bridge 5 from Arc to Base", "USDC"],
    ["Bridge $5 from Arc to Base", "USDC"],
    ["Bridge 5 dollars from Arc to Base", "USDC"],
    ["bridge 5 base to arc", "USDC"],
    ["bridge 5 to base from arc", "USDC"],
    ["Bridge 5 USDC to Base from Arc", "USDC"],
    ["Bridge 5 ARGUS from Arc to Base", "ARGUS"],
    ["Bridge 0.1 ETH from Arc to Base", "ETH"],
    ["Bridge 5 USDT from Arc to Base", "USDT"],
  ])("%s → %s", (text, token) => expect(bridgeTokenFromText(text)).toBe(token));
});
