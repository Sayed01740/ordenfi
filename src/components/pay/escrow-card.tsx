"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { ExternalLink, Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { getArcNetworkMeta } from "@/lib/arc-chain";
import { getEscrowAddress } from "@/lib/dapp/tokens";
import {
  createEscrowTask,
  disputeEscrowTask,
  listUserEscrowTasks,
  refundExpiredEscrowTask,
  releaseEscrowPayment,
  submitEscrowProof,
  type OnChainEscrowTask,
} from "@/lib/dapp/escrow";
import { shortenAddress } from "@/lib/utils";
import { useWallet } from "@/providers/wallet-provider";
import { usePilotStore } from "@/store/pilot-store";
import type { EscrowDraft } from "@/lib/action-draft";

export function EscrowCard({ initialDraft }: { initialDraft?: EscrowDraft } = {}) {
  const walletAddress = usePilotStore((s) => s.walletAddress);
  const walletChainId = usePilotStore((s) => s.walletChainId);
  const networkMode = usePilotStore((s) => s.networkMode);
  const addTransaction = usePilotStore((s) => s.addTransaction);
  const setThinking = usePilotStore((s) => s.setThinking);
  const setActiveTx = usePilotStore((s) => s.setActiveTx);
  const refreshBalances = usePilotStore((s) => s.refreshBalances);
  const { openConnectModal, switchToArc } = useWallet();

  const meta = getArcNetworkMeta(walletChainId ?? (networkMode === "mainnet" ? 5042 : 5042002));
  const isMainnet = meta.isMainnet;
  const expectedChainId = isMainnet ? 5042 : 5042002;
  const networkReady = walletChainId === expectedChainId;
  const escrowAddress = getEscrowAddress(isMainnet);

  const [draftChain, setDraftChain] = useState(initialDraft?.chain);
  const [agent, setAgent] = useState(initialDraft?.agent ?? "");
  const [amount, setAmount] = useState(initialDraft?.amount ?? "");
  const [tokenSymbol, setTokenSymbol] = useState<"USDC" | "EURC">(initialDraft?.token ?? "USDC");
  const [durationHours, setDurationHours] = useState(String(initialDraft?.durationHours ?? 24));
  const [details, setDetails] = useState(initialDraft?.details ?? "");
  const [tasks, setTasks] = useState<OnChainEscrowTask[]>([]);
  const [loadingTasks, setLoadingTasks] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [proofDrafts, setProofDrafts] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fieldId = useId();

  const loadTasks = useCallback(async () => {
    if (!walletAddress) {
      setTasks([]);
      return;
    }
    setLoadingTasks(true);
    try {
      const items = await listUserEscrowTasks(walletAddress, isMainnet);
      setTasks(items);
    } catch {
      // Keep current list on transient RPC errors
    } finally {
      setLoadingTasks(false);
    }
  }, [walletAddress, isMainnet]);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!walletAddress) {
      openConnectModal();
      return;
    }
    setNotice(null);
    if (draftChain && draftChain !== (isMainnet ? "Arc_Mainnet" : "Arc_Testnet")) {
      setError(`This escrow was prepared for ${draftChain === "Arc_Mainnet" ? "Arc Mainnet" : "Arc Testnet"}. Switch to that network first.`);
      return;
    }
    setError(null);
    setBusyAction("create");
    setThinking(true, { title: "Escrow", amount, token: tokenSymbol });
    try {
      const tx = await createEscrowTask({
        agent,
        amount,
        tokenSymbol,
        durationHours: Number(durationHours) || 24,
        taskDetailsUri: details,
        isMainnet,
      });
      addTransaction(tx);
      setActiveTx(tx.id);
      refreshBalances();
      setAgent("");
      setAmount("");
      setDetails("");
      setDraftChain(undefined);
      setNotice(tx.message || "Escrow funded on-chain.");
      await loadTasks();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create escrow task.");
    } finally {
      setBusyAction(null);
      setThinking(false);
    }
  }

  async function handleTaskAction(
    key: string,
    fn: () => Promise<ReturnType<typeof addTransaction> extends void ? any : any>,
  ) {
    setError(null);
    setNotice(null);
    setBusyAction(key);
    setThinking(true, { title: "Escrow update" });
    try {
      const tx = await fn();
      addTransaction(tx);
      setActiveTx(tx.id);
      refreshBalances();
      setNotice(tx.message || "Escrow updated.");
      await loadTasks();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Escrow action failed.");
    } finally {
      setBusyAction(null);
      setThinking(false);
    }
  }

  const nowSec = Math.floor(Date.now() / 1000);

  return (
    <div className="money-tool-flow @container space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-inset px-3 py-2 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
          <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5 text-accent" />
          OrdenFiEscrow ({meta.name})
        </span>
        <a
          href={`${meta.explorer}/address/${escrowAddress}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 font-mono text-accent hover:underline"
        >
          {shortenAddress(escrowAddress, 4)}
          <ExternalLink aria-hidden="true" className="h-3 w-3" />
        </a>
      </div>

      {!networkReady && walletAddress && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
          <span>Switch your wallet to {meta.name} to fund or manage escrows.</span>
          <Button type="button" size="sm" variant="outline" onClick={() => void switchToArc()}>
            Switch Network
          </Button>
        </div>
      )}

      <form onSubmit={handleCreate} className="space-y-3">
        {draftChain && (
          <p className="money-tool-note">
            Assistant draft · {draftChain === "Arc_Mainnet" ? "Arc Mainnet" : "Arc Testnet"}. Nothing has been sent. Check the address, amount and deadline before you sign.
          </p>
        )}
        <div>
          <label htmlFor={`${fieldId}-agent`} className="money-tool-label">
            Agent / Recipient Address
          </label>
          <Input
            id={`${fieldId}-agent`}
            value={agent}
            onChange={(e) => setAgent(e.target.value)}
            placeholder="0x..."
            autoComplete="off"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 @sm:grid-cols-3">
          <div>
            <label htmlFor={`${fieldId}-amount`} className="money-tool-label">
              Amount
            </label>
            <Input
              id={`${fieldId}-amount`}
              type="number"
              min="0"
              step="any"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
            />
          </div>

          <div>
            <label htmlFor={`${fieldId}-token`} className="money-tool-label">
              Asset
            </label>
            <select
              id={`${fieldId}-token`}
              value={tokenSymbol}
              onChange={(e) => setTokenSymbol(e.target.value as "USDC" | "EURC")}
              className="flex h-10 w-full rounded-lg border border-input bg-transparent px-3 py-2 text-sm text-foreground"
            >
              <option value="USDC">USDC (1-sig native)</option>
              <option value="EURC">EURC (ERC-20)</option>
            </select>
          </div>

          <div>
            <label htmlFor={`${fieldId}-duration`} className="money-tool-label">
              Deadline (hours)
            </label>
            <Input
              id={`${fieldId}-duration`}
              type="number"
              min="1"
              step="1"
              data-keep-value
              value={durationHours}
              onChange={(e) => setDurationHours(e.target.value)}
            />
          </div>
        </div>

        <div>
          <label htmlFor={`${fieldId}-details`} className="money-tool-label">
            Task / Deliverable Note
          </label>
          <Input
            id={`${fieldId}-details`}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            placeholder="e.g. Smart contract audit or milestone deliverable"
          />
        </div>

        {error && (
          <p role="alert" className="text-xs text-red-400">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="text-xs text-emerald-400">
            {notice}
          </p>
        )}

        <Button
          type="submit"
          className="w-full"
          disabled={busyAction !== null}
        >
          {busyAction === "create" ? (
            <>
              <Loader2 aria-hidden="true" className="mr-2 h-4 w-4 animate-spin" />
              Confirming Escrow…
            </>
          ) : walletAddress ? (
            "Fund Escrow Task"
          ) : (
            "Connect Wallet"
          )}
        </Button>
      </form>

      <div className="space-y-2.5 border-t border-border pt-4">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-medium text-foreground">Your On-Chain Escrows</h4>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void loadTasks()}
            disabled={loadingTasks}
          >
            <RefreshCw aria-hidden="true" className={`mr-1.5 h-3.5 w-3.5 ${loadingTasks ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>

        {!walletAddress ? (
          <p className="text-xs text-muted-foreground">Connect your wallet to load your escrow tasks.</p>
        ) : tasks.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            {loadingTasks ? "Loading escrow tasks from Arc…" : "No escrow tasks found for this wallet yet."}
          </p>
        ) : (
          <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
            {tasks.map((task) => {
              const idStr = task.id.toString();
              const isClient = walletAddress.toLowerCase() === task.client.toLowerCase();
              const isAgent = walletAddress.toLowerCase() === task.agent.toLowerCase();
              const isExpired = nowSec > task.deadline;
              const canSubmit = isAgent && task.status === "Active";
              const canRelease = isClient && (task.status === "Active" || task.status === "Submitted");
              const canRefund = isClient && task.status === "Active" && isExpired;
              const canDispute = (isClient || isAgent) && (task.status === "Active" || task.status === "Submitted");

              return (
                <div key={idStr} className="rounded-xl border border-border bg-inset p-3 text-xs space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-foreground">
                      Task #{idStr} · {task.amountFormatted} {task.symbol}
                    </span>
                    <Badge variant={task.status === "Released" ? "success" : task.status === "Disputed" ? "danger" : "cyan"}>
                      {task.status}
                    </Badge>
                  </div>
                  <div className="text-muted-foreground space-y-0.5">
                    <p>
                      {isClient ? `Agent: ${shortenAddress(task.agent)}` : `Client: ${shortenAddress(task.client)}`} · Deadline:{" "}
                      {new Date(task.deadline * 1000).toLocaleString()}
                    </p>
                    {task.taskDetailsUri && <p className="truncate text-foreground/80">{task.taskDetailsUri}</p>}
                    {task.proofUri && <p className="truncate text-emerald-400">Proof: {task.proofUri}</p>}
                  </div>

                  {canSubmit && (
                    <div className="flex gap-2">
                      <Input
                        value={proofDrafts[idStr] || ""}
                        onChange={(e) => setProofDrafts((prev) => ({ ...prev, [idStr]: e.target.value }))}
                        placeholder="Proof URL or hash…"
                        className="h-8 text-xs"
                      />
                      <Button
                        type="button"
                        size="sm"
                        disabled={busyAction !== null}
                        onClick={() =>
                          void handleTaskAction(`proof-${idStr}`, () =>
                            submitEscrowProof(task, proofDrafts[idStr] || "", isMainnet),
                          )
                        }
                      >
                        Submit Proof
                      </Button>
                    </div>
                  )}

                  {(canRelease || canRefund || canDispute) && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {canRelease && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={busyAction !== null}
                          onClick={() =>
                            void handleTaskAction(`release-${idStr}`, () =>
                              releaseEscrowPayment(task, isMainnet),
                            )
                          }
                        >
                          Release Payment
                        </Button>
                      )}
                      {canRefund && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busyAction !== null}
                          onClick={() =>
                            void handleTaskAction(`refund-${idStr}`, () =>
                              refundExpiredEscrowTask(task, isMainnet),
                            )
                          }
                        >
                          Refund Expired
                        </Button>
                      )}
                      {canDispute && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busyAction !== null}
                          onClick={() =>
                            void handleTaskAction(`dispute-${idStr}`, () =>
                              disputeEscrowTask(task, "Disputed from OrdenFi", isMainnet),
                            )
                          }
                        >
                          Dispute
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
