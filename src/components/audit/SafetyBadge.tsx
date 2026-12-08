import { ChannelCircle, ChannelSquare, ChannelTriangle } from "@/components/ui/Icon";
import type { LossSeverity, SafetyStatus } from "@/types/wallet";
import { channelOf } from "./channels";

/** The shape each channel carries, so state never rests on colour alone. */
export function ChannelShape({ status, size = 9 }: { status: SafetyStatus; size?: number }) {
  if (status === "SAFE") return <ChannelCircle size={size} />;
  if (status === "HIGH_SLIPPAGE") return <ChannelTriangle size={size} />;
  return <ChannelSquare size={size} />;
}

/** Spendability as a small channel plate: shape, word, the channel's enamel. */
export function SafetyBadge({ status }: { status: SafetyStatus }) {
  const { label, plate } = channelOf(status);
  return (
    <span
      className={`inline-flex h-6 items-center gap-1.5 rounded-[4px] px-2 text-caption font-semibold whitespace-nowrap ${plate}`}
    >
      <ChannelShape status={status} size={8} />
      {label}
    </span>
  );
}

const SEVERITY_STYLES: Record<LossSeverity, string> = {
  low: "text-ink-3 border-rule-strong",
  medium: "text-caution border-caution/40",
  high: "text-risk border-risk/40",
};

export function SeverityChip({ severity }: { severity: LossSeverity }) {
  return (
    <span
      className={`inline-flex h-5 items-center rounded-[4px] border px-1.5 text-tag font-bold tracking-[0.06em] uppercase ${SEVERITY_STYLES[severity]}`}
    >
      {severity}
      <span className="sr-only"> severity</span>
    </span>
  );
}
