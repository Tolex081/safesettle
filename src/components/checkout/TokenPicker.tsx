import { channelOf } from "@/components/audit/channels";
import { ChannelShape } from "@/components/audit/SafetyBadge";
import { TokenizedStockBadge } from "@/components/audit/TokenizedStock";
import { TokenLogo } from "@/components/audit/TokenLogo";
import { CoingeckoCredit } from "@/components/ui/CoingeckoCredit";
import { formatTokenAmount, formatUsd } from "@/lib/format";
import type { CheckoutToken } from "@/types/checkout";

/** The Smart Pay pick, as the picker marks it. */
export interface RecommendedMark {
  mint: string;
  badge: string;
  status: "SAFE" | "HIGH_SLIPPAGE";
}

/** The order the payer meets the channels in: clear first, held last. */
const GROUPS = [
  { key: "SAFE", channel: channelOf("SAFE") },
  { key: "HIGH_SLIPPAGE", channel: channelOf("HIGH_SLIPPAGE") },
  { key: "UNSCORED", channel: null },
  { key: "RISKY_ILLIQUID", channel: channelOf("RISKY_ILLIQUID") },
] as const;

function groupOf(t: CheckoutToken): (typeof GROUPS)[number]["key"] {
  return t.safetyStatus ?? "UNSCORED";
}

function TokenOption({
  t,
  selected,
  recommended,
  onSelect,
}: {
  t: CheckoutToken;
  selected: boolean;
  recommended: RecommendedMark | null;
  onSelect: (mint: string) => void;
}) {
  const blocked = t.safetyStatus === "RISKY_ILLIQUID";
  return (
    <label
      className={`group flex items-center gap-4 rounded-lg border px-4 py-3 transition-colors duration-300 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink ${
        selected ? "border-ink bg-paper-deep" : "border-rule hover:border-rule-strong hover:bg-paper-deep/60"
      } ${blocked ? "cursor-not-allowed bg-paper-deep/50 text-ink-3" : "cursor-pointer"}`}
      title={blocked ? t.safetyReasons.join(" ") : undefined}
    >
      <input
        type="radio"
        name="pay-token"
        value={t.mint}
        checked={selected}
        disabled={blocked}
        onChange={() => onSelect(t.mint)}
        className="sr-only"
      />
      <span
        aria-hidden
        className={`flex size-[18px] shrink-0 items-center justify-center rounded-full border-[1.5px] transition-colors duration-300 ${
          selected ? "border-ink" : blocked ? "border-rule-strong" : "border-ink-3 group-hover:border-ink"
        }`}
      >
        <span
          className={`size-2.5 rounded-full bg-accent transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            selected ? "scale-100" : "scale-0"
          }`}
        />
      </span>
      <TokenLogo src={t.logoUrl} symbol={t.symbol} size={32} />
      <span className="min-w-0 flex-1">
        <span className={`block truncate font-semibold ${blocked ? "text-ink-2" : "text-ink"}`}>
          {t.symbol}
          {t.isUsdc ? <span className="ml-2 text-caption font-normal text-ink-3">no swap needed</span> : null}
          {t.isTokenizedStock ? <TokenizedStockBadge className="ml-2 align-[1px]" /> : null}
          {recommended ? (
            <span
              className={`ml-2 inline-flex h-5 items-center rounded-[4px] px-1.5 align-[1px] text-caption font-semibold ${
                recommended.status === "SAFE" ? "bg-plate-safe text-on-plate-safe" : "bg-plate-caution text-on-plate-caution"
              }`}
            >
              {recommended.badge}
            </span>
          ) : null}
        </span>
        <span className="block truncate text-caption text-ink-3">
          {blocked ? (t.safetyReasons[0] ?? t.name) : t.name}
        </span>
      </span>
      <span className="figures text-right">
        <span className="block text-small font-semibold text-ink">{formatTokenAmount(t.balanceUi)}</span>
        <span className="block text-caption text-ink-3">{t.valueUsd !== null ? formatUsd(t.valueUsd) : "—"}</span>
      </span>
    </label>
  );
}

/** The payer's tokens, standing in their customs channels; held tokens cannot be picked. */
export function TokenPicker({
  tokens,
  selectedMint,
  recommended,
  onSelect,
  disabled,
}: {
  tokens: readonly CheckoutToken[];
  selectedMint: string | null;
  recommended: RecommendedMark | null;
  onSelect: (mint: string) => void;
  disabled: boolean;
}) {
  if (tokens.length === 0) {
    return (
      <p className="rounded-lg border border-rule bg-paper-deep px-4 py-4 text-ui text-ink-2">
        This wallet holds no tokens to pay with. Fund it with SOL, USDC or another liquid token and reload.
      </p>
    );
  }

  return (
    <fieldset disabled={disabled} className="space-y-5">
      <legend className="sr-only">Token to pay with</legend>
      {GROUPS.map(({ key, channel }) => {
        const group = tokens.filter((t) => groupOf(t) === key);
        if (group.length === 0) return null;
        return (
          <div key={key}>
            {channel ? (
              <p className={`sign-caps inline-flex h-6 items-center gap-1.5 rounded-[4px] px-2 text-caption ${channel.plate}`}>
                <ChannelShape status={channel.status} size={8} />
                {channel.label}
              </p>
            ) : (
              <p className="sign-caps inline-flex h-6 items-center rounded-[4px] border border-rule-strong px-2 text-caption text-ink-2">
                Checked at quote
              </p>
            )}
            <div className="mt-2 space-y-2">
              {group.map((t) => (
                <TokenOption
                  key={t.mint}
                  t={t}
                  selected={t.mint === selectedMint}
                  recommended={recommended && t.mint === recommended.mint ? recommended : null}
                  onSelect={onSelect}
                />
              ))}
            </div>
          </div>
        );
      })}
      <p className="text-label text-ink-3">
        USD values and safety checks: <CoingeckoCredit />
      </p>
    </fieldset>
  );
}
