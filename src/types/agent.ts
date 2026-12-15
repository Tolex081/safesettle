import { z } from "zod";
import { IsoTimestampSchema } from "./common";
import { SafetyStatusSchema } from "./wallet";

/** The MCP tools SafeSettle exposes to AI agents. */
export const AGENT_TOOL_NAMES = [
  "audit_solana_token",
  "create_guarded_invoice",
  "pay_invoice_exact_out",
  "confirm_invoice_payment",
  "get_invoice_status",
] as const;
export const AgentToolNameSchema = z.enum(AGENT_TOOL_NAMES);
export type AgentToolName = z.infer<typeof AgentToolNameSchema>;

/**
 * ok: the tool did what was asked. rejected: a guardrail refused it (unsafe token, budget,
 * bad input). error: an upstream or server failure.
 */
export const AGENT_OUTCOMES = ["ok", "rejected", "error"] as const;
export const AgentOutcomeSchema = z.enum(AGENT_OUTCOMES);
export type AgentOutcome = z.infer<typeof AgentOutcomeSchema>;

/** One MCP tool call in the agent settlement audit log. No secrets, no full transactions. */
export const AgentLogEntrySchema = z.object({
  id: z.string().min(1).max(32),
  at: IsoTimestampSchema,
  tool: AgentToolNameSchema,
  outcome: AgentOutcomeSchema,
  /** One plain sentence: what happened or why it was refused. */
  summary: z.string().max(300),
  /** The agent's client, from its User-Agent header (sanitised, truncated). */
  client: z.string().max(80).nullable(),
  invoiceId: z.string().max(64).nullable(),
  mint: z.string().max(64).nullable(),
  /** Symbol of `mint` when known. */
  symbol: z.string().max(32).nullable(),
  amountUsdc: z.string().max(32).nullable(),
  safetyStatus: SafetyStatusSchema.nullable(),
  /** Transaction signature, for confirm calls. */
  signature: z.string().max(100).nullable(),
});
export type AgentLogEntry = z.infer<typeof AgentLogEntrySchema>;
