/**
 * Amounts written out in words, the way a cheque states them a second time.
 * Used next to headline figures only (portfolio total, invoice amount).
 */

const ONES = [
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
  "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen",
];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const SCALES: ReadonlyArray<[bigint, string]> = [
  [1_000_000_000_000n, "trillion"],
  [1_000_000_000n, "billion"],
  [1_000_000n, "million"],
  [1_000n, "thousand"],
];

const one = (n: number): string => ONES[n] ?? "";
const ten = (n: number): string => TENS[n] ?? "";

function underThousand(n: number): string {
  const parts: string[] = [];
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  if (hundreds) parts.push(`${one(hundreds)} hundred`);
  if (rest) {
    if (rest < 20) parts.push(one(rest));
    else parts.push(rest % 10 ? `${ten(Math.floor(rest / 10))}-${one(rest % 10)}` : ten(Math.floor(rest / 10)));
  }
  return parts.join(" ");
}

/** Whole number to words; null beyond the trillions. */
export function integerInWords(value: bigint): string | null {
  if (value < 0n) return null;
  if (value === 0n) return one(0);
  if (value >= 1_000_000_000_000_000n) return null;
  const parts: string[] = [];
  let rest = value;
  for (const [size, name] of SCALES) {
    if (rest >= size) {
      parts.push(`${underThousand(Number(rest / size))} ${name}`);
      rest %= size;
    }
  }
  if (rest > 0n) parts.push(underThousand(Number(rest)));
  return parts.join(" ");
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "Four thousand eight hundred twelve dollars and 37 cents". Null for negative or huge values. */
export function usdInWords(value: number | null | undefined): string | null {
  if (value === null || value === undefined || !Number.isFinite(value) || value < 0) return null;
  const cents = Math.round(value * 100);
  const dollars = integerInWords(BigInt(Math.floor(cents / 100)));
  if (dollars === null) return null;
  const rem = cents % 100;
  const unit = Math.floor(cents / 100) === 1 ? "dollar" : "dollars";
  return capitalise(`${dollars} ${unit} and ${rem} ${rem === 1 ? "cent" : "cents"}`);
}

/**
 * A decimal USDC string, cheque style: "25.5" -> "Twenty-five and 50/100 USDC".
 * Keeps every decimal the invoice carries (up to 6), so the words match the figures exactly.
 */
export function usdcInWords(amount: string): string | null {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(amount.trim());
  if (!match) return null;
  const whole = integerInWords(BigInt(match[1] ?? "0"));
  if (whole === null) return null;
  const frac = (match[2] ?? "").replace(/0+$/, "").padEnd(2, "0");
  const denominator = `1${"0".repeat(frac.length)}`;
  return capitalise(`${whole} and ${frac}/${denominator} USDC`);
}
