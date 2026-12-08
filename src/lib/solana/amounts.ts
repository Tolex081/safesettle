import { USDC_AMOUNT_REGEX } from "@/types/invoice";
import { USDC_DECIMALS } from "./constants";

/**
 * Exact decimal-string → base-unit conversion (no floating point).
 * "19.99" with 6 decimals → 19_990_000n
 */
export function decimalToBaseUnits(amount: string, decimals: number): bigint {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(amount.trim());
  if (!match) throw new Error(`Invalid decimal amount: "${amount}"`);
  const whole = match[1] ?? "0";
  const fraction = match[2] ?? "";
  if (fraction.length > decimals) {
    throw new Error(`Amount "${amount}" has more than ${decimals} decimal places`);
  }
  return BigInt(whole + fraction.padEnd(decimals, "0"));
}

/** Exact base-unit → decimal-string conversion, trailing zeros trimmed. */
export function baseUnitsToDecimal(raw: bigint | string, decimals: number): string {
  const value = typeof raw === "string" ? BigInt(raw) : raw;
  if (value < 0n) throw new Error("Negative token amounts are not supported");
  const s = value.toString().padStart(decimals + 1, "0");
  const whole = s.slice(0, s.length - decimals);
  const fraction = s.slice(s.length - decimals).replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole;
}

export function usdcToBaseUnits(amountUsdc: string): bigint {
  if (!USDC_AMOUNT_REGEX.test(amountUsdc.trim())) {
    throw new Error(`Invalid USDC amount: "${amountUsdc}"`);
  }
  return decimalToBaseUnits(amountUsdc, USDC_DECIMALS);
}

export function baseUnitsToUsdc(raw: bigint | string): string {
  return baseUnitsToDecimal(raw, USDC_DECIMALS);
}

/** Lossy — for display only. */
export function baseUnitsToUiNumber(raw: bigint | string, decimals: number): number {
  return Number(baseUnitsToDecimal(raw, decimals));
}
