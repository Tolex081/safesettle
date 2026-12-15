import { CoingeckoCredit } from "@/components/ui/CoingeckoCredit";
import { ArrowRight, Warning } from "@/components/ui/Icon";
import { InkLink } from "@/components/ui/InkLink";
import { convertHref, convertReason, type ConvertReason } from "@/lib/convert/eligibility";
import { formatPct, formatTokenAmount, formatUsd, formatUsdPrice, formatUsdShort } from "@/lib/format";
import { shortenAddress } from "@/lib/solana/address";
import { usdInWords } from "@/lib/words";
import type { LossSeverity, TokenHolding, WalletAuditReport } from "@/types/wallet";
import { CHANNELS } from "./channels";
import { ChannelShape, SafetyBadge, SeverityChip } from "./SafetyBadge";
import { TokenizedStockBadge, TokenizedStockNote } from "./TokenizedStock";
import { VerifiedTokenBadge } from "./VerifiedToken";
import { TokenLogo } from "./TokenLogo";

const SEVERITY_ORDER: Record<LossSeverity, number> = { high: 0, medium: 1, low: 2 };

const CONVERT_HINT: Record<ConvertReason, string> = {
  risky: "Exit before liquidity thins further",
  slippage: "Exit with the slippage shown up front",
  loss: "Held at a loss",
};

/** The audit-to-settle exit: opens the convert page for this token, prefilled. */
function ConvertAction({ h, wallet }: { h: TokenHolding; wallet: string }) {
  const reason = convertReason(h);
  if (!reason) return null;
  return (
    <p className="mt-2 text-label">
      <InkLink
        href={convertHref(h.mint, wallet)}
        tone="accent"
        icon={<ArrowRight size={12} />}
        className="font-semibold whitespace-nowrap"
      >
        Convert to Safe USDC
      </InkLink>
      <span className="mt-0.5 block text-caption text-ink-3">{CONVERT_HINT[reason]}</span>
    </p>
  );
}

function pnlClass(value: number | null | undefined): string {
  if (value === null || value === undefined || value === 0) return "text-ink";
  return value > 0 ? "text-safe" : "text-risk";
}

function Figure({ label, value, valueClass = "" }: { label: string; value: string; valueClass?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-6 border-b border-rule-strong/60 py-3.5 last:border-b-0">
      <dt className="text-small text-ink-2">{label}</dt>
      <dd className={`figures text-figure font-bold ${valueClass}`}>{value}</dd>
    </div>
  );
}

function SpendabilityFigure({ holdings }: { holdings: readonly TokenHolding[] }) {
  const count = (s: TokenHolding["safetyStatus"]) => holdings.filter((h) => h.safetyStatus === s).length;
  const words = { SAFE: "safe", HIGH_SLIPPAGE: "slippage", RISKY_ILLIQUID: "risky" } as const;
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 py-3.5">
      <dt className="text-small text-ink-2">Spendability</dt>
      <dd className="figures flex flex-wrap gap-x-4 gap-y-1 text-ui font-semibold">
        {CHANNELS.map((c) => (
          <span key={c.status} className={`inline-flex items-center gap-1.5 ${c.text}`}>
            <ChannelShape status={c.status} size={8} />
            {count(c.status)} {words[c.status]}
          </span>
        ))}
      </dd>
    </div>
  );
}

