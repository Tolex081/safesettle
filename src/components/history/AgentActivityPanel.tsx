"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { SafetyBadge } from "@/components/audit/SafetyBadge";
import { CoingeckoCredit } from "@/components/ui/CoingeckoCredit";
import { ArrowUpRight } from "@/components/ui/Icon";
import { InkLink } from "@/components/ui/InkLink";
import { callApi } from "@/lib/api/client";
import { formatUsdcAmount } from "@/lib/format";
import { shortenAddress } from "@/lib/solana/address";
import { getSolanaNetwork } from "@/lib/solana/connection";
import { solscanTxUrl } from "@/lib/solana/explorer";
import type { AgentLogEntry, AgentOutcome, AgentToolName } from "@/types/agent";
import type { ApiResponse } from "@/types/api";

const REFRESH_MS = 15_000;

const TOOL_LABEL: Record<AgentToolName, string> = {
  audit_solana_token: "Token audit",
  create_guarded_invoice: "Create invoice",
  pay_invoice_exact_out: "Pay invoice",
  confirm_invoice_payment: "Confirm payment",
  get_invoice_status: "Status check",
};

const OUTCOME_STYLE: Record<AgentOutcome, { label: string; className: string }> = {
  ok: { label: "Allowed", className: "bg-plate-safe text-on-plate-safe" },
  rejected: { label: "Blocked", className: "bg-plate-risk text-on-plate-risk" },
  error: { label: "Failed", className: "bg-paper-sunk text-ink-2" },
};

const time = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "medium" });

function when(iso: string): string {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? time.format(ms) : "—";
}

/**
 * The agent settlement audit log: every MCP tool call an AI agent made, whether a
 * guardrail let it through or blocked it, and why. Refreshes every 15 seconds.
 */
const noSubscribe = () => () => undefined;

export function AgentActivityPanel() {
  // The page is prerendered, so the deployment's own origin is read in the browser.
  const origin = useSyncExternalStore(noSubscribe, () => window.location.origin, () => "");
  const endpoint = `${origin}/api/mcp`;
  const [result, setResult] = useState<ApiResponse<{ entries: AgentLogEntry[] }> | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const next = await callApi<{ entries: AgentLogEntry[] }>("/api/agent/log", { signal: controller.signal });
        setResult(next);
      } catch {
        return; // aborted
      }
      timer = setTimeout(() => void load(), REFRESH_MS);
    };
    void load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, []);

  const network = getSolanaNetwork();
  const entries = result?.ok ? result.data.entries : [];

  return (
    <section aria-labelledby="agent-activity" className="mt-16">
      <h2 id="agent-activity" className="flex items-baseline gap-3 text-title font-bold">
        Agent activity
        {result?.ok ? <span className="figures text-small font-normal text-ink-3">{entries.length}</span> : null}
      </h2>
      <p className="mt-2 max-w-[44rem] text-small leading-relaxed text-ink-2">
        AI agents use SafeSettle through its MCP server at{" "}
        <code className="figures rounded bg-paper-sunk px-1.5 py-0.5 text-label text-ink">{endpoint}</code>. Every call is
        logged here: which guardrail let it through or blocked it, and why. Agents never get a key; they sign their own
        payments.
      </p>

      <div className="mt-5">
        {!result ? (
          <div className="hall-pulse h-24 w-full rounded-lg bg-paper-deep" aria-label="Loading agent activity" />
        ) : !result.ok ? (
          <p className="rounded-lg border border-rule px-5 py-4 text-small text-ink-2">{result.error.message}</p>
        ) : entries.length === 0 ? (
          <p className="rounded-lg border border-rule px-5 py-4 text-small text-ink-2">
            No agent has called SafeSettle yet.
          </p>
        ) : (
          <ol className="divide-y divide-rule rounded-lg border border-rule">
            {entries.map((e) => {
              const outcome = OUTCOME_STYLE[e.outcome];
              return (
                <li key={e.id} className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex h-6 items-center rounded-[4px] px-2 text-caption font-semibold ${outcome.className}`}
                      >
                        {outcome.label}
                      </span>
                      <span className="font-semibold text-ink">{TOOL_LABEL[e.tool]}</span>
                      {e.safetyStatus ? <SafetyBadge status={e.safetyStatus} /> : null}
                    </p>
                    <p className="mt-1.5 text-small leading-relaxed text-ink-2">{e.summary}</p>
                    <p className="figures mt-1 flex flex-wrap gap-x-4 gap-y-1 text-label text-ink-3">
                      {e.amountUsdc ? <span>{formatUsdcAmount(e.amountUsdc)} USDC</span> : null}
                      {e.mint ? <span>{e.symbol ? `${e.symbol} · ` : ""}{shortenAddress(e.mint)}</span> : null}
                      {e.invoiceId ? <span>Invoice {e.invoiceId}</span> : null}
                      {e.client ? <span className="max-w-[28ch] truncate">{e.client}</span> : null}
                    </p>
                  </div>
                  <div className="figures flex shrink-0 flex-col items-start gap-1 text-label text-ink-3 sm:items-end">
                    <time dateTime={e.at}>{when(e.at)}</time>
                    {e.signature ? (
                      <InkLink
                        href={solscanTxUrl(e.signature, network)}
                        external
                        tone="muted"
                        icon={<ArrowUpRight size={12} />}
                      >
                        Solscan
                      </InkLink>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        {result?.ok && entries.length > 0 ? (
          <p className="mt-3 text-label text-ink-3">
            Ratings and pool figures from CoinGecko and GeckoTerminal · <CoingeckoCredit />
          </p>
        ) : null}
      </div>
    </section>
  );
}
