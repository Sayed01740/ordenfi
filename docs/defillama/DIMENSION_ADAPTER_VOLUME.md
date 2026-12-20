# DeFiLlama Volume Adapters (`DefiLlama/dimension-adapters`)

Per maintainer `@bheluga` and CodeRabbit on [PR #11793](https://github.com/DefiLlama/dimension-adapters/pull/11793), `OrdenFiRouter` routes swaps via DEX/aggregator liquidity and bridges via Circle CCTP v2, so it lives in `aggregators/` and `bridge-aggregators/`.

## 1. `aggregators/ordenfi/index.ts` (Swap Volume)

```ts
import { FetchOptions, FetchResultVolume, SimpleAdapter } from "../../adapters/types";
import { CHAIN } from "../../helpers/chains";
import ADDRESSES from "../../helpers/coreAssets.json";

// Verified OrdenFiRouter on Arc Mainnet: https://explorer.arc.io/address/0x11A77a75f468E57Fa8C009F54764E389B4f3fE32?tab=contract
const ORDENFI_ROUTER_ARC = "0x11A77a75f468E57Fa8C009F54764E389B4f3fE32";
const NATIVE_ZERO = "0x0000000000000000000000000000000000000000";
// keccak256("SWAP")
const ACTION_SWAP = "0x497a7733c30c446bed91d579fce5ede8c3e0fbcdbe90a491d0a07e91d5b88b71";

const ORDENFI_ACTION_EVENT =
  "event OrdenFiAction(address indexed user, bytes32 indexed actionType, address indexed tokenIn, address recipient, uint256 amountIn, string tag)";

const fetch = async (options: FetchOptions): Promise<FetchResultVolume> => {
  const dailyVolume = options.createBalances();

  const logs = await options.getLogs({
    target: ORDENFI_ROUTER_ARC,
    eventAbi: ORDENFI_ACTION_EVENT,
    maxBlockRange: 5000,
  });

  for (const log of logs) {
    if (String(log.actionType).toLowerCase() !== ACTION_SWAP) continue;
    const tokenIn = String(log.tokenIn).toLowerCase();
    const amountIn = BigInt(log.amountIn);
    if (tokenIn === NATIVE_ZERO) {
      // Arc native gas token is 18-decimal USDC; convert to 6-decimal ERC-20 USDC units.
      dailyVolume.add(ADDRESSES.arc.USDC, amountIn / 10n ** 12n);
    } else {
      dailyVolume.add(tokenIn, amountIn);
    }
  }

  return { dailyVolume };
};

const adapter: SimpleAdapter = {
  version: 2,
  pullHourly: true,
  chains: [CHAIN.ARC],
  start: "2026-12-05",
  fetch,
  methodology: {
    Volume: "Total swap volume routed through OrdenFiRouter on Arc Mainnet via OrdenFiAction (SWAP) events.",
  },
};

export default adapter;
```

## 2. `bridge-aggregators/ordenfi/index.ts` (CCTP v2 Bridge Volume)

```ts
import { FetchOptions, FetchResultVolume, SimpleAdapter } from "../../adapters/types";
import { CHAIN } from "../../helpers/chains";
import ADDRESSES from "../../helpers/coreAssets.json";

// Verified OrdenFiRouter on Arc Mainnet: https://explorer.arc.io/address/0x11A77a75f468E57Fa8C009F54764E389B4f3fE32?tab=contract
const ORDENFI_ROUTER_ARC = "0x11A77a75f468E57Fa8C009F54764E389B4f3fE32";
const NATIVE_ZERO = "0x0000000000000000000000000000000000000000";
// keccak256("BRIDGE_CCTP")
const ACTION_BRIDGE_CCTP = "0x2feffd6831e9df7d7dec38e57cb0ce65f9a7fb9ebdd39679fd39c8fb02b13883";

const ORDENFI_ACTION_EVENT =
  "event OrdenFiAction(address indexed user, bytes32 indexed actionType, address indexed tokenIn, address recipient, uint256 amountIn, string tag)";

const fetch = async (options: FetchOptions): Promise<FetchResultVolume> => {
  const dailyBridgeVolume = options.createBalances();

  const logs = await options.getLogs({
    target: ORDENFI_ROUTER_ARC,
    eventAbi: ORDENFI_ACTION_EVENT,
    maxBlockRange: 5000,
  });

  for (const log of logs) {
    if (String(log.actionType).toLowerCase() !== ACTION_BRIDGE_CCTP) continue;
    const tokenIn = String(log.tokenIn).toLowerCase();
    const amountIn = BigInt(log.amountIn);
    if (tokenIn === NATIVE_ZERO) {
      // Arc native gas token is 18-decimal USDC; convert to 6-decimal ERC-20 USDC units.
      dailyBridgeVolume.add(ADDRESSES.arc.USDC, amountIn / 10n ** 12n);
    } else {
      dailyBridgeVolume.add(tokenIn, amountIn);
    }
  }

  return { dailyBridgeVolume };
};

const adapter: SimpleAdapter = {
  version: 2,
  pullHourly: true,
  chains: [CHAIN.ARC],
  start: "2026-12-05",
  fetch,
  methodology: {
    BridgeVolume: "Total cross-chain USDC bridge volume routed through OrdenFiRouter on Arc Mainnet via Circle CCTP v2 (OrdenFiAction BRIDGE_CCTP events).",
  },
};

export default adapter;
```


---

## 3. `OrdenFiRouterV2` & `OrdenFiRouterV3` Upgrades (Volume + Fees + Revenue + Partner Fees)

Both `OrdenFiRouterV2` (`0x0123735279dbF2E327B7ac1071fB470bd72e9CA5`) and `OrdenFiRouterV3` (`0xa207bb7c8550311a5d255eb6f78207935f2e7523`, adding Permit2 Universal Router routing and EIP-2612 `permit()`) are deployed and verified on Arc Mainnet (`5042`). `aggregators/ordenfi/index.ts` can read **both** `OrdenFiRouter` (`v1`) `OrdenFiAction` events and `OrdenFiRouterV2` / `OrdenFiRouterV3` `SwapExecutedV2` events in a single adapter:

- **One-sided core-asset accounting:** Uses `tokenIn` when `tokenIn` is USDC/core asset, or `grossOut` (`tokenOut`) when `tokenOut` is USDC/core asset (capturing `EURC -> USDC` and `cirBTC -> USDC` swaps accurately).
- **DefiLlama Fees & Revenue:**
  - `dailyFees`: `protocolFee + partnerFee`
  - `dailyRevenue` & `dailyProtocolRevenue`: `protocolFee` (sent to OrdenFi treasury)
  - `dailySupplySideRevenue`: `partnerFee` (0–100 bps paid on-chain to Developer API integrators)
