"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { ArrowUpRight } from "@/components/ui/Icon";
import { InkLink } from "@/components/ui/InkLink";
import { GRADE_MEANING, GRADE_METHOD, gradeWallet } from "@/lib/report/grade";
import type { WalletGrade } from "@/types/report";
import type { WalletAuditReport } from "@/types/wallet";
import { GradeMark } from "./GradeMark";

export function shareText(grade: WalletGrade | null): string {
  return grade
    ? `This Solana wallet scored ${grade} on SafeSettle's safety check, built on CoinGecko onchain data. Audit any wallet:`
    : "I audited a Solana wallet with SafeSettle, built on CoinGecko onchain data. Audit any wallet:";
}

export function xIntentUrl(text: string, url: string): string {
  return `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;
}

/**
 * The wallet's safety grade beside the ways to share it: a post on X (whose link
 * unfurls into the report card image), a copied link, or the card page itself.
 */
export function ReportShare({ report, shareId }: { report: WalletAuditReport; shareId: string | null }) {
  const { grade, riskSharePct } = gradeWallet(report.holdings);
  const [copied, setCopied] = useState(false);
  const cardPath = shareId ? `/report/${shareId}` : null;

  const copy = async () => {
    if (!cardPath) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${cardPath}`);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const post = () => {
    if (!cardPath) return;
    window.open(xIntentUrl(shareText(grade), `${window.location.origin}${cardPath}`), "_blank", "noopener,noreferrer");
  };

  return (
    <section
      aria-label="Safety grade"
      className="grid gap-6 rounded-xl border border-rule p-6 md:grid-cols-12 md:items-center md:gap-x-10 md:p-8"
    >
      <div className="flex items-start gap-5 md:col-span-7">
        <GradeMark grade={grade} />
        <div className="min-w-0">
          <p className="text-small text-ink-2">
            Safety grade
            {riskSharePct !== null ? (
              <>
                {" "}
                · <span className="figures">{riskSharePct}%</span> of value at risk
              </>
            ) : null}
          </p>
          <p className="mt-1 text-title font-bold text-ink">
            {grade ? GRADE_MEANING[grade] : "No priced holdings, so there is nothing to grade."}
          </p>
          <p className="mt-2 max-w-[60ch] text-label leading-relaxed text-ink-3">{GRADE_METHOD}</p>
        </div>
      </div>

      <div className="flex flex-col gap-3 md:col-span-5 md:items-end">
        {cardPath ? (
          <>
            <div className="flex flex-wrap gap-3 md:justify-end">
              <Button onClick={post}>Share on X</Button>
              <Button kind="quiet" onClick={() => void copy()}>
                {copied ? "Link copied" : "Copy link"}
              </Button>
            </div>
            <InkLink href={cardPath} external tone="muted" icon={<ArrowUpRight size={13} />} className="text-small">
              Open the report card
            </InkLink>
          </>
        ) : (
          <p className="text-small text-ink-3">Sharing is unavailable for this audit. Run it again to get a link.</p>
        )}
      </div>
    </section>
  );
}
