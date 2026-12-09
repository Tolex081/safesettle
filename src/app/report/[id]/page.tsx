import type { Metadata } from "next";
import { io } from "next/cache";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { GradeMark } from "@/components/report/GradeMark";
import { ButtonLink } from "@/components/ui/Button";
import { CoingeckoCredit } from "@/components/ui/CoingeckoCredit";
import { InkLink } from "@/components/ui/InkLink";
import { formatUsd } from "@/lib/format";
import { GRADE_MEANING, GRADE_METHOD } from "@/lib/report/grade";
import { shortenAddress } from "@/lib/solana/address";
import { getSolanaNetwork } from "@/lib/solana/connection";
import { solscanAccountUrl } from "@/lib/solana/explorer";
import type { ReportSnapshot } from "@/types/report";
import { loadReport } from "./data";

type ReportPageProps = PageProps<"/report/[id]">;

export async function generateMetadata({ params }: ReportPageProps): Promise<Metadata> {
  const { id } = await params;
  await io();
  const report = await loadReport(id);
  if (!report) return { title: "Report not found" };
  const title = report.grade ? `Wallet safety grade ${report.grade}` : "Wallet safety report";
  const description = report.grade
    ? `${GRADE_MEANING[report.grade]} Audited with SafeSettle on CoinGecko onchain data.`
    : "A Solana wallet audited with SafeSettle on CoinGecko onchain data.";
  return {
    title,
    description,
    openGraph: { title, description, type: "website" },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default function ReportPage({ params }: ReportPageProps) {
  return (
    <main className="flex w-full flex-1 flex-col">
      <div className="mx-auto w-full max-w-[1100px] flex-1 px-5 pt-10 pb-20 sm:px-10 md:pt-14">
        <Suspense fallback={<div aria-label="Loading report" className="hall-pulse h-80 rounded-xl bg-paper-deep" />}>
          <Report params={params} />
        </Suspense>
      </div>
    </main>
  );
}

async function Report({ params }: Pick<ReportPageProps, "params">) {
  const { id } = await params;
  // Cards expire, so read the store on every request rather than into the static shell.
  await io();
  const report = await loadReport(id);
  if (!report) notFound();
  return <ReportCard report={report} />;
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="border-t border-rule-strong/60 py-3.5">
      <dt className="text-small text-ink-2">{label}</dt>
      <dd className="mt-1 text-ui text-ink">{children}</dd>
    </div>
  );
}

function ValueSplit({ report }: { report: ReportSnapshot }) {
  const { safe, highSlippage, risky } = report.valueUsd;
  const total = safe + highSlippage + risky;
  if (!(total > 0)) return null;
  const parts = [
    { label: "Safe", value: safe, count: report.counts.safe, bar: "bg-plate-safe", text: "text-safe" },
    { label: "High slippage", value: highSlippage, count: report.counts.highSlippage, bar: "bg-plate-caution", text: "text-caution" },
    { label: "Risky", value: risky, count: report.counts.risky, bar: "bg-plate-risk", text: "text-risk" },
  ];
  return (
    <section aria-label="Where the value sits" className="mt-8">
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-paper-sunk">
        {parts.map((p) =>
          p.value > 0 ? <div key={p.label} className={p.bar} style={{ width: `${(p.value / total) * 100}%` }} /> : null,
        )}
      </div>
      <ul className="figures mt-3 flex flex-wrap gap-x-6 gap-y-1 text-small">
        {parts.map((p) => (
          <li key={p.label} className={p.text}>
            <span className="font-semibold">{p.label}</span> {formatUsd(p.value)} · {p.count} tokens
          </li>
        ))}
      </ul>
    </section>
  );
}

function ReportCard({ report }: { report: ReportSnapshot }) {
  const network = getSolanaNetwork();
  const date = new Date(report.auditedAt).toUTCString().slice(5, 22);
  return (
    <article>
      <p className="text-label font-semibold text-ink-3">SafeSettle wallet report card</p>
      <div className="mt-4 rounded-xl bg-paper-deep p-6 md:p-10">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
          <GradeMark grade={report.grade} size={112} />
          <div className="min-w-0">
            <h1 className="sign text-[clamp(1.75rem,3.5vw,2.5rem)] leading-tight">
              {report.grade ? GRADE_MEANING[report.grade] : "No priced holdings, so there is nothing to grade."}
            </h1>
            <p className="mt-3 text-ui text-ink-2">
              Wallet{" "}
              <span className="font-mono text-small">
                <InkLink href={solscanAccountUrl(report.walletAddress, network)} external tone="ink" title={report.walletAddress}>
                  {shortenAddress(report.walletAddress, 6)}
                </InkLink>
              </span>{" "}
              · audited <time dateTime={report.auditedAt}>{date} UTC</time>
            </p>
          </div>
        </div>

        <ValueSplit report={report} />

        <dl className="mt-8 grid gap-x-10 md:grid-cols-2">
          <Stat label="Portfolio value">
            <span className="figures text-figure font-bold">{formatUsd(report.totalValueUsd)}</span>{" "}
            <span className="text-small text-ink-2">across {report.tokenCount} tokens</span>
          </Stat>
          <Stat label="Value at risk">
            <span className="figures text-figure font-bold">
              {report.riskSharePct !== null ? `${report.riskSharePct}%` : "—"}
            </span>
          </Stat>
          <Stat label="Biggest loss">
            {report.biggestLoss ? (
              <>
                <span className="font-semibold">{report.biggestLoss.symbol}</span>{" "}
                <span className="figures text-risk">{formatUsd(report.biggestLoss.lossUsd)}</span>
                <span className="mt-1 block text-small text-ink-2">{report.biggestLoss.headline}</span>
              </>
            ) : (
              "No meaningful losses in the trading history."
            )}
          </Stat>
          <Stat label="Riskiest holding">
            {report.riskiest ? (
              <>
                <span className="font-semibold">{report.riskiest.symbol}</span>{" "}
                <span className="figures text-ink-2">{formatUsd(report.riskiest.valueUsd)}</span>
                <span className="mt-1 block text-small text-ink-2">{report.riskiest.reason}</span>
              </>
            ) : (
              "Nothing flagged."
            )}
          </Stat>
        </dl>

        <section aria-label="Diagnosis" className="mt-8 border-t border-rule-strong/60 pt-6">
          <p className="text-small text-ink-2">
            Diagnosis · {report.diagnosisSource === "ai" ? "written by Gemini" : "rule-based"}
          </p>
          <p className="mt-2 max-w-[72ch] text-body leading-[1.65] text-ink">{report.diagnosis}</p>
        </section>
      </div>

      <p className="mt-4 max-w-[80ch] text-label leading-relaxed text-ink-3">
        {GRADE_METHOD} A snapshot from the time of the audit; balances may have changed since. Not financial advice.{" "}
        <CoingeckoCredit />
      </p>

      <div className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-4">
        <ButtonLink href="/">Audit a wallet</ButtonLink>
        <InkLink href="/invoice/new">Create a USDC payment link</InkLink>
      </div>
    </article>
  );
}
