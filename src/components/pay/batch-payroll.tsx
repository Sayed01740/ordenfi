"use client";

import { reportError } from "@/lib/report-error";
import { UnconfirmedSubmissionError } from "@/lib/dapp/arc-confirmation";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowUpRight, Bookmark, Download, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FeeLineItems } from "@/components/ui/fee-line-items";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { BatchFileImport, downloadBatchCsv } from "@/components/pay/batch-file-import";
import { SavedPayrollLists, describeRun } from "@/components/pay/saved-payroll-lists";
import {
  changedContactAddress, deletePayrollList, findPayrollList, loadPayrollLists, payrollContacts, payrollRunStatus, savePayrollList, setPayrollListRun,
  type PayrollList, type PayrollRun,
} from "@/lib/payroll-lists";
import { BATCH_RECIPIENT_LIMIT, buildBatchReportCsv, buildUnsentCsv, isBlankBatchRow, reviewBatchRows, type BatchOutcome } from "@/lib/batch-import";
import { explorerTxUrl } from "@/lib/arc-chain";
import { quotePayrollBatchFee } from "@/lib/fees";
import { executeSend } from "@/lib/client-actions";
import { runBatchDisperse } from "@/lib/dapp/disperse";
import { getToken, isDisperseConfigured } from "@/lib/dapp/tokens";
import { paymentChain, runPaymentBatch, type PaymentChain } from "@/lib/payment-tools";
import { isValidTxHash } from "@/lib/tx-verify";
import { useWallet } from "@/providers/wallet-provider";
import { getChainId, getInjectedProvider } from "@/sdk/wallet-adapter";
import { usePilotStore } from "@/store/pilot-store";
import { formatErrorMessage } from "@/lib/format-error";
import { shortenAddress } from "@/lib/utils";
import type { PayrollRecipient } from "@/types";
import type { BatchDraft, PayrollListDraft } from "@/lib/action-draft";

const EMPTY_ROW: PayrollRecipient = { label: "", address: "", amountUsdc: "" };
const NETWORK_NAME = { Arc_Mainnet: "Arc Mainnet", Arc_Testnet: "Arc Testnet" };
const CHAIN_ID = { Arc_Mainnet: 5042, Arc_Testnet: 5042002 } as const;
const STATUS_LABEL = {
  queued: "Unsent",
  awaiting_wallet: "Awaiting confirmation",
  confirmed: "Confirmed",
  failed: "Failed",
  needs_review: "Needs review",
} satisfies Record<BatchOutcome["status"], string>;

type BatchPlan = {
  rows: PayrollRecipient[];
  wallet: string;
  chain: PaymentChain;
  total: string;
  label: string;
};

function samePayments(a: PayrollRecipient[], b: PayrollRecipient[]) {
  return a.length === b.length && a.every((row, i) => row.address === b[i].address && row.amountUsdc === b[i].amountUsdc && row.label === b[i].label);
}

function walletMatches(plan: BatchPlan) {
  const { walletAddress, walletChainId } = usePilotStore.getState();
  return walletAddress?.toLowerCase() === plan.wallet.toLowerCase() && walletChainId === CHAIN_ID[plan.chain];
}

