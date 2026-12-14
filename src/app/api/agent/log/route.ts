import { jsonError, jsonOk } from "@/lib/api/response";
import { getAgentLogStore } from "@/lib/agent/log";
import type { AgentLogEntry } from "@/types/agent";

const LIMIT = 50;

/**
 * GET /api/agent/log → ApiResponse<{ entries: AgentLogEntry[] }>
 * The latest MCP tool calls, newest first, for the /activity monitor. Public, so invoice
 * ids are shortened: the full id is a payment link and is not listed for anyone to open.
 */
export async function GET() {
  try {
    const entries = await getAgentLogStore().list(LIMIT);
    const shown: AgentLogEntry[] = entries.map((e) => ({
      ...e,
      invoiceId: e.invoiceId ? `${e.invoiceId.slice(0, 4)}…` : null,
    }));
    return jsonOk({ entries: shown }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("[agent-log] read failed", error);
    return jsonError("INTERNAL_ERROR", "Could not read the agent activity log.");
  }
}
