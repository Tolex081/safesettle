"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Warning } from "@/components/ui/Icon";
import { InkLink } from "@/components/ui/InkLink";
import { ScrollRise } from "@/components/ui/ScrollRise";
import { isValidSolanaAddress } from "@/lib/solana/address";
import type { ApiResponse } from "@/types/api";
import type { WalletAuditReport } from "@/types/wallet";
import { ReportDetail, ReportSummary } from "./AuditReportView";
import { ChannelLanes } from "./ChannelLanes";

/** The page measure. */
const WRAP = "mx-auto w-full max-w-[1312px] px-5 sm:px-10";

type AuditState =
  | { phase: "idle" }
  | { phase: "loading"; address: string }
  | { phase: "error"; message: string }
  | { phase: "done"; report: WalletAuditReport };

/**
 * The audit surface: heading and address field in one compact row, then the report's
 * summary, the three channel lanes (which double as the spendability key before an audit),
 * and the diagnosis, losses and full holdings table.
 */
export function WalletAuditPanel({ intro }: { intro: ReactNode }) {
  const { publicKey } = useWallet();
  const connected = publicKey?.toBase58() ?? null;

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
      const res = await fetch(`/api/wallet/audit?address=${encodeURIComponent(wallet)}`, {
        signal: controller.signal,
      });
      const body = (await res.json()) as ApiResponse<WalletAuditReport>;
      if (controller.signal.aborted) return;
      setState(body.ok ? { phase: "done", report: body.data } : { phase: "error", message: body.error.message });
    } catch (error) {
      if (controller.signal.aborted) return;
      console.error(error);
      setState({ phase: "error", message: "Could not reach the audit service. Check your connection and try again." });
    }
  }, []);

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void runAudit(address);
  };

  const useConnected = () => {
    if (!connected) return;
    setAddress(connected);
    void runAudit(connected);
  };

  const loading = state.phase === "loading";

  return (
    <div className={`${WRAP} pb-16 md:pb-20`}>
      <section className="grid gap-y-8 pt-10 pb-10 md:grid-cols-12 md:items-end md:gap-x-10 md:pt-14 md:pb-12">
        <div className="md:col-span-6">{intro}</div>

        <div className="md:col-span-6">
          <form onSubmit={onSubmit}>
            <label htmlFor="wallet-address" className="block text-label font-semibold text-ink-2">
              Solana wallet address
            </label>
            <div className="mt-2 flex flex-col gap-3 sm:flex-row">
              <input
                id="wallet-address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Paste any Solana wallet address"
                autoComplete="off"
                spellCheck={false}
                className="field min-h-13 font-mono text-ui placeholder:font-sans sm:flex-1"
              />
              <Button type="submit" size="lg" disabled={loading || address.trim().length === 0} arrow={!loading}>
                {loading ? "Auditing…" : "Audit wallet"}
              </Button>
            </div>
          </form>

          {connected && connected !== address ? (
            <div className="mt-4 text-small">
              <InkLink onClick={useConnected} disabled={loading}>
                Audit my connected wallet
              </InkLink>
            </div>
          ) : null}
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
              can take up to a minute.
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
