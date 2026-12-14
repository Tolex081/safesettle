import { CoingeckoCredit } from "@/components/ui/CoingeckoCredit";
import { CURRENCY_INFO, formatFiat, formatRate, type DisplayCurrency } from "@/lib/fx/currencies";
import { formatUsdcAmount } from "@/lib/format";
import type { RateSource } from "@/types/fx";

const lockedFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
  hourCycle: "h23",
});

/** Where the rate came from, in a phrase. */
function sourcePhrase(source: RateSource, lockedAt: string | null): string {
  if (source === "peg") return "USDC is priced 1:1 with the US dollar";
  if (source === "fallback") return "approximate rate, as live rates were unavailable";
  return lockedAt ? `CoinGecko rate, locked ${lockedFormat.format(Date.parse(lockedAt))} UTC` : "live CoinGecko rate";
}

/**
 * A price in another currency and the exact USDC it settles as. Used on the invoice form
 * (rate not locked yet: `lockedAt` null), the payment page and the receipt.
 */
export function InvoicePricing({
  currency,
  amount,
  perUsdc,
  source,
  lockedAt,
  amountUsdc,
  className = "",
}: {
  currency: DisplayCurrency;
  amount: string;
  perUsdc: number;
  source: RateSource;
  lockedAt: string | null;
  amountUsdc: string;
  className?: string;
}) {
  return (
    <div className={`rounded-lg border border-rule-strong/70 bg-paper px-4 py-3 text-small leading-relaxed text-ink-2 ${className}`}>
      <p>
        Priced at <span className="figures font-semibold text-ink">{formatFiat(amount, currency)}</span>{" "}
        <span className="text-ink-3">({CURRENCY_INFO[currency].name})</span>
      </p>
      <p className="figures mt-1 text-label">
        {formatRate(perUsdc, currency)} · {sourcePhrase(source, lockedAt)}
        {source === "coingecko" ? (
          <>
            {" "}
            · <CoingeckoCredit />
          </>
        ) : null}
      </p>
      <p className="mt-2 text-label text-ink-3">
        Settled on Solana in USDC: the payment must deliver exactly{" "}
        <span className="figures font-semibold text-ink-2">{formatUsdcAmount(amountUsdc)} USDC</span>
        {lockedAt ? "." : ", at the rate when you create the link."}
      </p>
    </div>
  );
}
