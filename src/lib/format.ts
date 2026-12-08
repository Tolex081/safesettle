/** Display formatting shared by server (rule-based copy) and client (UI). */

const usdCompact = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 2,
});

const usdStandard = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
});

/** Typographic minus (U+2212) in place of the hyphen-minus Intl emits. */
function trueMinus(text: string): string {
  return text.replace(/^-/, "−");
}

/** "$1,234.56", or "$12.3M" from one million up. Negative values keep their sign. */
export function formatUsd(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return trueMinus(Math.abs(value) >= 1_000_000 ? usdCompact.format(value) : usdStandard.format(value));
}

const usdShort = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/** Pool sizes: "$21.4K", "$98.0K", "$412.0M"; whole dollars below a thousand. */
export function formatUsdShort(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  if (Math.abs(value) < 1_000) return trueMinus(`$${Math.round(value).toLocaleString("en-US")}`);
  return trueMinus(usdShort.format(value));
}

/**
 * An invoice's decimal USDC string, cheque form: "1250.5" -> "1,250.50".
 * String-based so no float rounding touches the amount; keeps up to the 6 decimals USDC allows.
 */
export function formatUsdcAmount(amount: string): string {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(amount.trim());
  if (!match) return amount;
  const whole = (match[1] ?? "0").replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const frac = (match[2] ?? "").replace(/0+$/, "").padEnd(2, "0");
  return `${whole}.${frac}`;
}

/** Unit prices: keeps significant digits for sub-cent long-tail tokens. */
export function formatUsdPrice(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  if (value === 0) return "$0";
  const abs = Math.abs(value);
  if (abs >= 1) return formatUsd(value);
  return `$${value.toPrecision(4).replace(/\.?0+$/, "")}`;
}

/** "+12.3%" / "-4.5%". */
export function formatPct(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined) return "—";
  const sign = value > 0 ? "+" : "";
  return trueMinus(`${sign}${value.toFixed(digits)}%`);
}

/** Token amounts: compact above a million, up to 4 decimals below. */
export function formatTokenAmount(value: number): string {
  if (Math.abs(value) >= 1_000_000) {
    return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(value);
  }
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: value < 1 ? 6 : 4 }).format(value);
}
