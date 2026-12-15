import { clientLabel } from "@/lib/agent/guards";
import { handleMcpMessage, JSONRPC_ERRORS, rpcError, type JsonRpcResponse } from "@/lib/mcp/server";

/**
 * POST /api/mcp: SafeSettle's Model Context Protocol endpoint (Streamable HTTP, stateless,
 * JSON responses). Add it to an MCP client as a remote server at <origin>/api/mcp.
 */

const MAX_BODY_BYTES = 64 * 1024;
const MAX_BATCH = 20;

const CORS_HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "content-type, accept, mcp-protocol-version, mcp-session-id",
  "access-control-expose-headers": "mcp-protocol-version",
} as const;

function json(body: JsonRpcResponse | JsonRpcResponse[], status = 200) {
  return Response.json(body, { status, headers: { ...CORS_HEADERS, "cache-control": "no-store" } });
}

/** The public origin, as the client reached it (for payment links in tool results). */
function originOf(request: Request): string {
  const url = new URL(request.url);
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? url.host;
  const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  return `${proto}://${host}`;
}

export async function POST(request: Request) {
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) {
    return json(rpcError(null, JSONRPC_ERRORS.invalidRequest, "Request body too large."), 413);
  }
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return json(rpcError(null, JSONRPC_ERRORS.parse, "Parse error: body must be JSON."), 400);
  }

  const ctx = { origin: originOf(request), client: clientLabel(request.headers.get("user-agent")) };

  if (Array.isArray(body)) {
    if (body.length === 0 || body.length > MAX_BATCH) {
      return json(rpcError(null, JSONRPC_ERRORS.invalidRequest, `A batch must hold 1 to ${MAX_BATCH} messages.`), 400);
    }
    const responses: JsonRpcResponse[] = [];
    for (const message of body) {
      const response = await handleMcpMessage(message, ctx);
      if (response) responses.push(response);
    }
    return responses.length > 0 ? json(responses) : new Response(null, { status: 202, headers: CORS_HEADERS });
  }

  const response = await handleMcpMessage(body, ctx);
  return response ? json(response) : new Response(null, { status: 202, headers: CORS_HEADERS });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

/** No server-initiated stream: this server only answers requests. */
export function GET() {
  return new Response("SafeSettle MCP endpoint. POST JSON-RPC 2.0 messages here.", {
    status: 405,
    headers: { ...CORS_HEADERS, allow: "POST, OPTIONS" },
  });
}