export function BatchPayrollCard({ initialDraft }: { initialDraft?: BatchDraft | PayrollListDraft } = {}) {
  const batchDraft = initialDraft?.type === "batch" ? initialDraft : undefined;
  const walletAddress = usePilotStore(state => state.walletAddress);
  const walletChainId = usePilotStore(state => state.walletChainId);
  const networkMode = usePilotStore(state => state.networkMode);
  const isThinking = usePilotStore(state => state.isThinking);
  const { openConnectModal, switchToArc } = useWallet();
  const [rows, setRows] = useState<PayrollRecipient[]>(batchDraft?.rows ?? [EMPTY_ROW]);
  const [label, setLabel] = useState(batchDraft?.label ?? "");
  // Cleared once this batch is done; until then the payments belong to the network they were prepared for.
  const [draftChain, setDraftChain] = useState(initialDraft?.chain);
  const [plan, setPlan] = useState<BatchPlan | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [outcomes, setOutcomes] = useState<BatchOutcome[]>([]);
  const [busy, setBusy] = useState(false);
  const [busySwitching, setBusySwitching] = useState(false);
  const [stopPending, setStopPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [lists, setLists] = useState<PayrollList[]>([]);
  const [activeListId, setActiveListId] = useState<string | null>(null);
  const [listNotice, setListNotice] = useState("");
  const [listError, setListError] = useState("");
  /** A saved list a link asked for. It can only be found once its wallet is connected. */
  const [requestedList, setRequestedList] = useState(initialDraft?.type === "payroll_list" ? initialDraft : null);
  /** What the active list said before this batch started, so an unsent batch can put it back. */
  const listRun = useRef<{ before: PayrollRun | undefined; at: string } | null>(null);
  const started = useRef(false);
  const stopRequested = useRef(false);
  const reportHeading = useRef<HTMLHeadingElement>(null);
  const labelInput = useRef<HTMLInputElement>(null);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const reviewId = useId();
  const fieldId = useId();
  const chain = paymentChain(walletChainId, networkMode);
  const networkReady = walletChainId === CHAIN_ID[chain];
  const wrongNetwork = draftChain !== undefined && draftChain !== chain;
  const draft = useMemo(() => reviewBatchRows(rows), [rows]);
  const issuesByRow = useMemo(() => {
    const issues = new Map<number, Partial<Record<keyof PayrollRecipient, string>>>();
    for (const { index, field, message } of draft.issues) {
      issues.set(index, { ...issues.get(index), [field]: message });
    }
    return issues;
  }, [draft.issues]);
  const confirmed = outcomes.filter(result => result.status === "confirmed").length;
  const unsent = outcomes.filter(result => result.status === "queued").length;
  const contacts = useMemo(() => payrollContacts(lists), [lists]);
  const activeList = lists.find(list => list.id === activeListId);
  const matchesActiveList = Boolean(activeList) && samePayments(activeList?.rows ?? [], draft.rows);
  const hasUnresolved = outcomes.some(result => result.status === "needs_review");

  const refreshLists = useCallback(() => {
    setLists(walletAddress ? loadPayrollLists(walletAddress) : []);
  }, [walletAddress]);
  useEffect(() => {
    refreshLists();
    // Another tab may save or delete a list.
    window.addEventListener("storage", refreshLists);
    return () => window.removeEventListener("storage", refreshLists);
  }, [refreshLists]);

  // Note on the list as soon as a payment may be out, so closing the tab cannot hide it.
  useEffect(() => {
    if (!plan || !outcomes.length || !activeListId) return;
    listRun.current ??= { before: loadPayrollLists(plan.wallet).find(list => list.id === activeListId)?.lastRun, at: new Date().toISOString() };
    const { before, at } = listRun.current;
    const status = payrollRunStatus(outcomes);
    try {
      setPayrollListRun(plan.wallet, activeListId, status ? { at, total: plan.total, chain: plan.chain, status } : before);
    } catch {
      // The payment result on screen and the Activity timeline still show it.
    }
    refreshLists();
  }, [plan, outcomes, activeListId, refreshLists]);

  const loadList = useCallback((list: PayrollList, onlyOn?: PaymentChain) => {
    setRequestedList(null);
    setRows(list.rows);
    setLabel(list.name);
    setDraftChain(onlyOn);
    setActiveListId(list.id);
    setNotice("");
    setListError("");
    setListNotice(`Loaded ${list.name}.${list.lastRun ? ` ${describeRun(list.lastRun)}.` : ""} Check the amounts before you pay.`);
  }, []);

  useEffect(() => {
    if (!requestedList || !walletAddress) return;
    const list = findPayrollList(loadPayrollLists(walletAddress), requestedList.name);
    if (list) {
      loadList(list, requestedList.chain);
      return;
    }
    setRequestedList(null);
    setDraftChain(undefined);
    setListError(`No list named "${requestedList.name}" is saved for this wallet in this browser. Lists stay in the browser and wallet that saved them.`);
  }, [requestedList, walletAddress, loadList]);

  function removeList(list: PayrollList) {
    if (!walletAddress) return;
    try {
      deletePayrollList(walletAddress, list.id);
      if (list.id === activeListId) setActiveListId(null);
      setListError("");
      setListNotice(`Deleted ${list.name}.`);
    } catch (error) {
      setListError(formatErrorMessage(error, "Could not delete the list."));
    }
    refreshLists();
  }

  function saveList(wallet: string, name: string, payments: PayrollRecipient[]) {
    setListNotice("");
    setListError("");
    if (!name.trim()) {
      setListError("Add a batch label first. It becomes the list name.");
      labelInput.current?.focus();
      return;
    }
    try {
      const saved = savePayrollList(wallet, name, payments);
      setActiveListId(saved.id);
      setListNotice(`Saved ${saved.name}.`);
    } catch (error) {
      setListError(formatErrorMessage(error, "Could not save the list."));
    }
    refreshLists();
  }

  function updateRow(index: number, field: keyof PayrollRecipient, value: string) {
    setRequestedList(null);
    setRows(current => current.map((row, i) => {
      if (i !== index) return row;
      const next = { ...row, [field]: value };
      const contact = field === "address" && !row.label.trim() && contacts.find(({ address }) => address.toLowerCase() === value.trim().toLowerCase());
      return contact ? { ...next, label: contact.name } : next;
    }));
    setNotice("");
    setListNotice("");
  }

  function reviewBatch() {
    if (!walletAddress) {
      openConnectModal();
      return;
    }
    if (!draft.rows.length || draft.issues.length || !networkReady || wrongNetwork || isThinking) return;
    setNotice("");
    setListNotice("");
    setListError("");
    setPlan({ rows: draft.rows, wallet: walletAddress, chain, total: draft.total, label: label.trim() || "Batch payment" });
    setReviewOpen(true);
  }

  function setOutcome(index: number, outcome: BatchOutcome) {
    setOutcomes(current => current.map((result, i) => i === index ? outcome : result));
  }

  async function runBatch() {
    if (!plan || !reviewOpen || started.current) return;
    const reviewed = plan;
    const store = usePilotStore.getState();
    if (store.isThinking || !walletMatches(plan)) {
      setReviewOpen(false);
      setPlan(null);
      setNotice(store.isThinking ? "Wait for the current action to finish, then review the batch again." : "Your wallet or network changed. Review the batch again.");
      return;
    }

    started.current = true;
    stopRequested.current = false;
    setStopPending(false);
    setBusy(true);
    setReviewOpen(false);
    setOutcomes(plan.rows.map(() => ({ status: "queued" })));
    store.setThinking(true, { title: "Batch payment", amount: plan.total, token: "USDC" });
    requestAnimationFrame(() => reportHeading.current?.focus());

    const checkBeforePayment = () => {
      if (stopRequested.current) throw new Error("Batch stopped. The remaining payments are unsent.");
      if (!walletMatches(reviewed)) throw new Error("Your wallet or network changed. The remaining payments are unsent.");
    };

    try {
      const isMainnet = plan.chain === "Arc_Mainnet";
      let usedSingleSig = false;

      if (plan.rows.length > 1 && isDisperseConfigured(isMainnet)) {
        try {
          checkBeforePayment();
          const provider = await getInjectedProvider();
          const [accounts, activeChain] = await Promise.all([
            provider.request({ method: "eth_accounts" }) as Promise<string[]>,
            getChainId(provider),
          ]);
          checkBeforePayment();
          if (accounts?.[0]?.toLowerCase() !== plan.wallet.toLowerCase() || activeChain !== CHAIN_ID[plan.chain]) {
            throw new Error("The active wallet account or network changed. The remaining payments are unsent.");
          }
          setOutcomes(plan.rows.map(() => ({ status: "awaiting_wallet" })));
          const tx = await runBatchDisperse({
            token: getToken("USDC", isMainnet),
            rows: plan.rows.map((row) => ({
              label: row.label,
              address: row.address,
              amount: row.amountUsdc,
            })),
            provider,
            expectedChainId: CHAIN_ID[plan.chain],
          });
          usedSingleSig = true;
          const mappedStatus: BatchOutcome["status"] =
            tx.status === "success" ? "confirmed" : tx.status === "error" ? "failed" : "needs_review";
          setOutcomes(
            plan.rows.map(() => ({
              status: mappedStatus,
              hash: tx.txHash,
              detail: tx.message,
            })),
          );
          store.addTransaction(tx);
          store.setActiveTx(tx.id);
          store.refreshBalances();
          setNotice(
            tx.status === "success"
              ? `All ${plan.rows.length} payments confirmed in 1 signature.`
              : tx.message || "Batch transaction did not confirm.",
          );
        } catch (disperseErr) {
          reportError("batch", disperseErr);
          const msg = formatErrorMessage(disperseErr, "Batch transaction failed.");
          // Fall back to sequential sends only if Disperse isn't deployed/configured on this chain yet.
          if (!/not deployed on|not configured/i.test(msg)) {
            usedSingleSig = true;
            const maybeSent = disperseErr instanceof UnconfirmedSubmissionError;
            setOutcomes(plan.rows.map(() => ({ status: maybeSent ? "needs_review" : "queued", detail: msg })));
            setNotice(msg);
          }
        }
      }

      if (!usedSingleSig) {
        const result = await runPaymentBatch(plan.rows, async (row, index) => {
          checkBeforePayment();
          const provider = await getInjectedProvider();
          const [accounts, activeChain] = await Promise.all([
            provider.request({ method: "eth_accounts" }) as Promise<string[]>,
            getChainId(provider),
          ]);
          checkBeforePayment();
          if (accounts?.[0]?.toLowerCase() !== plan.wallet.toLowerCase() || activeChain !== CHAIN_ID[plan.chain]) {
            throw new Error("The active wallet account or network changed. The remaining payments are unsent.");
          }
          setOutcome(index, { status: "awaiting_wallet" });
          store.updateLiveOperation(`Payment ${index + 1} of ${plan.rows.length}: ${row.amountUsdc} USDC`);
          try {
            const tx = await executeSend({
              amount: row.amountUsdc,
              token: "USDC",
              chain: plan.chain,
              recipient: row.address,
              recipientLabel: `${plan.label} · ${row.label || `Recipient ${index + 1}`}`,
              preferLive: true,
              fromAddress: plan.wallet,
            });
            setOutcome(index, {
              status: tx.status === "success" ? "confirmed" : tx.status === "error" ? "failed" : "needs_review",
              hash: tx.txHash,
              detail: tx.message,
            });
            store.addTransaction(tx);
            store.setActiveTx(tx.id);
            return tx;
          } catch (error) {
            setOutcome(index, { status: "needs_review", detail: error instanceof Error ? error.message : "Check your wallet activity." });
            throw error;
          }
        });
        store.refreshBalances();
        setNotice(result.complete ? "All payments confirmed." : result.error ?? "Batch stopped.");
      }
    } finally {
      setBusy(false);
      store.setThinking(false);
    }
  }

  function newBatch() {
    started.current = false;
    listRun.current = null;
    setActiveListId(null);
    setListNotice("");
    setListError("");
    setPlan(null);
    setOutcomes([]);
    setRows([EMPTY_ROW]);
    setLabel("");
    setDraftChain(undefined);
    setNotice("");
    requestAnimationFrame(() => labelInput.current?.focus());
  }

  function closeReview() {
    setReviewOpen(false);
    setPlan(null);
  }

  const listMessages = (
    <>
      {listNotice && <p role="status" className="money-tool-note">{listNotice}</p>}
      {listError && <p role="alert" className="break-words text-sm text-warning">{listError}</p>}
    </>
  );

  if (plan && outcomes.length > 0) {
    const savedList = findPayrollList(lists, plan.label);
    return (
      <section aria-label="Batch results" className="money-tool-flow @container">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div className="min-w-0">
            <h4 ref={reportHeading} tabIndex={-1} className="break-words text-lg font-medium">{plan.label}</h4>
            <p className="money-tool-note mt-1">{NETWORK_NAME[plan.chain]}</p>
          </div>
          <span className="text-sm font-medium tabular-nums text-success" role="status">{confirmed} of {plan.rows.length} confirmed</span>
        </div>
        <progress className="block h-2 w-full accent-success" aria-label="Confirmed payments" value={confirmed} max={plan.rows.length} />
        {notice && <p role="status" className="money-tool-note">{notice}</p>}
        {hasUnresolved && <p className="text-sm text-warning">Check your wallet and Activity timeline before repeating a payment marked Needs review.</p>}
        <ol className="max-h-80 divide-y divide-border overflow-y-auto rounded-xl border border-border bg-inset">
          {plan.rows.map((row, index) => {
            const outcome = outcomes[index];
            return (
              <li key={row.address} className="min-w-0 space-y-1.5 px-3 py-2.5 text-sm">
                <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
                  <span className="min-w-0 break-words font-medium">{row.label || `Recipient ${index + 1}`}</span>
                  <span className="break-all tabular-nums">{row.amountUsdc} USDC</span>
                </div>
                <p className="break-all font-mono text-xs text-muted-foreground">{row.address}</p>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className={outcome.status === "confirmed" ? "text-success" : "text-muted-foreground"}>{STATUS_LABEL[outcome.status]}</span>
                  {outcome.hash && isValidTxHash(outcome.hash) && (
                    <a className="inline-flex items-center gap-1 rounded text-accent underline-offset-2 hover:underline" href={explorerTxUrl(outcome.hash, plan.chain)} target="_blank" rel="noreferrer">
                      View transaction <ArrowUpRight aria-hidden="true" className="size-3" />
                    </a>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
        {listMessages}
        <div className="money-tool-section grid gap-2 @min-[26rem]:flex @min-[26rem]:flex-wrap">
          {busy ? (
            <Button type="button" size="sm" variant="outline" className="whitespace-normal" disabled={stopPending} onClick={() => { stopRequested.current = true; setStopPending(true); }}>
              {stopPending ? "Stopping after current payment…" : "Stop after current payment"}
            </Button>
          ) : (
            <>
              <Button type="button" size="sm" variant="secondary" onClick={() => downloadBatchCsv("ordenfi-batch-report.csv", buildBatchReportCsv(plan.label, plan.chain, plan.rows, outcomes))}>
                <Download aria-hidden="true" className="size-3.5" /> Download report
              </Button>
              {unsent > 0 && <Button type="button" size="sm" variant="outline" onClick={() => downloadBatchCsv("ordenfi-unsent-payments.csv", buildUnsentCsv(plan.rows, outcomes))}>Download {unsent} unsent</Button>}
              {!savedList && (
                <Button type="button" size="sm" variant="outline" onClick={() => saveList(plan.wallet, plan.label, plan.rows)}>
                  <Bookmark aria-hidden="true" className="size-3.5" /> Save list for next time
                </Button>
              )}
              <Button type="button" size="sm" variant="ghost" onClick={newBatch}>New batch</Button>
            </>
          )}
        </div>
      </section>
    );
  }

  const planSingleSig = plan !== null && plan.rows.length > 1 && isDisperseConfigured(plan.chain === "Arc_Mainnet");

  return (
    <div className="money-tool-flow @container">
      {requestedList ? (
        <p className="money-tool-note">Connect your wallet to open the saved list “{requestedList.name}”. Nothing has been sent.</p>
      ) : draftChain && (
        <p className="money-tool-note">
          Assistant draft · {NETWORK_NAME[draftChain]}. Nothing has been sent. Check every address and amount before you sign.
        </p>
      )}
      {walletAddress && lists.length > 0 && (
        <SavedPayrollLists lists={lists} activeId={activeListId} hasDraft={draft.rows.length > 0 && !matchesActiveList} onUse={(list) => loadList(list)} onDelete={removeList} />
      )}
      <BatchFileImport draftCount={draft.rows.length} onImport={(imported, append) => {
        setRequestedList(null);
        setRows(current => append ? [...current.filter(row => !isBlankBatchRow(row)), ...imported] : imported);
        if (!append) setActiveListId(null);
        setListNotice("");
        setNotice("");
      }} />
      <section className="money-tool-section grid min-w-0 gap-3" aria-labelledby={`${fieldId}-payment-list`}>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <h4 id={`${fieldId}-payment-list`} className="text-sm font-medium">Payment list</h4>
          <Button type="button" size="sm" variant="outline" disabled={rows.length >= BATCH_RECIPIENT_LIMIT}
            onClick={() => setRows(current => [...current, EMPTY_ROW])}>
            <Plus aria-hidden="true" className="size-3.5" /> Add recipient
          </Button>
        </div>
        <div className="grid gap-1.5">
          <label htmlFor={`${fieldId}-label`} className="money-tool-label">Batch label (optional)</label>
          <Input id={`${fieldId}-label`} ref={labelInput} aria-label="Batch label" value={label}
            maxLength={80} onChange={event => setLabel(event.target.value)} />
        </div>
        {contacts.length > 0 && (
          <datalist id={`${fieldId}-contacts`}>
            {contacts.map(contact => <option key={contact.address} value={contact.address}>{contact.name}</option>)}
          </datalist>
        )}
        <div className="max-h-[28rem] min-w-0 space-y-2 overflow-y-auto rounded-xl border border-border bg-inset p-2">
          {rows.map((row, index) => {
            const issues = issuesByRow.get(index);
            const rowId = `${fieldId}-${index}`;
            const savedAddress = issues?.address ? null : changedContactAddress(contacts, row);
            return (
              <fieldset key={index} className="min-w-0 p-2 first:pt-0 not-first:border-t not-first:border-[var(--rule-soft)]">
                <legend className="sr-only">Recipient {index + 1}</legend>
                <div className="flex items-center justify-between gap-2">
                  <span aria-hidden="true" className="money-tool-label">Recipient {index + 1}</span>
                  <Button type="button" variant="ghost" size="icon" aria-label={`Remove recipient ${index + 1}`}
                    disabled={rows.length <= 1} onClick={() => { setRows(current => current.filter((_, i) => i !== index)); setNotice(""); }}>
                    <Trash2 aria-hidden="true" className="size-3.5" />
                  </Button>
                </div>
                <div className="grid min-w-0 gap-3 @min-[30rem]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.25fr)]">
                  <div className="grid min-w-0 content-start gap-1">
                    <label htmlFor={`${rowId}-address-input`} className="money-tool-label">Wallet address</label>
                    <Input id={`${rowId}-address-input`} aria-label={`Recipient ${index + 1} address`} value={row.address} placeholder="0x…" list={contacts.length > 0 ? `${fieldId}-contacts` : undefined}
                      className="font-mono" spellCheck={false} autoComplete="off" autoCapitalize="none"
                      aria-invalid={Boolean(issues?.address)} aria-describedby={issues?.address ? `${rowId}-address` : undefined}
                      onChange={event => updateRow(index, "address", event.target.value)} />
                    {issues?.address && <p id={`${rowId}-address`} className="text-xs text-danger">{issues.address}</p>}
                    {savedAddress && <p role="status" className="text-xs text-warning">{row.label.trim()} is saved with {shortenAddress(savedAddress, 4)}. Confirm this new address with them before paying.</p>}
                  </div>
                  <div className="grid min-w-0 content-start gap-1">
                    <label htmlFor={`${rowId}-amount-input`} className="money-tool-label">Amount (USDC)</label>
                    <Input id={`${rowId}-amount-input`} aria-label={`Recipient ${index + 1} amount`} value={row.amountUsdc} placeholder="0.00"
                      inputMode="decimal" className="tabular-nums" aria-invalid={Boolean(issues?.amountUsdc)} aria-describedby={issues?.amountUsdc ? `${rowId}-amount` : undefined}
                      onChange={event => updateRow(index, "amountUsdc", event.target.value)} />
                    {issues?.amountUsdc && <p id={`${rowId}-amount`} className="text-xs text-danger">{issues.amountUsdc}</p>}
                  </div>
                  <div className="grid min-w-0 content-start gap-1">
                    <label htmlFor={`${rowId}-label-input`} className="money-tool-label">Label (optional)</label>
                    <Input id={`${rowId}-label-input`} aria-label={`Recipient ${index + 1} label`} value={row.label}
                      aria-invalid={Boolean(issues?.label)} aria-describedby={issues?.label ? `${rowId}-label` : undefined}
                      onChange={event => updateRow(index, "label", event.target.value)} />
                    {issues?.label && <p id={`${rowId}-label`} className="text-xs text-danger">{issues.label}</p>}
                  </div>
                </div>
              </fieldset>
            );
          })}
        </div>
        <div className="grid min-w-0 gap-3">
          <dl className="money-tool-inset grid gap-2">
            <div className="grid min-w-0 gap-1">
              <dt className="money-tool-label">Payment total</dt>
              <dd className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                {draft.rows.length > 0 && issuesByRow.size === 0 ? (
                  <>
                    <span className="money-tool-amount break-all">{draft.total}</span>
                    <span className="text-sm font-medium">USDC</span>
                  </>
                ) : <span className="text-lg text-muted-foreground">—</span>}
              </dd>
            </div>
            <div className="money-tool-meta border-t border-[var(--rule-soft)] pt-2">
              <dt className="text-muted-foreground">Network</dt>
              <dd>{NETWORK_NAME[chain]}</dd>
            </div>
            <div className="money-tool-meta">
              <dt className="text-muted-foreground">Recipients</dt>
              <dd>{draft.rows.length}</dd>
            </div>
          </dl>
          {issuesByRow.size > 0 && <p className="text-xs text-danger">Correct {issuesByRow.size} {issuesByRow.size === 1 ? "row" : "rows"} before reviewing.</p>}
          {notice && <p role="alert" className="break-words text-sm text-warning">{notice}</p>}
          {listMessages}
          {walletAddress && draft.rows.length > 0 && !draft.issues.length && !(matchesActiveList && activeList?.name === label.trim()) && (
            <Button type="button" size="sm" variant="outline" className="justify-self-start" onClick={() => saveList(walletAddress, label, draft.rows)}>
              <Bookmark aria-hidden="true" className="size-3.5" /> {label.trim() && findPayrollList(lists, label) ? "Update saved list" : "Save list"}
            </Button>
          )}
          {wrongNetwork && <p role="status" className="text-sm text-warning">These payments were prepared for {NETWORK_NAME[draftChain]}. Switch to that network to review them.</p>}
          {walletAddress && !networkReady ? (
            <Button type="button" className="money-tool-primary" disabled={busySwitching || isThinking} onClick={async () => {
              setBusySwitching(true);
              setNotice("");
              try {
                await switchToArc(CHAIN_ID[chain]);
              } catch (error) {
                setNotice(error instanceof Error ? error.message : "Switch to Arc in your wallet.");
              } finally {
                setBusySwitching(false);
              }
            }}>Switch to {NETWORK_NAME[chain]}</Button>
          ) : (
            <Button type="button" className="money-tool-primary" disabled={Boolean(walletAddress) && (!draft.rows.length || issuesByRow.size > 0 || wrongNetwork || isThinking)}
              onClick={reviewBatch}>{walletAddress ? "Review batch" : "Connect wallet to review"}</Button>
          )}
        </div>
      </section>
      <ModalDialog open={reviewOpen} onDismiss={closeReview} labelledBy={reviewId} initialFocusRef={reviewHeading}>
        {plan && (
          <div className="money-tool-flow @container max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-card p-4 sm:p-5">
            <div>
              <h2 id={reviewId} ref={reviewHeading} tabIndex={-1} className="text-lg font-semibold">Review batch payments</h2>
              <p className="money-tool-note mt-1">
                {planSingleSig
                  ? "Confirm once in your wallet to pay all recipients in a single transaction (plus a one-time USDC approval if needed)."
                  : "Confirm each transfer in your wallet. The batch stops if a transfer fails or remains unconfirmed."}
              </p>
            </div>
            <dl className="money-tool-inset space-y-2">
              <div className="money-tool-meta">
                <dt className="text-muted-foreground">Network</dt><dd>{NETWORK_NAME[plan.chain]}</dd>
              </div>
              <div className="money-tool-meta">
                <dt className="text-muted-foreground">From</dt><dd className="break-all font-mono text-xs">{plan.wallet}</dd>
              </div>
            </dl>
            <ol aria-label="Payments to review" tabIndex={0} className="max-h-48 divide-y divide-border overflow-y-auto rounded-xl border border-border bg-inset">
              {plan.rows.map((row, index) => (
                <li key={row.address} className="space-y-1 px-3 py-2 text-sm">
                  <div className="flex flex-wrap justify-between gap-x-3">
                    <span className="min-w-0 break-words">{row.label || `Recipient ${index + 1}`}</span>
                    <span className="break-all tabular-nums">{row.amountUsdc} USDC</span>
                  </div>
                  <p className="break-all font-mono text-xs text-muted-foreground">{row.address}</p>
                </li>
              ))}
            </ol>
            <FeeLineItems quote={quotePayrollBatchFee(plan.rows.length)} compact className="rounded-none border-0 bg-transparent p-0 [&_span:first-child]:text-muted-foreground" />
            <dl className="money-tool-section money-tool-meta">
              <dt className="money-tool-label">Payment total</dt>
              <dd className="break-all text-base font-semibold tabular-nums">{plan.total} USDC</dd>
            </dl>
            <div className="grid gap-2 @min-[27rem]:grid-cols-[auto_minmax(0,1fr)]">
              <Button type="button" variant="outline" onClick={closeReview}>Edit payments</Button>
              <Button type="button" className="money-tool-primary whitespace-normal" onClick={() => void runBatch()}>
                {planSingleSig
                  ? `Send ${plan.rows.length} payments (1 signature)`
                  : `Start ${plan.rows.length} ${plan.rows.length === 1 ? "payment" : "payments"}`}
              </Button>
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
