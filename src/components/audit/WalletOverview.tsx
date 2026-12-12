"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { CoingeckoCredit } from "@/components/ui/CoingeckoCredit";
import { Warning } from "@/components/ui/Icon";
import { InkLink } from "@/components/ui/InkLink";
import { callApi } from "@/lib/api/client";
import { formatTokenAmount, formatUsd } from "@/lib/format";
import { shortenAddress } from "@/lib/solana/address";
import type { ApiResponse } from "@/types/api";
import type { CheckoutHoldingsResult, CheckoutToken } from "@/types/checkout";
import { TokenLogo } from "./TokenLogo";

/** Rows shown before "and N more". */
const VISIBLE_TOKENS = 6;

type Entry = { key: string; result: ApiResponse<CheckoutHoldingsResult> };

const byValue = (a: CheckoutToken, b: CheckoutToken) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1) || b.balanceUi - a.balanceUi;

/**
 * The connected wallet at a glance, shown as soon as it connects: total value and each
 * token's balance, read live from Solana with CoinGecko prices. The full audit (PnL,
 * losses, spendability) is one click away.
 */
export function WalletOverview({
  wallet,
  onAudit,
  auditing,
}: {
  wallet: string;
  onAudit: () => void;
  auditing: boolean;
}) {
  const [nonce, setNonce] = useState(0);
  const [entry, setEntry] = useState<Entry | null>(null);
  const key = `${wallet}:${nonce}`;

  useEffect(() => {
    const controller = new AbortController();
    callApi<CheckoutHoldingsResult>(`/api/checkout/holdings?wallet=${encodeURIComponent(wallet)}&full=1`, {
      signal: controller.signal,
    })
      .then((result) => setEntry({ key, result }))
      .catch(() => undefined);
    return () => controller.abort();
  }, [key, wallet]);

  const result = entry?.key === key ? entry.result : null;
  const loading = result === null;
  const tokens = result?.ok ? [...result.data.tokens].sort(byValue) : [];
  const total = tokens.reduce((sum, t) => sum + (t.valueUsd ?? 0), 0);
  const unpriced = tokens.filter((t) => t.valueUsd === null).length;
  const shown = tokens.slice(0, VISIBLE_TOKENS);
  const more = tokens.length - shown.length;

  return (
    <section aria-labelledby="overview-heading" className="rounded-xl border border-rule p-5 md:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="overview-heading" className="text-small font-semibold text-ink-2">
          Your wallet <span className="font-mono font-normal text-ink-3">{shortenAddress(wallet, 4)}</span>
        </h2>
        <InkLink onClick={() => setNonce((n) => n + 1)} disabled={loading} className="text-label">
          {loading && entry ? "Updating…" : "Refresh"}
        </InkLink>
      </div>

      {loading ? (
        <div aria-label="Loading balances" className="mt-4 space-y-3">
          <div className="hall-pulse h-9 w-40 rounded bg-paper-sunk" />
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-3">
              <div className="hall-pulse size-7 rounded-full bg-paper-sunk" />
              <div className="hall-pulse h-3 w-36 rounded bg-paper-sunk" />
            </div>
          ))}
        </div>
      ) : !result.ok ? (
        <p role="alert" className="mt-4 flex items-start gap-2 text-small text-risk">
          <Warning size={15} className="mt-[2px] shrink-0" />
          {result.error.message}
        </p>
      ) : (
        <>
          <p className="figures sign mt-3 text-heading leading-none">{formatUsd(total)}</p>
          <p className="mt-1.5 text-label text-ink-3">
            Total value{unpriced > 0 ? `, not counting ${unpriced} token${unpriced === 1 ? "" : "s"} without a price` : ""}
          </p>

          {tokens.length === 0 ? (
            <p className="mt-4 text-small text-ink-2">This wallet holds no tokens yet.</p>
          ) : (
            <ul className="mt-4 divide-y divide-rule border-y border-rule">
              {shown.map((t) => (
                <li key={t.mint} className="flex items-center gap-3 py-2.5">
                  <TokenLogo src={t.logoUrl} symbol={t.symbol} size={26} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-small font-semibold text-ink">{t.symbol}</p>
                    <p className="truncate text-label text-ink-3">{t.name}</p>
                  </div>
                  <div className="figures text-right">
                    <p className="text-small text-ink">{formatTokenAmount(t.balanceUi)}</p>
                    <p className="text-label text-ink-3">{t.valueUsd === null ? "No price" : formatUsd(t.valueUsd)}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {more > 0 ? (
            <p className="mt-2 text-label text-ink-3">
              and {more} more token{more === 1 ? "" : "s"}
            </p>
          ) : null}
          {result.data.warnings.map((w) => (
            <p key={w} className="mt-2 text-label text-ink-3">
              {w}
            </p>
          ))}
        </>
      )}

      <div className="mt-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <Button onClick={onAudit} disabled={auditing} arrow={!auditing}>
          {auditing ? "Auditing…" : "Audit my wallet"}
        </Button>
        <span className="text-label">
          <CoingeckoCredit />
        </span>
      </div>
      <p className="mt-3 text-label text-ink-3">
        The audit adds profit and loss, explains any losses, and rates each token Safe, High slippage or Risky.
      </p>
    </section>
  );
}
