/**
 * Tokenized stocks (xStocks, Ondo Global Markets and the like): detection and the US
 * market session their prices follow. Shared by server (scoring) and client (badges).
 */

/** CoinGecko / GeckoTerminal category names and ids for equities. */
const STOCK_CATEGORY = /stock|equit/i;
/** Names such as "Tesla xStock" or "Circle (Ondo Tokenized)". */
const STOCK_NAME = /\bxstocks?\b|tokenized stock|\(ondo tokenized\)/i;
/**
 * Tickers such as TSLAx, NVDAx or CRCLon: an upper-case ticker and a lower-case issuer
 * suffix. Only trusted on Token-2022 mints, where these issuers deploy, to keep meme
 * tickers that happen to end in "x" from matching.
 */
const STOCK_SYMBOL = /^[A-Z][A-Z.]{0,5}(x|on)$/;

export interface TokenizedStockSignals {
  name: string | null | undefined;
  symbol: string | null | undefined;
  tokenProgram?: "spl-token" | "token-2022" | null;
  /** CoinGecko categories and GeckoTerminal category ids, when the token info was fetched. */
  categories?: readonly string[] | null;
}

export function isTokenizedStock({ name, symbol, tokenProgram, categories }: TokenizedStockSignals): boolean {
  if (categories?.some((c) => STOCK_CATEGORY.test(c))) return true;
  if (name && STOCK_NAME.test(name)) return true;
  return tokenProgram === "token-2022" && !!symbol && STOCK_SYMBOL.test(symbol.trim());
}

export type UsMarketSession = "open" | "closed";

const NY_PARTS = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/**
 * Whether US exchanges are in their regular session (Mon to Fri, 9:30 to 16:00 New York
 * time). Exchange holidays are not known here, so a holiday reads as "open".
 */
export function usMarketSession(now: Date = new Date()): UsMarketSession {
  const parts = Object.fromEntries(NY_PARTS.formatToParts(now).map((p) => [p.type, p.value]));
  if (parts.weekday === "Sat" || parts.weekday === "Sun") return "closed";
  const minutes = Number(parts.hour) * 60 + Number(parts.minute);
  return minutes >= 9 * 60 + 30 && minutes < 16 * 60 ? "open" : "closed";
}
