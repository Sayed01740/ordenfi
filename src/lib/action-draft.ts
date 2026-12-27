import { isAddress } from "viem";
import { getAssistantPlan, type AssistantPlan } from "@/lib/assistant-plan";
import { BATCH_RECIPIENT_LIMIT, reviewBatchRows } from "@/lib/batch-import";
import { isPaymentAddress, validateUsdcAmount, type PaymentChain } from "@/lib/payment-tools";
import type { ActionPreview, PayrollRecipient } from "@/types";

export type BatchDraft = { type: "batch"; chain: PaymentChain; label: string; rows: PayrollRecipient[] };
export type EscrowDraft = {
  type: "escrow";
  chain: PaymentChain;
  agent: string;
  amount: string;
  token: "USDC" | "EURC";
  durationHours: number;
  details: string;
};
/** A form an outside assistant filled in. It never sends anything: the user reviews and signs. */
export type ActionDraft = AssistantPlan | BatchDraft | EscrowDraft;

const HASH_KEY = "#draft=";
/** Longer links get cut off by chat apps and wallets' in-app browsers. */
export const DRAFT_LINK_LIMIT = 8_000;
export const ESCROW_MAX_HOURS = 24 * 365;

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

function checkAddress(value: unknown, label: string): string {
  const address = text(value);
  // A mistyped or invented address usually fails its checksum, so do not skip it.
  const mixedCase = /[A-F]/.test(address.slice(2)) && /[a-f]/.test(address.slice(2));
  if (!isPaymentAddress(address) || (mixedCase && !isAddress(address))) {
    throw new Error(`${label} is not a valid wallet address: ${address || "(empty)"}`);
  }
  return address;
}

/** Validates untrusted input. Both the MCP server and the page opening a link go through this. */
export function checkActionDraft(input: unknown): ActionDraft {
  if (!input || typeof input !== "object") throw new Error("The draft is empty.");
  const raw = input as Record<string, unknown>;
  const chain = raw.chain;
  if (chain !== "Arc_Mainnet" && chain !== "Arc_Testnet") throw new Error("The draft has an unsupported network.");

  if (raw.type === "send" || raw.type === "swap") {
    const recipient = raw.type === "send" ? checkAddress(raw.recipient, "The recipient") : undefined;
    const plan = getAssistantPlan({
      type: raw.type,
      canExecute: true,
      toChain: chain,
      amount: text(raw.amount),
      token: raw.type === "send" ? "USDC" : text(raw.tokenIn),
      tokenOut: text(raw.tokenOut),
      recipient,
    } as ActionPreview);
    if (!plan) {
      throw new Error(
        raw.type === "send"
          ? "Enter a positive USDC amount with up to 6 decimals."
          : "Choose two different tokens from USDC, EURC and cirBTC, and a positive amount with no more decimals than the token has.",
      );
    }
    return plan;
  }

  if (raw.type === "batch") {
    if (!Array.isArray(raw.rows) || raw.rows.length === 0) throw new Error("Add at least one payment.");
    if (raw.rows.length > BATCH_RECIPIENT_LIMIT) throw new Error(`The limit is ${BATCH_RECIPIENT_LIMIT} recipients per batch.`);
    const review = reviewBatchRows(
      raw.rows.map((row: Record<string, unknown> | null) => ({
        address: text(row?.address),
        amountUsdc: text(row?.amountUsdc),
        label: text(row?.label),
      })),
    );
    if (review.issues.length > 0) {
      throw new Error(review.issues.slice(0, 5).map((issue) => `Payment ${issue.index + 1}: ${issue.message}`).join(" "));
    }
    if (review.rows.length === 0) throw new Error("Add at least one payment.");
    return { type: "batch", chain, label: text(raw.label).slice(0, 80), rows: review.rows };
  }

  if (raw.type === "escrow") {
    const amount = text(raw.amount);
    validateUsdcAmount(amount);
    if (raw.token !== "USDC" && raw.token !== "EURC") throw new Error("Escrow supports USDC and EURC.");
    const durationHours = Number(raw.durationHours);
    if (!Number.isInteger(durationHours) || durationHours < 1 || durationHours > ESCROW_MAX_HOURS) {
      throw new Error(`Set the deadline between 1 and ${ESCROW_MAX_HOURS} whole hours.`);
    }
    const details = text(raw.details);
    if (details.length > 500) throw new Error("Keep the task note under 500 characters.");
    return { type: "escrow", chain, agent: checkAddress(raw.agent, "The escrow recipient"), amount, token: raw.token, durationHours, details };
  }

  throw new Error("Unknown draft type.");
}

/** The draft sits after "#", which browsers do not send, so recipients stay out of server logs. */
export function createDraftLink(origin: string, input: ActionDraft): string {
  const bytes = new TextEncoder().encode(JSON.stringify(checkActionDraft(input)));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  const encoded = btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const link = `${new URL("/app", origin).toString()}${HASH_KEY}${encoded}`;
  if (link.length > DRAFT_LINK_LIMIT) {
    throw new Error("This list is too long for a link. Split it into batches of about 40 payments, or import a CSV file in the Batch Payments tab.");
  }
  return link;
}

/** Returns null when the hash is not a draft, and throws when a draft is damaged or invalid. */
export function parseDraftHash(hash: string): ActionDraft | null {
  if (!hash.startsWith(HASH_KEY)) return null;
  let value: unknown;
  try {
    if (hash.length > DRAFT_LINK_LIMIT) throw new Error("too long");
    const binary = atob(hash.slice(HASH_KEY.length).replace(/-/g, "+").replace(/_/g, "/"));
    value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(binary, (c) => c.charCodeAt(0))));
  } catch {
    throw new Error("This link is damaged or incomplete. Ask for a new one.");
  }
  return checkActionDraft(value);
}
