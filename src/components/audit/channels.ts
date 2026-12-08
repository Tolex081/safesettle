import type { SafetyStatus } from "@/types/wallet";

export type Channel = {
  status: SafetyStatus;
  label: string;
  body: string;
  /** Solid sign fill plus the text printed on it. */
  plate: string;
  /** State ink for text on white or hall grey. */
  text: string;
};

const SAFE: Channel = {
  status: "SAFE",
  label: "Safe",
  body: "Deep liquidity and distributed holders. Fine to spend at checkout.",
  plate: "bg-plate-safe text-on-plate-safe",
  text: "text-safe",
};

const HIGH_SLIPPAGE: Channel = {
  status: "HIGH_SLIPPAGE",
  label: "High slippage",
  body: "Spendable, but you confirm a worse effective price before paying.",
  plate: "bg-plate-caution text-on-plate-caution",
  text: "text-caution",
};

const RISKY_ILLIQUID: Channel = {
  status: "RISKY_ILLIQUID",
  label: "Risky / illiquid",
  body: "Thin or unknown liquidity, or extreme holder concentration. Blocked at checkout.",
  plate: "bg-plate-risk text-on-plate-risk",
  text: "text-risk",
};

const BY_STATUS: Record<SafetyStatus, Channel> = { SAFE, HIGH_SLIPPAGE, RISKY_ILLIQUID };

/**
 * The three customs channels a token can stand in, in the order a visitor meets them.
 * Copy here is the product's own spendability key; the plate classes are the only place
 * channel colours are used.
 */
export const CHANNELS: readonly Channel[] = [SAFE, HIGH_SLIPPAGE, RISKY_ILLIQUID];

export function channelOf(status: SafetyStatus): Channel {
  return BY_STATUS[status];
}
