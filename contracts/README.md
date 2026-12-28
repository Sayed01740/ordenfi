# OrdenFi custom contracts (Arc Testnet)

This folder contains **OrdenFi’s own Solidity** — separate from Circle USDC / CCTP / App Kit contracts.

## Contract

| Contract | Purpose |
|----------|---------|
| `OrdenFiRegistry` | On-chain project identity + module/agent registrations |
| `OrdenFiRouter` | V1 execution router for swaps, sends, and CCTP v2 bridges |
| `OrdenFiRouterV2` | V2 router with `SwapExecutedV2` telemetry, protocol & partner fee splits |
| `OrdenFiRouterV3` | V3 router (`0xa207bb7c8550311a5d255eb6f78207935f2e7523`) adding Permit2 Universal Router routing (Uniswap V2/V3/xStocks) and EIP-2612 `permit()` single-tx swaps |

## Prerequisites

1. **Foundry** — https://getfoundry.sh  
   ```bash
   curl -L https://foundry.paradigm.xyz | bash
   foundryup
   ```
   On Windows: use **WSL** or install Foundry for Windows.

2. **Wallet with Arc Testnet USDC** (gas)  
   - Faucet: https://faucet.circle.com  
   - Chain ID: `5042002`  
   - RPC: `https://rpc.testnet.arc.network`

3. **Never commit private keys**

## One-time setup

```bash
cd contracts
git clone --depth 1 --branch v1.16.2 https://github.com/foundry-rs/forge-std lib/forge-std
```

Create `contracts/.env` (gitignored):

```ini
ARC_TESTNET_RPC_URL=https://rpc.testnet.arc.network
PRIVATE_KEY=0xYOUR_PRIVATE_KEY_FROM_RABBY_EXPORT
ORDENFI_METADATA_URI=https://ordenfi.xyz/identity/ordenfi-agent.json
```

## Test locally

```bash
forge test -vv
```

## Deploy to Arc Mainnet (Chain ID 5042)

```bash
# PowerShell
$env:ARC_RPC_URL="https://rpc.mainnet.arc.io"
$env:PRIVATE_KEY="0xYOUR_MAINNET_DEPLOYER_PRIVATE_KEY"
$env:ORDENFI_METADATA_URI="https://ordenfi.xyz/identity/ordenfi-agent.json"

forge script script/DeployOrdenFiRegistry.s.sol:DeployOrdenFiRegistry `
  --rpc-url $env:ARC_RPC_URL `
  --chain-id 5042 `
  --broadcast `
  -vvvv
```

Or bash:
```bash
forge script script/DeployOrdenFiRegistry.s.sol:DeployOrdenFiRegistry \
  --rpc-url https://rpc.mainnet.arc.io \
  --chain-id 5042 \
  --private-key $PRIVATE_KEY \
  --broadcast \
  -vvvv
```

Save the printed address and add to your `.env.local` / Vercel environment:
```ini
NEXT_PUBLIC_ORDENFI_REGISTRY=0x...
```

## Deploy to Arc Testnet (Chain ID 5042002)

```bash
# PowerShell
$env:ARC_TESTNET_RPC_URL="https://rpc.testnet.arc.network"
$env:PRIVATE_KEY="0x..."
$env:ORDENFI_METADATA_URI="https://ordenfi.xyz/identity/ordenfi-agent.json"

forge script script/DeployOrdenFiRegistry.s.sol:DeployOrdenFiRegistry `
  --rpc-url $env:ARC_TESTNET_RPC_URL `
  --broadcast `
  -vvvv
```

Or bash:

```bash
source .env
forge script script/DeployOrdenFiRegistry.s.sol:DeployOrdenFiRegistry \
  --rpc-url $ARC_TESTNET_RPC_URL \
  --broadcast \
  -vvvv
```

Save the printed address:

```text
OrdenFiRegistry deployed at: 0x...
```

## Verify on Arc Explorer

```bash
forge verify-contract 0xYOUR_DEPLOYED_ADDRESS src/OrdenFiRegistry.sol:OrdenFiRegistry \
  --chain-id 5042 \
  --verifier blockscout \
  --verifier-url https://explorer.arc.io/api/ \
  --constructor-args $(cast abi-encode "constructor(string)" "https://ordenfi.xyz/identity/ordenfi-agent.json")
```

## Register the main agent on-chain (after deploy)

```bash
cast send $REGISTRY "register(string,string,string)" \
  "OrdenFi Agent" "agent" "https://ordenfi.xyz/identity/ordenfi-agent.json" \
  --rpc-url $ARC_TESTNET_RPC_URL \
  --private-key $PRIVATE_KEY
```

## Read project info

```bash
cast call $REGISTRY "projectInfo()(string,string,address,string,bool,uint256)" \
  --rpc-url $ARC_TESTNET_RPC_URL
```

## After deploy — update OrdenFi app

Put the address in Vercel env / docs:

```ini
NEXT_PUBLIC_ORDENFI_REGISTRY=0xYourDeployedAddress
```

Then wire the Agents page / identity UI to call `projectInfo()` and `register()`.

## Official Arc guide

https://docs.arc.io/arc/tutorials/deploy-on-arc
