# OrdenFi — On-chain contracts & project identity

## Overview

OrdenFi deploys its own verified non-custodial smart contracts on **Arc Mainnet (`5042`)**, **Base Mainnet (`8453`)**, and **Arc Testnet (`5042002`)**, while settling stablecoin swaps, cross-chain transfers, and agent identity on official **Arc + Circle** infrastructure (USDC, EURC, CCTP v2, App Kit, and ERC-8004 registries).

### Deployed OrdenFi Contracts

| Contract | Network | Address | Purpose |
| :--- | :--- | :--- | :--- |
| **OrdenFiRouter** | Arc Mainnet (`5042`) | `0x11a77a75f468e57fa8c009f54764e389b4f3fe32` | Non-custodial Send (`USDC`/`EURC`), LI.FI Swap, and outbound CCTP v2 Bridge with `OrdenFiAction` events |
| **OrdenFiRouter** | Base Mainnet (`8453`) | `0xf25757227337130fb33a70a31affd782ffa44f6d` | Outbound Base → Arc CCTP v2 Bridge attribution via `OrdenFiAction` |
| **OrdenFiDisperse** | Arc Mainnet (`5042`) | `0x1E24dB5F90a5BaF8e11A4736F835Dfc43dCB23a0` | Single-signature batch stablecoin payroll |
| **OrdenFiEscrow** | Arc Mainnet (`5042`) | `0x206ffcc9510E9ffF0F0262D2d7485D8Cc13f023F` | Trustless milestone/task escrow for USDC & EURC |
| **OrdenFiRegistry** | Arc Mainnet (`5042`) | `0x06B16942e9bcE49b38281704eDBeE4CAE28FD884` | On-chain project & agent metadata anchor |

Your **project blockchain identity** is anchored by:

1. **Owner / deployer wallet:** `0xB00f41172c23d31571a3bE850AA0e81e58Ab8828`
2. **Verified OrdenFi contracts** listed above (`docs/DEPLOYED.md`)
3. **Optional ERC-8004 agent NFT** on Arc `IdentityRegistry` (see below)

---

## Network

| Field | Value |
|-------|--------|
| Network | Arc Testnet |
| Chain ID | `5042002` (`0x4cef52`) |
| RPC | `https://rpc.testnet.arc.network` |
| Explorer | https://testnet.arcscan.app |
| Gas | USDC |

---

## Contracts OrdenFi uses (official Arc / Circle)

### Stablecoins

| Asset | Address | Explorer |
|-------|---------|----------|
| **USDC** (native interface) | `0x3600000000000000000000000000000000000000` | [ArcScan](https://testnet.arcscan.app/address/0x3600000000000000000000000000000000000000) |
| **EURC** | `0x89B50855Aa3bE2F677cD6303Cec089B5F319D72a` | [ArcScan](https://testnet.arcscan.app/address/0x89B50855Aa3bE2F677cD6303Cec089B5F319D72a) |

### CCTP (bridge) — domain `26`

| Contract | Address |
|----------|---------|
| TokenMessengerV2 | `0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA` |
| MessageTransmitterV2 | `0xE737e5cEBEEBa77EFE34D4aa090756590b1CE275` |
| TokenMinterV2 | `0xb43db544E2c27092c107639Ad201b3dEfAbcF192` |
| MessageV2 | `0xbaC0179bB358A8936169a63408C8481D582390C4` |

### Gateway (unified balance style)

| Contract | Address |
|----------|---------|
| GatewayWallet | `0x0077777d7EBA4688BDeF3E311b846F25870A19B9` |
| GatewayMinter | `0x0022222ABE238Cc2C7Bb1f21003F0a260052475B` |

### Circle App Kit bridge (testnet EVM)

| Contract | Address |
|----------|---------|
| Bridge kit contract | `0xC5567a5E3370d4DBfB0540025078e283e36A363d` |

### ERC-8004 (agent identity) — for project agent registration

| Contract | Address |
|----------|---------|
| **IdentityRegistry** | `0x8004A818BFB912233c491871b3d84c89A494BD9e` |
| ReputationRegistry | `0x8004B663056A597Dffe9eCcC1965A193B7388713` |
| ValidationRegistry | `0x8004Cb1BF31DAf7788923b405b754f57acEB4272` |

Official refs:  
https://docs.arc.io/arc/references/contract-addresses  
https://docs.arc.io/arc/tutorials/register-your-first-ai-agent  

### OrdenFi product surfaces (not contracts)

| Asset | URL |
|-------|-----|
| Live app | https://ordenfi.xyz |
| Agent metadata JSON | https://ordenfi.xyz/identity/ordenfi-agent.json |
| X | https://x.com/OrdenFi |

---

## Your project blockchain identity (from wallet)

Fill in after connecting Rabby on Arc:

| Field | Value |
|-------|--------|
| **Project name** | OrdenFi |
| **Network** | Arc Testnet (`5042002`) |
| **Owner / deployer wallet** | `0xYOUR_WALLET` ← paste from Rabby |
| **Explorer (identity)** | `https://testnet.arcscan.app/address/0xYOUR_WALLET` |
| **Agent registry** | IdentityRegistry `0x8004A818BFB912233c491871b3d84c89A494BD9e` |
| **Agent ID** | *(after you register — e.g. tokenId `42`)* |
| **Global agent key (ERC-8004 style)** | `eip155:5042002:0x8004A818BFB912233c491871b3d84c89A494BD9e` + agentId |
| **Metadata URI** | `https://ordenfi.xyz/identity/ordenfi-agent.json` |

---

## How to register on-chain identity (Rabby + ArcScan / viem)

1. Fund wallet with Arc Testnet USDC: https://faucet.circle.com  
2. Call **IdentityRegistry.register(string)** with metadata URI:  
   `https://ordenfi.xyz/identity/ordenfi-agent.json`  
3. Contract: `0x8004A818BFB912233c491871b3d84c89A494BD9e`  
4. After tx confirms, find **Transfer** event → **tokenId** = your **Agent ID**  
5. Public identity page: ArcScan for your wallet + registry + agentId  

Full tutorial: https://docs.arc.io/arc/tutorials/register-your-first-ai-agent  

---

## Form-ready “Deployed contracts” block (copy-paste)

```
Network: Arc Testnet | Chain ID: 5042002

Project: OrdenFi
App: https://ordenfi.xyz
Owner wallet: 0xYOUR_WALLET

Contracts used (Circle / Arc official):
- USDC: 0x3600000000000000000000000000000000000000
- EURC: 0x89B50855Aa3bE2F677cD6303Cec089B5F319D72a
- CCTP TokenMessengerV2: 0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA
- CCTP MessageTransmitterV2: 0xE737e5cEBEEBa77EFE34D4aa090756590b1CE275
- App Kit Bridge (testnet): 0xC5567a5E3370d4DBfB0540025078e283e36A363d
- ERC-8004 IdentityRegistry: 0x8004A818BFB912233c491871b3d84c89A494BD9e

Agent metadata: https://ordenfi.xyz/identity/ordenfi-agent.json
Note: OrdenFi is an application layer; settlement uses official Arc/Circle contracts.
```
