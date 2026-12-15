import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/agent/log", () => ({ recordAgentCall: vi.fn(async () => undefined) }));

import { GET, OPTIONS, POST } from "@/app/api/mcp/route";

const post = (body: string, headers: Record<string, string> = {}) =>
  POST(
    new Request("http://localhost:3000/api/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers },
      body,
    }),
  );

describe("POST /api/mcp (a mock agent client over HTTP)", () => {
  it("runs the initialize → initialized → tools/list handshake", async () => {
    const init = await post(
      JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {} } }),
    );
    expect(init.status).toBe(200);
    expect(init.headers.get("access-control-allow-origin")).toBe("*");
    expect(await init.json()).toMatchObject({ jsonrpc: "2.0", id: 1, result: { protocolVersion: "2025-06-18" } });

    const initialized = await post(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }));
    expect(initialized.status).toBe(202);

    const list = await post(JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }));
    expect(((await list.json()) as { result: { tools: unknown[] } }).result.tools).toHaveLength(5);
  });

  it("returns a JSON-RPC parse error for a body that is not JSON", async () => {
    const res = await post("{not json");
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ id: null, error: { code: -32700 } });
  });

  it("answers a batch in order and drops notifications from it", async () => {
    const res = await post(
      JSON.stringify([
        { jsonrpc: "2.0", id: "a", method: "ping" },
        { jsonrpc: "2.0", method: "notifications/initialized" },
        { jsonrpc: "2.0", id: "b", method: "nope" },
      ]),
    );
    const body = (await res.json()) as { id: string; error?: { code: number } }[];
    expect(body.map((r) => r.id)).toEqual(["a", "b"]);
    expect(body[1]!.error?.code).toBe(-32601);
  });

  it("refuses oversized bodies and oversized batches", async () => {
    expect((await post(" ".repeat(70_000))).status).toBe(413);
    const batch = Array.from({ length: 21 }, (_, i) => ({ jsonrpc: "2.0", id: i, method: "ping" }));
    expect((await post(JSON.stringify(batch))).status).toBe(400);
  });

  it("has no event stream (GET is 405) and answers CORS preflight", async () => {
    expect(GET().status).toBe(405);
    expect(OPTIONS().status).toBe(204);
  });
});
