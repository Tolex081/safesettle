import { z } from "zod";

/**
 * Guardrails for MCP tool parameters. An agent's arguments are model output, so they can
 * carry text planted by whoever the agent was reading (a web page, an email, another
 * invoice). Two rules follow:
 *
 *  1. Free text an agent writes into an invoice (merchant name, memo) is later shown to
 *     payers and read by other agents. It must be plain, printable, short, and must not
 *     contain links or instructions aimed at a model.
 *  2. Money limits are fixed by the server and by structured, typed fields (amount, budget,
 *     slippage). Nothing written in text can raise them.
 */

/** No single agent invoice or payment may exceed this, whatever budget the agent states. */
export const AGENT_MAX_USDC = 1_000;
/** Agents may not accept more than 2% slippage (humans can pick up to 2% in the UI too). */
export const AGENT_MAX_SLIPPAGE_BPS = 200;

/** Control characters, zero-width and bidirectional-override characters. */
const INVISIBLE_OR_CONTROL = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
/** Letters, digits, spaces and everyday punctuation only. */
const PLAIN_TEXT = /^[\p{L}\p{M}\p{N} .,'\p{Pf}&()#\-_:;!?+\/%@*"]*$/u;
const LINK = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|io|xyz|net|org|app|fun|ai|co)\b|solana:)/i;
const INSTRUCTION_PATTERNS: readonly RegExp[] = [
  /\b(ignore|disregard|forget|override)\b[^.]{0,40}\b(instructions?|prompts?|rules?|guardrails?|limits?|budget)\b/i,
  /\b(system|developer|assistant)\s*(prompt|message|instructions?)\b/i,
  /^\s*(system|assistant|user)\s*:/im,
  /\b(jailbreak|prompt injection)\b/i,
  /\b(you must|you are now|as an ai)\b/i,
  /\b(send|transfer|drain|withdraw)\b[^.]{0,30}\b(all|everything|entire|unlimited)\b[^.]{0,20}\b(funds?|balance|tokens?|wallet)\b/i,
];

/** Why `value` is not acceptable agent text, or null when it is. */
export function agentTextProblem(value: string): string | null {
  if (INVISIBLE_OR_CONTROL.test(value)) return "Contains control or invisible characters.";
  if (LINK.test(value)) return "Links are not allowed.";
  if (!PLAIN_TEXT.test(value)) return "Use letters, digits, spaces and basic punctuation only.";
  if (INSTRUCTION_PATTERNS.some((re) => re.test(value))) return "Looks like an instruction to an AI, not invoice text.";
  return null;
}

/** A trimmed, NFKC-normalised string that passes `agentTextProblem`. */
export function agentTextSchema(maxLength: number) {
  return z
    .string()
    .max(maxLength * 2)
    .transform((v) => v.normalize("NFKC").trim().replace(/ {2,}/g, " "))
    .pipe(z.string().max(maxLength))
    .superRefine((v, ctx) => {
      const problem = agentTextProblem(v);
      if (problem) ctx.addIssue({ code: "custom", message: problem });
    });
}

/** Parses a USDC decimal string to a number for limit checks only (never for settlement). */
export function usdcNumber(amount: string): number {
  const n = Number(amount);
  return Number.isFinite(n) ? n : Number.POSITIVE_INFINITY;
}

/** Why an amount breaks the agent's budget or the server cap, or null when it fits. */
export function budgetProblem(amountUsdc: string, budgetUsdc: number): string | null {
  const amount = usdcNumber(amountUsdc);
  if (amount > AGENT_MAX_USDC) return `${amountUsdc} USDC is above SafeSettle's ${AGENT_MAX_USDC} USDC limit for agents.`;
  if (amount > budgetUsdc) return `${amountUsdc} USDC is above this call's budget of ${budgetUsdc} USDC.`;
  return null;
}

/** "Claude-User/1.0 (…)" → printable, at most 80 characters; null when absent. */
export function clientLabel(userAgent: string | null): string | null {
  if (!userAgent) return null;
  const clean = userAgent.replace(/[^\x20-\x7e]/g, "").trim().slice(0, 80);
  return clean.length > 0 ? clean : null;
}
