import { formatTokenAmount, formatUsd, formatUsdShort } from "@/lib/format";
import { shortenAddress } from "@/lib/solana/address";
import type { TokenHolding } from "@/types/wallet";
import { CHANNELS } from "./channels";
import { ChannelShape } from "./SafetyBadge";
import { TokenizedStockBadge } from "./TokenizedStock";
import { VerifiedTokenBadge } from "./VerifiedToken";
import { TokenLogo } from "./TokenLogo";

/** Each lane shows its largest holdings; the full list lives in the Holdings table. */
const LANE_ROWS = 6;

type LaneState = { phase: "idle" } | { phase: "loading" } | { phase: "done"; holdings: readonly TokenHolding[] };

function LaneRow({ h }: { h: TokenHolding }) {
  return (
    <li data-rise="" className="border-t border-rule px-5 py-3.5 first:border-t-0">
      <div className="flex items-center gap-3">
        <TokenLogo src={h.logoUrl} symbol={h.symbol} size={30} />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-ui font-semibold text-ink">
            <span className="truncate">{h.symbol}</span>
            {h.isTokenizedStock ? (
              <TokenizedStockBadge />
            ) : null}
            {h.verifiedKind ? <VerifiedTokenBadge kind={h.verifiedKind} /> : null}
          </p>
          <p className="figures truncate text-caption text-ink-3">
            {formatTokenAmount(h.balanceUi)} · <span className="font-mono">{shortenAddress(h.mint)}</span>
          </p>
        </div>
        <p className="figures shrink-0 text-ui font-semibold text-ink">{formatUsd(h.valueUsd)}</p>
      </div>
      {h.safetyReasons[0] ? (
        <p className="mt-1.5 pl-[42px] text-caption leading-snug text-ink-2">{h.safetyReasons[0]}</p>
      ) : null}
    </li>
  );
}

/**
 * The audit's signature: three customs channels side by side. Before an audit they are the
 * spendability key; while it runs they hold their place; after it, every token stands in
 * the channel it clears through. The lanes never move between states.
 */
export function ChannelLanes({ state }: { state: LaneState }) {
  return (
    <section aria-labelledby="channels-heading">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
        <h2 id="channels-heading" className="sign text-heading-sm leading-tight">
          How spendability reads
        </h2>
        <p className="max-w-[52ch] text-small leading-relaxed text-ink-2">
          Every token in the report is marked by how easily it can actually be sold or spent.
        </p>
      </div>

      <div className="mt-5 grid gap-4 md:grid-cols-3 md:gap-5">
        {CHANNELS.map((c) => {
          const rows =
            state.phase === "done"
              ? [...state.holdings]
                  .filter((h) => h.safetyStatus === c.status)
                  .sort((a, b) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0))
              : [];
          const total = rows.reduce((sum, h) => sum + (h.valueUsd ?? 0), 0);
          return (
            <article
              key={c.status}
              aria-label={c.label}
              className="flex flex-col overflow-hidden rounded-lg border border-rule bg-paper"
            >
              <header className={`flex h-12 items-center justify-between gap-3 px-5 ${c.plate}`}>
                <h3 className="sign-caps flex items-center gap-2.5 text-small">
                  <ChannelShape status={c.status} size={11} />
                  {c.label}
                </h3>
                {state.phase === "done" ? (
                  <p className="figures text-small font-semibold">
                    {rows.length} · {formatUsdShort(total)}
                  </p>
                ) : null}
              </header>
              <p className="border-b border-rule bg-paper-deep px-5 py-3 text-small leading-relaxed text-ink-2">
                {c.body}
              </p>

              {state.phase === "idle" ? (
                <p className="px-5 py-5 text-small text-ink-3">Audit a wallet to see which tokens stand here.</p>
              ) : null}

              {state.phase === "loading" ? (
                <div aria-hidden className="space-y-3 px-5 py-4">
                  {[0, 1].map((i) => (
                    <div key={i} className="flex items-center gap-3">
                      <div className="hall-pulse size-[30px] rounded-full bg-paper-sunk" />
                      <div className="hall-pulse h-3 flex-1 rounded bg-paper-sunk" />
                      <div className="hall-pulse h-3 w-14 rounded bg-paper-sunk" />
                    </div>
                  ))}
                </div>
              ) : null}

              {state.phase === "done" ? (
                rows.length > 0 ? (
                  <>
                    <ul>
                      {rows.slice(0, LANE_ROWS).map((h, i) => (
                        <LaneRow key={`${h.mint}:${i}`} h={h} />
                      ))}
                    </ul>
                    {rows.length > LANE_ROWS ? (
                      <a
                        href="#holdings-heading"
                        className="mt-auto flex h-11 items-center justify-between border-t border-rule px-5 text-small font-semibold text-ink-2 transition-colors duration-300 hover:bg-paper-deep hover:text-ink"
                      >
                        <span className="figures">{rows.length - LANE_ROWS} more</span>
                        <span>See all in Holdings</span>
                      </a>
                    ) : null}
                  </>
                ) : (
                  <p className="px-5 py-5 text-small text-ink-3">No tokens in this channel.</p>
                )
              ) : null}
            </article>
          );
        })}
      </div>
    </section>
  );
}
