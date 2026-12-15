import { CoingeckoCredit } from "@/components/ui/CoingeckoCredit";
import { InkLink } from "@/components/ui/InkLink";
import { formatUsd } from "@/lib/format";
import type { LiquidityCheck } from "@/lib/risk/liquidity";

const DEX_NAMES: Record<string, string> = {
  raydium: "Raydium",
  "raydium-clmm": "Raydium CLMM",
  "raydium-cp": "Raydium CPMM",
  orca: "Orca",
  meteora: "Meteora",
  "meteora-damm-v2": "Meteora DAMM",
  pumpswap: "PumpSwap",
  "pump-fun": "pump.fun",
  lifinity: "Lifinity",
  phoenix: "Phoenix",
};

function dexLabel(dex: string | null): string | null {
  if (!dex) return null;
  return DEX_NAMES[dex] ?? dex.replace(/[-_]/g, " ");
}

/**
 * The pool check behind a token's rating: its deepest GeckoTerminal pool against the
 * $10,000 floor, how many pools clear it, and how far their prices agree. Rows match the
 * quote card above them.
 */
export function LiquidityCheckView({ check, className = "" }: { check: LiquidityCheck; className?: string }) {
  const deepest = check.deepestPool;
  const dex = dexLabel(deepest?.dex ?? null);
  return (
    <div className={className}>
      <dl className="figures text-small">
        <div className="flex items-baseline justify-between gap-4 border-t border-rule py-2.5">
          <dt className="text-ink-2">Deepest pool</dt>
          <dd className="min-w-0 text-right">
            <span className={check.meetsFloor ? "text-ink" : "text-risk"}>{formatUsd(deepest?.reserveUsd ?? null)}</span>
            {deepest ? (
              <span className="block truncate text-label text-ink-3">
                {deepest.name}
                {dex ? ` · ${dex}` : ""}
              </span>
            ) : null}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 border-t border-rule py-2.5">
          <dt className="text-ink-2">Liquidity floor</dt>
          <dd className={`text-right ${check.meetsFloor ? "text-safe" : "text-risk"}`}>
            {check.meetsFloor ? "Clears" : "Below"} {formatUsd(check.floorUsd)}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 border-t border-rule py-2.5">
          <dt className="text-ink-2">Pools checked</dt>
          <dd className="text-right">
            {check.poolCount} ({check.liquidPoolCount} above the floor)
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 border-t border-rule py-2.5">
          <dt className="text-ink-2">Price spread across pools</dt>
          <dd className="text-right">
            {check.priceSpreadPct === null ? (
              <span className="text-ink-3">One liquid pool</span>
            ) : (
              `${check.priceSpreadPct.toFixed(2)}%`
            )}
          </dd>
        </div>
      </dl>
      <p className="mt-2 text-label text-ink-3">
        {check.source === "coingecko" ? (
          <>
            Pool data from GeckoTerminal · <CoingeckoCredit />
          </>
        ) : (
          <>
            Pool data from{" "}
            <InkLink href="https://www.geckoterminal.com/solana/pools" external tone="muted">
              GeckoTerminal
            </InkLink>{" "}
            (CoinGecko API unavailable)
          </>
        )}
      </p>
    </div>
  );
}
