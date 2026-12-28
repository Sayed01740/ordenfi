Install [viem](https://viem.sh) for the TypeScript examples:

```bash
npm install viem
```

## Set up Arc in viem

```ts
import { createPublicClient, defineChain, http } from "viem";

export const arc = defineChain({
  id: 5042,
  name: "Arc Mainnet",
  nativeCurrency: { name: "USDC", symbol: "USDC", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc.mainnet.arc.io"] } },
  blockExplorers: { default: { name: "Arc Explorer", url: "https://explorer.arc.io" } },
});

export const client = createPublicClient({ chain: arc, transport: http() });
```

## Read a USDC balance

```ts
import { erc20Abi, formatUnits } from "viem";

const USDC = "0x3600000000000000000000000000000000000000";

const balance = await client.readContract({
  address: USDC,
  abi: erc20Abi,
  functionName: "balanceOf",
  args: ["0xYourAddress"],
});

console.log(formatUnits(balance, 6)); // The ERC-20 form has 6 decimals
```

## Quote a swap

```ts
const EURC = "0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c1";
const query = new URLSearchParams({ tokenIn: USDC, tokenOut: EURC, amountIn: "10000000" });

const response = await fetch(`https://ordenfi.xyz/api/kyberswap/route?${query}`);
const body = await response.json();
if (!response.ok) throw new Error(body.error);

const { routeSummary } = body.data;
console.log(`10 USDC gives ${formatUnits(BigInt(routeSummary.amountOut), 6)} EURC`);
```

## Read an escrow

```ts
import { parseAbi } from "viem";

const abi = parseAbi([
  "struct Task { uint256 id; address client; address agent; address token; uint256 amount; uint256 createdAt; uint256 deadline; uint8 status; string taskDetailsUri; string proofUri; }",
  "function getTask(uint256 taskId) view returns (Task)",
]);

const task = await client.readContract({
  address: "0x206ffcc9510E9ffF0F0262D2d7485D8Cc13f023F",
  abi,
  functionName: "getTask",
  args: [1n],
});

const status = ["Active", "Submitted", "Released", "Disputed", "Refunded"][task.status];
```

If the task does not exist, `task.id` is `0n`.

## Follow swaps through the router

```ts
import { parseAbiItem } from "viem";

const event = parseAbiItem(
  "event SwapExecutedV2(address indexed payer, address indexed recipient, address indexed tokenOut, address tokenIn, uint256 amountIn, uint256 grossOut, uint256 netOut, uint256 protocolFee, address partnerRecipient, uint256 partnerFee, bytes32 routeHash)",
);

client.watchEvent({
  address: "0xa207bb7c8550311a5d255eb6f78207935f2e7523",
  event,
  onLogs: (logs) => logs.forEach((log) => console.log(log.transactionHash, log.args.netOut)),
});
```

## Call the MCP server directly

```bash
curl -X POST https://ordenfi.xyz/api/mcp \
  -H "content-type: application/json" \
  -H "accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_network_info","arguments":{}}}'
```
