import { Transaction } from "@mysten/sui/transactions";
import { getWallets, type WalletAccount } from "@mysten/wallet-standard";

/**
 * Official Circle CCTP V2 Sui Move package and state object IDs.
 * Source: https://developers.circle.com/cctp/references/sui-packages
 */
export interface SuiCctpV2Config {
  network: "mainnet" | "testnet";
  suiChain: "sui:mainnet" | "sui:testnet";
  mtV2PackageId: string;
  mtV2StateId: string;
  tmmV2PackageId: string;
  tmmV2StateId: string;
  handlerPackageId: string;
  handlerStateId: string;
  usdcPackageId: string;
  treasuryId: string;
  explorerBaseUrl: string;
}

const SUI_CLOCK_ID = "0x6";
const SUI_DENY_LIST_ID = "0x403";

export const SUI_CCTP_V2_MAINNET: SuiCctpV2Config = {
  network: "mainnet",
  suiChain: "sui:mainnet",
  mtV2PackageId: "0x16bcfcfc465f96281663a344641c017de84529370e11aa3879d0dce43ad6db87",
  mtV2StateId: "0x0c067f7d325e5b60e3179712e7783534ba1556cbb3d359d8161497e37689230c",
  tmmV2PackageId: "0xeb14978abfe93a37c5d5bf86a0623b923553a5f0e794daac7724f1e2fdbfb830",
  tmmV2StateId: "0x06fb166941cd7bc095edc019d054a753ec3f1e4c25f28f2ecc4a6cfa0a9b1167",
  handlerPackageId: "0x185ed207c4d64fc594882ab927f9f3c6ff957aad03df8a731ba64378faeeb2bf",
  handlerStateId: "0xa32de8a6dd0178fb05f662929d55cddb69a25c26bde4b83f89e36d17ead94c41",
  usdcPackageId: "0xdba34672e30cb065b1f93e3ab55318768fd6fef66c15942c9f7cb846e2f900e7",
  treasuryId: "0x57d6725e7a8b49a7b2a612f6bd66ab5f39fc95332ca48be421c3229d514a6de7",
  explorerBaseUrl: "https://suiscan.xyz/mainnet/tx",
};

export const SUI_CCTP_V2_TESTNET: SuiCctpV2Config = {
  network: "testnet",
  suiChain: "sui:testnet",
  mtV2PackageId: "0xe9678cd42a81886e18e21361088071f275105636a4d3751e1d7f255211f73bbe",
  mtV2StateId: "0xfee3a2b47f9ef2de2405fc63d79194307945f8ea768815cfc46083bc20fbe6ed",
  tmmV2PackageId: "0x267d3c0cb776eace2840f27e4d33da9c6d952f9749403f1fe6579f4962ed3c64",
  tmmV2StateId: "0x72cb55cd14d01e6361386d6ea93eecda9fa1efc3c202b8dd69c1e4683e4c0ca0",
  handlerPackageId: "0xbe8479044396a45e07de2c7f14789c35b8338406eebc53b2527da56839a91561",
  handlerStateId: "0xfbd9c0517c4f0e1817445ee2be598806e3c392a465d7e3d773d1055f3f0eed32",
  usdcPackageId: "0xa1ec7fc00a6f40db9693ad1415d0c193ad3906494428cf252621037bd7117e29",
  treasuryId: "0x7170137d4a6431bf83351ac025baf462909bffe2877d87716374fb42b9629ebe",
  explorerBaseUrl: "https://suiscan.xyz/testnet/tx",
};

export function getSuiCctpV2Config(isMainnet: boolean): SuiCctpV2Config {
  return isMainnet ? SUI_CCTP_V2_MAINNET : SUI_CCTP_V2_TESTNET;
}

export function isSuiAddress(value: string): boolean {
  return /^0x[0-9a-fA-F]{64}$/.test(value.trim());
}

export function normalizeSuiAddress(value: string): `0x${string}` {
  const trimmed = value.trim();
  if (!isSuiAddress(trimmed)) {
    throw new Error("Invalid Sui address. Expected a 66-character 0x... address (32 bytes).");
  }
  return trimmed.toLowerCase() as `0x${string}`;
}

function hexToBytes(hex: string): number[] {
  const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
  if (!clean || clean.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(clean)) {
    throw new Error("Invalid hex payload for Sui CCTP V2 receive_message.");
  }
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i += 2) {
    bytes.push(parseInt(clean.slice(i, i + 2), 16));
  }
  return bytes;
}

/**
 * Builds the 4-step Circle CCTP V2 Sui Move receive/mint PTB:
 *  1. message_transmitter_v2::receive_message::receive_message
 *  2. token_messenger_minter_v2::handle_receive_message::prepare_mint
 *  3. stablecoin_handler::handler::mint
 *  4. token_messenger_minter_v2::handle_receive_message::complete_mint
 */