/** The headline: what the wallet is worth, in figures and in words, beside its PnL. */
export function ReportSummary({ report }: { report: WalletAuditReport }) {
  const words = usdInWords(report.totalValueUsd);
  return (
    <section aria-label="Summary" className="space-y-4">
      <div className="grid gap-y-6 rounded-xl bg-paper-deep p-6 md:grid-cols-12 md:gap-x-10 md:p-8">
        <div className="md:col-span-7">
          <p className="text-small text-ink-2">
            Portfolio value · <span className="figures">{report.holdings.length}</span> tokens
          </p>
          <p className="figures sign mt-2 text-[clamp(2.75rem,6vw,4.25rem)] leading-[1]">
            {formatUsd(report.totalValueUsd)}
          </p>
          {words ? <p className="mt-4 max-w-[560px] text-ui text-ink-2">{words}</p> : null}
        </div>
        <dl className="md:col-span-5 md:self-center">
          <Figure label="Realized PnL" value={formatUsd(report.realizedPnlUsd)} valueClass={pnlClass(report.realizedPnlUsd)} />
          <Figure label="Unrealized PnL" value={formatUsd(report.unrealizedPnlUsd)} valueClass={pnlClass(report.unrealizedPnlUsd)} />
          <SpendabilityFigure holdings={report.holdings} />
        </dl>
      </div>

      {report.warnings.length > 0 ? (
        <ul className="space-y-2 rounded-lg border border-plate-caution/60 bg-plate-caution/10 px-5 py-4 text-small text-caution">
          {report.warnings.map((w) => (
            <li key={w} className="flex items-start gap-3">
              <Warning size={15} className="mt-[3px] shrink-0" />
              {w}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function PanelHead({ id, title, note }: { id: string; title: string; note?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-rule px-6 py-4">
      <h2 id={id} className="sign text-title">
        {title}
      </h2>
      {note ? <p className="text-label text-ink-3">{note}</p> : null}
    </div>
  );
}

/** Below md: each holding as a stacked entry, spendability always in view. */
function HoldingsList({ holdings, wallet }: { holdings: readonly TokenHolding[]; wallet: string }) {
  return (
    <ul className="md:hidden">
      {holdings.map((h, i) => (
        <li key={`${h.mint}:${i}`} className="border-t border-rule px-5 py-4 first:border-t-0">
          <div className="flex items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3">
              <TokenLogo src={h.logoUrl} symbol={h.symbol} />
              <div className="min-w-0">
                <p className="flex items-center gap-2 font-semibold text-ink">
                  <span className="truncate">{h.symbol}</span>
                  {h.isTokenizedStock ? <TokenizedStockBadge /> : null}
                  {h.verifiedKind ? <VerifiedTokenBadge kind={h.verifiedKind} /> : null}
                </p>
                <p className="figures truncate text-caption text-ink-3">
                  {formatTokenAmount(h.balanceUi)} · <span className="font-mono">{shortenAddress(h.mint)}</span>
                </p>
              </div>
            </div>
            <p className="figures shrink-0 text-ui font-semibold text-ink">{formatUsd(h.valueUsd)}</p>
          </div>
          <div className="mt-3">
            <SafetyBadge status={h.safetyStatus} />
            {h.safetyReasons[0] ? <p className="mt-1.5 text-label leading-snug text-ink-2">{h.safetyReasons[0]}</p> : null}
            <ConvertAction h={h} wallet={wallet} />
          </div>
          <dl className="figures mt-3 grid grid-cols-2 gap-x-6 gap-y-1 text-label">
            <div className="flex justify-between gap-2">
              <dt className="text-ink-3">Price</dt>
              <dd className="text-ink-2">{formatUsdPrice(h.priceUsd)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ink-3">24h</dt>
              <dd className={pnlClass(h.priceChange24h)}>{formatPct(h.priceChange24h)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ink-3">Liquidity</dt>
              <dd className="text-ink-2">{formatUsdShort(h.poolReserveUsd)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ink-3">Top 10</dt>
              <dd className="text-ink-2">{h.top10HolderPct === null ? "—" : `${h.top10HolderPct.toFixed(0)}%`}</dd>
            </div>
          </dl>
        </li>
      ))}
    </ul>
  );
}

function HoldingsTable({ holdings, wallet }: { holdings: readonly TokenHolding[]; wallet: string }) {
  if (holdings.length === 0) {
    return <p className="px-6 py-6 text-ui text-ink-2">No token balances on Solana.</p>;
  }
  return (
    <>
      <HoldingsList holdings={holdings} wallet={wallet} />
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-left text-small">
          <thead className="bg-paper-deep text-caption tracking-[0.06em] text-ink-2 uppercase">
            <tr>
              <th scope="col" className="py-3 pr-4 pl-6 font-semibold">Token</th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">Value</th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">Price</th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">24h</th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">Liquidity</th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">Top 10</th>
              <th scope="col" className="py-3 pr-6 pl-6 font-semibold">Spendability</th>
            </tr>
          </thead>
          <tbody>
            {holdings.map((h, i) => (
              <tr key={`${h.mint}:${i}`} className="border-t border-rule align-top transition-colors duration-300 hover:bg-paper-deep/70">
                <td className="py-3.5 pr-4 pl-6">
                  <div className="flex items-center gap-3">
                    <TokenLogo src={h.logoUrl} symbol={h.symbol} />
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 font-semibold text-ink">
                        {h.symbol}
                        {h.isTokenizedStock ? <TokenizedStockBadge /> : null}
                        {h.verifiedKind ? <VerifiedTokenBadge kind={h.verifiedKind} /> : null}
                      </p>
                      <p className="figures text-caption whitespace-nowrap text-ink-3">
                        {formatTokenAmount(h.balanceUi)} · <span className="font-mono">{shortenAddress(h.mint)}</span>
                      </p>
                    </div>
                  </div>
                </td>
                <td className="figures px-4 py-3.5 text-right font-semibold text-ink">{formatUsd(h.valueUsd)}</td>
                <td className="figures px-4 py-3.5 text-right text-ink-2">{formatUsdPrice(h.priceUsd)}</td>
                <td className={`figures px-4 py-3.5 text-right ${pnlClass(h.priceChange24h)}`}>{formatPct(h.priceChange24h)}</td>
                <td className="figures px-4 py-3.5 text-right text-ink-2">{formatUsdShort(h.poolReserveUsd)}</td>
                <td className="figures px-4 py-3.5 text-right text-ink-2">
                  {h.top10HolderPct === null ? "—" : `${h.top10HolderPct.toFixed(0)}%`}
                </td>
                <td className="max-w-72 py-3.5 pr-6 pl-6">
                  <SafetyBadge status={h.safetyStatus} />
                  {h.safetyReasons[0] ? <p className="mt-1.5 text-caption leading-snug text-ink-2">{h.safetyReasons[0]}</p> : null}
                  <ConvertAction h={h} wallet={wallet} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** Why: the diagnosis beside each loss explained, then every holding in full. */
export function ReportDetail({ report }: { report: WalletAuditReport }) {
  const logoByMint = new Map(report.holdings.map((h) => [h.mint, h.logoUrl]));
  const stocks = report.holdings.filter((h) => h.isTokenizedStock);
  const losses = Object.entries(report.tokenLossExplanations).sort(
    ([, a], [, b]) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || (a.lossUsd ?? 0) - (b.lossUsd ?? 0),
  );

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-12">
        <section aria-labelledby="diagnosis-heading" className="rounded-lg border border-rule lg:col-span-5">
          <PanelHead
            id="diagnosis-heading"
            title="Diagnosis"
            note={report.diagnosisSource === "ai" ? "Written by Gemini" : "Rule-based"}
          />
          <p className="px-6 py-5 text-body leading-[1.65] text-ink">{report.aiDiagnosisSummary}</p>
        </section>

        <section aria-labelledby="losses-heading" className="rounded-lg border border-rule lg:col-span-7">
          <PanelHead id="losses-heading" title="Explain my loss" />
          {losses.length === 0 ? (
            <p className="px-6 py-5 text-ui text-ink-2">No meaningful losses found in this wallet&apos;s trading history.</p>
          ) : (
            <ul>
              {losses.map(([mint, e]) => (
                <li
                  key={mint}
                  data-rise=""
                  className="grid grid-cols-[32px_1fr] gap-x-4 border-t border-rule px-6 py-5 first:border-t-0 sm:grid-cols-[32px_1fr_auto]"
                >
                  <TokenLogo src={logoByMint.get(mint) ?? null} symbol={e.symbol} size={32} />
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <span className="font-semibold text-ink">{e.symbol}</span>
                      <SeverityChip severity={e.severity} />
                    </p>
                    <p className="mt-1.5 text-input font-semibold text-ink">{e.headline}</p>
                    <p className="mt-1.5 max-w-[64ch] text-ui leading-relaxed text-ink-2">{e.reason}</p>
                  </div>
                  {e.lossUsd !== null ? (
                    <p
                      className={`figures col-start-2 mt-3 text-title font-bold sm:col-start-3 sm:mt-0 sm:text-right ${pnlClass(e.lossUsd)}`}
                    >
                      {formatUsd(e.lossUsd)}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {stocks.length > 0 ? (
        <TokenizedStockNote symbols={[...new Set(stocks.map((h) => h.symbol))]} context="audit" />
      ) : null}

      <section aria-labelledby="holdings-heading" className="overflow-hidden rounded-lg border border-rule">
        <PanelHead id="holdings-heading" title="Holdings" />
        <HoldingsTable holdings={report.holdings} wallet={report.walletAddress} />
      </section>

      <p className="text-label text-ink-3">
<CoingeckoCredit /> · {new Date(report.timestamp).toLocaleString()} · Not financial advice.
      </p>
    </div>
  );
}
