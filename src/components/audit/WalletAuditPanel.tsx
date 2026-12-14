"use client";

import { useSignedInWallet } from "@/components/providers/WalletContextProvider";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Warning } from "@/components/ui/Icon";
import { ScrollRise } from "@/components/ui/ScrollRise";
import { WalletButton } from "@/components/wallet/WalletButton";
import { callApi } from "@/lib/api/client";
import { isValidSolanaAddress, shortenAddress } from "@/lib/solana/address";
import { ReportShare } from "@/components/report/ReportShare";
import type { WalletAuditResponse } from "@/types/report";
import { ReportDetail, ReportSummary } from "./AuditReportView";
import { ChannelLanes } from "./ChannelLanes";
import { WalletOverview } from "./WalletOverview";

/**
 * A public wallet anyone can audit without connecting one (also in the README). It holds
 * tokenized stocks and a mix of safe and risky tokens, so the audit shows every state.
 */
const SAMPLE_WALLET = "5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoFbhUvuAi9";

/** The page measure. */
const WRAP = "mx-auto w-full max-w-[1312px] px-5 sm:px-10";

type AuditState =
  | { phase: "idle" }
  | { phase: "loading"; address: string }
  | { phase: "error"; message: string }
  | { phase: "done"; report: WalletAuditResponse };

/**
 * The audit surface: heading and address field in one compact row, then the report's
 * summary, the three channel lanes (which double as the spendability key before an audit),
 * and the diagnosis, losses and full holdings table.
 */
export function WalletAuditPanel({ intro }: { intro: ReactNode }) {
  const { address: connected, waiting: signingIn } = useSignedInWallet();

  const [address, setAddress] = useState("");
  const [state, setState] = useState<AuditState>({ phase: "idle" });
  const inFlight = useRef<AbortController | null>(null);

  useEffect(() => () => inFlight.current?.abort(), []);

  const runAudit = useCallback(async (target: string) => {
    const wallet = target.trim();
    if (!isValidSolanaAddress(wallet)) {
      setState({ phase: "error", message: "That doesn't look like a Solana wallet address." });
      return;
    }

    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    setState({ phase: "loading", address: wallet });

    try {
      // callApi turns network failures and non-JSON replies (e.g. a platform timeout page)
      // into an error envelope, so the message shown is always a real one.
      const body = await callApi<WalletAuditResponse>(`/api/wallet/audit?address=${encodeURIComponent(wallet)}`, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setState(body.ok ? { phase: "done", report: body.data } : { phase: "error", message: body.error.message });
    } catch {
      // Only an abort reaches here: a newer audit replaced this one.
    }
  }, []);

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void runAudit(address);
  };

  const auditConnected = () => {
    if (connected) void runAudit(connected);
  };

  const auditSample = () => {
    setAddress(SAMPLE_WALLET);
    void runAudit(SAMPLE_WALLET);
  };

  const loading = state.phase === "loading";
  const sampleCurrent = address.trim() === SAMPLE_WALLET;

  return (
    <div className={`${WRAP} pb-16 md:pb-20`}>
      <section className="grid gap-y-8 pt-10 pb-10 md:grid-cols-12 md:items-start md:gap-x-10 md:pt-14 md:pb-12">
        <div className="md:col-span-6 md:pt-6">{intro}</div>

        <div className="space-y-6 md:col-span-6">
          {connected ? (
            <WalletOverview
              wallet={connected}
              onAudit={auditConnected}
              auditing={state.phase === "loading" && state.address === connected}
            />
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-rule p-5 md:p-6">
              {signingIn ? (
                <p className="max-w-[34ch] text-ui leading-relaxed text-ink-2">
                  <span className="font-semibold text-ink">Approve the sign-in in your wallet</span> to see what it holds.
                  Signing is free and sends no transaction.
                </p>
              ) : (
                <p className="max-w-[34ch] text-ui leading-relaxed text-ink-2">
                  <span className="font-semibold text-ink">Connect your wallet</span> to see what it holds, then audit it
                  in one click.
                </p>
              )}
              <WalletButton />
            </div>
          )}

          <div>
            <form onSubmit={onSubmit}>
              <label htmlFor="wallet-address" className="block text-label font-semibold text-ink-2">
                {connected ? "Or audit any other Solana address" : "Or paste any Solana wallet address"}
              </label>
              <div className="mt-2 flex flex-col gap-3 sm:flex-row">
                <input
                  id="wallet-address"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Paste any Solana wallet address"
                  autoComplete="off"
                  spellCheck={false}
                  className="field min-h-12 font-mono text-ui placeholder:font-sans sm:flex-1"
                />
                <Button
                  type="submit"
                  kind={connected ? "quiet" : "primary"}
                  disabled={loading || address.trim().length === 0}
                  arrow={!loading}
                >
                  {loading && state.address !== connected ? "Auditing…" : "Audit wallet"}
                </Button>
              </div>
            </form>

            <p className="mt-3 flex flex-wrap items-center gap-2 text-label text-ink-3">
              No wallet handy?
              <button
                type="button"
                onClick={auditSample}
                disabled={loading}
                aria-pressed={sampleCurrent}
                title={SAMPLE_WALLET}
                className={`h-8 cursor-pointer rounded-full border px-3 font-mono text-label transition-colors duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-60 ${
                  sampleCurrent
                    ? "border-ink bg-ink text-paper"
                    : "border-rule-strong bg-paper text-ink-2 hover:border-ink hover:text-ink"
                }`}
              >
                Try a sample wallet ({shortenAddress(SAMPLE_WALLET, 4)})
              </button>
            </p>
          </div>
        </div>
      </section>

      <div aria-live="polite">
        {state.phase === "loading" ? (
          <div className="mb-8 rounded-lg border border-rule bg-paper-deep px-5 py-4">
            <div className="relative h-[3px] w-full overflow-hidden rounded-full bg-paper-sunk">
              <div className="lane-run absolute inset-y-0 left-0 w-1/3 rounded-full bg-brand" />
            </div>
            <p className="mt-3 max-w-[72ch] text-small leading-relaxed text-ink-2">
              Reading balances, liquidity, holder concentration and trade history, then writing the diagnosis. This
              usually takes 5 to 20 seconds.
            </p>
          </div>
        ) : null}

        {state.phase === "error" ? (
          <p
            role="alert"
            className="mb-8 flex items-start gap-3 rounded-lg border border-risk/35 bg-plate-risk/5 px-5 py-4 text-ui text-risk"
          >
            <Warning size={16} className="mt-[3px] shrink-0" />
            {state.message}
          </p>
        ) : null}
      </div>

      <ScrollRise
        className="space-y-10 md:space-y-12"
        watch={state.phase === "done" ? state.report.timestamp : state.phase}
      >
        {state.phase === "done" ? <ReportSummary report={state.report} /> : null}
        {state.phase === "done" ? <ReportShare report={state.report} shareId={state.report.shareId} /> : null}
        <ChannelLanes
          state={
            state.phase === "done"
              ? { phase: "done", holdings: state.report.holdings }
              : { phase: loading ? "loading" : "idle" }
          }
        />
        {state.phase === "done" ? <ReportDetail report={state.report} /> : null}
      </ScrollRise>
    </div>
  );
}
