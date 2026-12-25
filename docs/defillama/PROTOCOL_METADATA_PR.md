# DefiLlama Protocol Metadata Update (`DefiLlama/defillama-server`)

Audit of `https://api.llama.fi/protocol/ordenfi` (`id: "9584"`) revealed:
- `url` is currently `""` (empty)
- `github` is `null`
- `audit_links` is `null`
- `description` is too brief and omits live Arc Mainnet swaps, CCTP v2 + Sui bridging, LI.FI routing, batch payments, and Auto-Pilot.

## Recommended Updated Entry (`defi/src/protocols/data4.ts`)

```ts
{
  id: "9584",
  name: "Ordenfi",
  address: null,
  symbol: "-",
  url: "https://ordenfi.xyz",
  description:
    "All-in-one stablecoin & DeFi workspace on Arc Mainnet: Uniswap V3 + Permit2 and LI.FI swaps (42+ tokens), Circle CCTP v2 native USDC bridging across EVM & Sui, EIP-5792 single-signature batch payroll (OrdenFiDisperse), milestone escrow (OrdenFiEscrow), and Kona AI with policy-capped Auto-Pilot vaults.",
  chain: "Arc",
  logo: `${baseIconsUrl}/ordenfi.jpg`,
  audits: "0",
  audit_note: "Open-source security specification and pre-execution Permit2/simulation guards documented in repository.",
  gecko_id: null,
  cmcId: null,
  category: "AI Agents",
  chains: ["Arc"],
  twitter: "ordenfi",
  github: ["Sayed01740"],
  openSource: true,
  audit_links: ["https://github.com/Sayed01740/ordenfi/blob/main/.github/SECURITY.md"],
  methodology:
    "TVL tracks total USDC and EURC locked in active OrdenFiEscrow contracts on Arc Mainnet (0x206ffcc9510E9ffF0F0262D2d7485D8Cc13f023F). Aggregator volume tracks swaps routed through OrdenFiRouter (0x11A77a75f468E57Fa8C009F54764E389B4f3fE32).",
}
```

## Clearing the Two Website Warnings
1. **"The website has not been listed on any community platforms"**:
   - First fix `url: "https://ordenfi.xyz"` and `github: ["Sayed01740"]` in `DefiLlama/defillama-server` so DefiLlama can resolve the domain.
   - Ensure `ordenfi.xyz` is listed in public Web3 directories (DappRadar, Arc Ecosystem Directory, DeBank, Alchemy Dapp Store).
2. **"The website has very low popularity"**:
   - Driven automatically by DefiLlama's domain traffic/Tranco ranking check; clears automatically as daily organic visitors to `ordenfi.xyz` grow.