export function buildSuiReceiveV2Transaction(params: {
  isMainnet: boolean;
  messageHex: string;
  attestationHex: string;
}): Transaction {
  const cfg = getSuiCctpV2Config(params.isMainnet);
  const tx = new Transaction();
  const messageBytes = hexToBytes(params.messageHex);
  const attestationBytes = hexToBytes(params.attestationHex);
  const usdcType = `${cfg.usdcPackageId}::usdc::USDC`;

  const [receipt] = tx.moveCall({
    target: `${cfg.mtV2PackageId}::receive_message::receive_message`,
    arguments: [
      tx.pure.vector("u8", messageBytes),
      tx.pure.vector("u8", attestationBytes),
      tx.object(cfg.mtV2StateId),
    ],
  });

  const [mintReceipt] = tx.moveCall({
    target: `${cfg.tmmV2PackageId}::handle_receive_message::prepare_mint`,
    arguments: [receipt, tx.object(cfg.tmmV2StateId), tx.object(SUI_CLOCK_ID)],
    typeArguments: [usdcType],
  });

  const [completeMintTicket] = tx.moveCall({
    target: `${cfg.handlerPackageId}::handler::mint`,
    arguments: [
      tx.object(cfg.handlerStateId),
      mintReceipt,
      tx.object(cfg.tmmV2StateId),
      tx.object(cfg.treasuryId),
      tx.object(SUI_DENY_LIST_ID),
    ],
  });

  tx.moveCall({
    target: `${cfg.tmmV2PackageId}::handle_receive_message::complete_mint`,
    arguments: [
      completeMintTicket,
      tx.object(cfg.tmmV2StateId),
      tx.object(cfg.mtV2StateId),
    ],
    typeArguments: [usdcType, `${cfg.handlerPackageId}::handler::Auth`],
  });

  return tx;
}

export async function executeSuiMintWithWallet(params: {
  isMainnet: boolean;
  messageHex: string;
  attestationHex: string;
}): Promise<{ digest: string; explorerUrl: string }> {
  if (typeof window === "undefined") {
    throw new Error("Sui wallet mint must run in the browser.");
  }

  const cfg = getSuiCctpV2Config(params.isMainnet);
  const walletsApi = getWallets();
  const suiWallets = walletsApi.get().filter((w) =>
    w.chains.some((c) => c.startsWith("sui:")) ||
    "sui:signAndExecuteTransaction" in w.features ||
    "sui:signAndExecuteTransactionBlock" in w.features,
  );

  if (suiWallets.length === 0) {
    throw new Error(
      "No Sui wallet detected. Install or unlock a Sui wallet (e.g., Slush / Sui Wallet / Suiet / Phantom) to mint native USDC on Sui, then click Recover.",
    );
  }

  const wallet = suiWallets[0];
  const connectFeat = wallet.features["standard:connect"] as
    | { connect: () => Promise<{ accounts: readonly WalletAccount[] }> }
    | undefined;
  let accounts = wallet.accounts;
  if ((!accounts || accounts.length === 0) && connectFeat) {
    const res = await connectFeat.connect();
    accounts = res.accounts;
  }
  const account = accounts?.[0];
  if (!account) {
    throw new Error("Connect an account in your Sui wallet to complete the Sui USDC mint.");
  }

  const tx = buildSuiReceiveV2Transaction({
    isMainnet: params.isMainnet,
    messageHex: params.messageHex,
    attestationHex: params.attestationHex,
  });

  const signV2 = wallet.features["sui:signAndExecuteTransaction"] as
    | {
        signAndExecuteTransaction: (input: {
          transaction: Transaction;
          account: typeof account;
          chain: string;
        }) => Promise<{ digest: string }>;
      }
    | undefined;

  if (signV2) {
    const res = await signV2.signAndExecuteTransaction({
      transaction: tx,
      account,
      chain: cfg.suiChain,
    });
    if (!res?.digest) throw new Error("Sui wallet did not return a transaction digest.");
    return {
      digest: res.digest,
      explorerUrl: `${cfg.explorerBaseUrl}/${res.digest}`,
    };
  }

  const signV1 = wallet.features["sui:signAndExecuteTransactionBlock"] as
    | {
        signAndExecuteTransactionBlock: (input: {
          transactionBlock: Transaction;
          account: typeof account;
          chain: string;
        }) => Promise<{ digest: string }>;
      }
    | undefined;

  if (signV1) {
    const res = await signV1.signAndExecuteTransactionBlock({
      transactionBlock: tx,
      account,
      chain: cfg.suiChain,
    });
    if (!res?.digest) throw new Error("Sui wallet did not return a transaction digest.");
    return {
      digest: res.digest,
      explorerUrl: `${cfg.explorerBaseUrl}/${res.digest}`,
    };
  }

  throw new Error("Connected Sui wallet does not support sui:signAndExecuteTransaction.");
}
