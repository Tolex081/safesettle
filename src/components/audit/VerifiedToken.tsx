import { VERIFIED_KIND_LABEL, type VerifiedKind } from "@/lib/risk/token-class";

/**
 * Marks an official mint (SOL, USDC, wrapped BTC/ETH, staked SOL, …), matched by its
 * contract address. Sits beside, never instead of, the safety badge.
 */
export function VerifiedTokenBadge({ kind, className = "" }: { kind: VerifiedKind; className?: string }) {
  const label = VERIFIED_KIND_LABEL[kind];
  return (
    <span
      title={`Official ${label.toLowerCase()} contract, matched by its address`}
      className={`inline-flex h-5 items-center gap-1 rounded-[4px] border border-rule-strong px-1.5 text-tag font-bold tracking-[0.06em] whitespace-nowrap text-ink-2 uppercase ${className}`}
    >
      <svg viewBox="0 0 12 12" width={10} height={10} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M2.5 6.2 5 8.5l4.5-5" />
      </svg>
      Verified
      <span className="sr-only">: {label}</span>
    </span>
  );
}
