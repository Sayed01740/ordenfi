/** Docs structure. Each page's text lives in content/docs/<slug>.md. */
export type DocPage = { slug: string; title: string; description: string };
export type DocGroup = { title: string; pages: DocPage[] };

export const DOC_GROUPS: DocGroup[] = [
  {
    title: "Get started",
    pages: [
      { slug: "quick-start", title: "Quick start", description: "Connect a wallet, get USDC on Arc and make a first payment." },
      { slug: "networks", title: "Networks and tokens", description: "Chain IDs, RPC addresses, explorers and official token addresses." },
      { slug: "wallets", title: "Wallets", description: "Supported wallets, approvals and what you are asked to sign." },
    ],
  },
  {
    title: "Move money",
    pages: [
      { slug: "swap", title: "Swap", description: "Compare routes on Arc and swap with a check for large losses." },
      { slug: "send", title: "Send", description: "Send USDC, EURC or cirBTC, or pay in one token and deliver another." },
      { slug: "bridge", title: "Bridge", description: "Move USDC between Arc and other chains with Circle CCTP." },
    ],
  },
  {
    title: "Business payments",
    pages: [
      { slug: "receive", title: "Payment links and QR", description: "Ask for USDC with a link or a QR code." },
      { slug: "invoices", title: "Invoices", description: "Send a USDC invoice that reads its paid status from Arc." },
      { slug: "batch-payments", title: "Batch payments", description: "Pay up to 200 people with one signature and save the list." },
      { slug: "escrow", title: "Escrow", description: "Hold USDC or EURC until work is delivered." },
      { slug: "receipts", title: "Receipts and statements", description: "Print a receipt or download a monthly CSV." },
    ],
  },
  {
    title: "AI",
    pages: [
      { slug: "kona", title: "Kona assistant", description: "Ask questions and prepare payments in plain language." },
      { slug: "auto-pilot", title: "Auto-Pilot", description: "An optional vault with a limit per transaction." },
      { slug: "mcp", title: "Claude, ChatGPT and Cursor", description: "Connect an AI app to Ordenfi through its MCP server." },
    ],
  },
  {
    title: "Costs and help",
    pages: [
      { slug: "fees", title: "Fees and gas", description: "What each action costs, with measured gas figures." },
      { slug: "troubleshooting", title: "Troubleshooting", description: "Fix failed swaps, paused bridges and wallet problems." },
      { slug: "faq", title: "FAQ", description: "Short answers to common questions." },
      { slug: "glossary", title: "Glossary", description: "The terms used in the app and these docs." },
    ],
  },
  {
    title: "Developers",
    pages: [
      { slug: "api", title: "API reference", description: "Public endpoints for quotes, tokens and volume." },
      { slug: "examples", title: "Code examples", description: "Working examples in curl, TypeScript and Solidity events." },
      { slug: "errors-and-limits", title: "Errors and limits", description: "Rate limits, error codes and how to retry." },
      { slug: "contracts", title: "Smart contracts", description: "Addresses, main functions and who controls them." },
      { slug: "architecture", title: "Architecture", description: "How the app, the APIs and the contracts fit together." },
    ],
  },
  {
    title: "About",
    pages: [
      { slug: "security", title: "Security and risks", description: "What is protected, what you have to trust and how to report a bug." },
      { slug: "changelog", title: "Changelog", description: "What changed in the app and the contracts." },
      { slug: "brand", title: "Brand", description: "Name, logo files and colors." },
    ],
  },
];

export const DOC_PAGES: DocPage[] = DOC_GROUPS.flatMap((group) => group.pages);

export function getDocPage(slug: string): DocPage | undefined {
  return DOC_PAGES.find((page) => page.slug === slug);
}

export function getDocNeighbours(slug: string): { previous?: DocPage; next?: DocPage } {
  const index = DOC_PAGES.findIndex((page) => page.slug === slug);
  return { previous: DOC_PAGES[index - 1], next: index < 0 ? undefined : DOC_PAGES[index + 1] };
}

/** The docs used to be one page. Old #links still open the right page. */
export const LEGACY_DOC_ANCHORS: Record<string, string> = {
  overview: "/docs/quick-start",
  "arc-network": "/docs/networks",
  "core-engine": "/docs/swap",
  swap: "/docs/swap",
  send: "/docs/send",
  bridge: "/docs/bridge",
  fees: "/docs/fees",
  receive: "/docs/receive",
  "batch-payroll": "/docs/batch-payments",
  kona: "/docs/kona",
  activity: "/docs/receipts",
  developers: "/docs/api",
  "circle-arc": "/docs/architecture",
  security: "/docs/security",
  contracts: "/docs/contracts",
  changelog: "/docs/changelog",
  faq: "/docs/faq",
  glossary: "/docs/glossary",
  more: "/docs",
};
