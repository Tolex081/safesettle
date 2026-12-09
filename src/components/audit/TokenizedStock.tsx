"use client";

import { useEffect, useState } from "react";
import { usMarketSession, type UsMarketSession } from "@/lib/tokenized-stock";

/** A distinct plate for tokenized equities, beside (never instead of) the safety badge. */
export function TokenizedStockBadge({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-flex h-5 items-center rounded-[4px] border border-accent/45 px-1.5 text-tag font-bold tracking-[0.06em] whitespace-nowrap text-accent uppercase ${className}`}
    >
      Tokenized stock
    </span>
  );
}

/**
 * Why a tokenized stock's liquidity varies: it trades on Solana around the clock, but its
 * price follows a US exchange. The live session is read after mount, so the server render
 * and the first client render agree.
 */
export function TokenizedStockNote({
  symbols,
  context,
  className = "",
}: {
  symbols: readonly string[];
  context: "audit" | "pay" | "convert";
  className?: string;
}) {
  const [session, setSession] = useState<UsMarketSession | null>(null);
  useEffect(() => {
    const tick = () => setSession(usMarketSession());
    tick();
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, []);

  const action =
    context === "pay"
      ? "If the quote looks costly, pay with another token or wait for the US open."
      : context === "convert"
        ? "If the quote looks costly, sell a smaller amount or wait for the US open."
        : `Selling ${symbols.length > 1 ? "them" : "it"} outside US trading hours can cost more than the price shown.`;
  const many = symbols.length > 1;
  const names = many ? `${symbols.slice(0, -1).join(", ")} and ${symbols[symbols.length - 1]}` : (symbols[0] ?? "This token");

  return (
    <div className={`rounded-lg border border-accent/30 bg-accent/5 px-4 py-3 text-label leading-relaxed text-ink-2 ${className}`}>
      <p>
        <TokenizedStockBadge className="mr-2 align-[1px]" />
        <span className="font-semibold text-ink">{names}</span> {many ? "trade" : "trades"} on Solana around the clock, but{" "}
        {many ? "their prices follow" : "its price follows"} a US stock exchange. Nights, weekends and exchange holidays
        usually mean thinner pools and {many ? "prices that" : "a price that"} can jump at the next open.{" "}
        {session === "closed" ? (
          <span className="font-semibold text-ink">US markets are closed right now (regular hours: 9:30 to 16:00 New York time, weekdays).</span>
        ) : session === "open" ? (
          <span>US markets are in their regular session now.</span>
        ) : null}{" "}
        {action}
      </p>
    </div>
  );
}
