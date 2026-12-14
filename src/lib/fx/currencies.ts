/**
 * Currencies a merchant can price an invoice in. Settlement is always USDC on Solana: a
 * price in another currency is converted to an exact USDC amount once, when the invoice is
 * created, and that USDC amount is what the payment must deliver. Shared by server and client.
 */

export const DISPLAY_CURRENCIES = ["USD", "EUR", "GBP", "NGN", "KES", "ZAR", "GHS"] as const;
export type DisplayCurrency = (typeof DISPLAY_CURRENCIES)[number];

/** The pricing options on the invoice form: USDC itself, then the display currencies. */
export const PRICING_CURRENCIES = ["USDC", ...DISPLAY_CURRENCIES] as const;
export type PricingCurrency = (typeof PRICING_CURRENCIES)[number];

export interface CurrencyInfo {
  name: string;
  region: "global" | "africa";
  /**
   * Units of the currency per 1 USDC, used only when CoinGecko cannot be reached.
   * Approximate mid rates from CoinGecko on 14 Dec 2026; the UI flags a fallback rate.
   */
  fallbackPerUsdc: number;
}

export const CURRENCY_INFO: Record<DisplayCurrency, CurrencyInfo> = {
  USD: { name: "US dollar", region: "global", fallbackPerUsdc: 1 },
  EUR: { name: "Euro", region: "global", fallbackPerUsdc: 0.93 },
  GBP: { name: "British pound", region: "global", fallbackPerUsdc: 0.777 },
  NGN: { name: "Nigerian naira", region: "africa", fallbackPerUsdc: 1376 },
  KES: { name: "Kenyan shilling", region: "africa", fallbackPerUsdc: 130.1 },
  ZAR: { name: "South African rand", region: "africa", fallbackPerUsdc: 17.62 },
  GHS: { name: "Ghanaian cedi", region: "africa", fallbackPerUsdc: 11.92 },
};

export function isDisplayCurrency(value: string): value is DisplayCurrency {
  return (DISPLAY_CURRENCIES as readonly string[]).includes(value);
}

/** A price in a display currency: up to 12 whole digits and 2 decimals, above zero. */
export const FIAT_AMOUNT_REGEX = /^(0|[1-9]\d{0,11})(\.\d{1,2})?$/;

export function isFiatAmount(value: string): boolean {
  return FIAT_AMOUNT_REGEX.test(value) && /[1-9]/.test(value);
}

/**
 * The USDC owed for a price: amount ÷ (units per USDC), rounded up to the cent so the
 * merchant never receives less than the price. The small epsilon keeps float noise
 * (0.07 × 100 = 7.000000000000001) from adding a cent.
 */
export function usdcForPrice(amount: string, perUsdc: number): string {
  if (!isFiatAmount(amount) || !(perUsdc > 0)) throw new Error("Invalid price or rate");
  const cents = Math.max(1, Math.ceil((Number(amount) / perUsdc) * 100 - 1e-9));
  return (cents / 100).toFixed(2);
}

const formatters = new Map<DisplayCurrency, Intl.NumberFormat>();

/** "₦15,000.00", "GH₵120.00", "KES 3,000.00". */
export function formatFiat(amount: string | number, currency: DisplayCurrency): string {
  let format = formatters.get(currency);
  if (!format) {
    format = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      currencyDisplay: "narrowSymbol",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    formatters.set(currency, format);
  }
  return format.format(Number(amount));
}

/** "1 USDC = ₦1,376.45": rates under 10 keep four decimals so EUR and GBP stay readable. */
export function formatRate(perUsdc: number, currency: DisplayCurrency): string {
  const digits = perUsdc < 10 ? 4 : 2;
  const figure = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(perUsdc);
  return `1 USDC = ${figure}`;
}
