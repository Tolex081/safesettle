import "server-only";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { getSharedRedisCommand, type RedisCommand } from "@/lib/invoice/redis-store";
import { AgentLogEntrySchema, type AgentLogEntry } from "@/types/agent";

/**
 * The agent settlement audit log: one entry per MCP tool call, newest first, kept to the
 * last MAX_ENTRIES. Redis when configured (shared across serverless instances), otherwise
 * a JSON file under .data/ locally, or memory on a host without either. Writing a log entry
 * never fails the tool call it records.
 */

const MAX_ENTRIES = 200;
const REDIS_KEY = "safesettle:agent-log";

export interface AgentLogStore {
  append(entry: AgentLogEntry): Promise<void>;
  list(limit: number): Promise<AgentLogEntry[]>;
}

function parseEntries(values: unknown[]): AgentLogEntry[] {
  return values.flatMap((v) => {
    try {
      const parsed = AgentLogEntrySchema.safeParse(typeof v === "string" ? JSON.parse(v) : v);
      return parsed.success ? [parsed.data] : [];
    } catch {
      return [];
    }
  });
}

class RedisAgentLogStore implements AgentLogStore {
  constructor(private readonly redis: RedisCommand) {}
  async append(entry: AgentLogEntry) {
    await this.redis(["LPUSH", REDIS_KEY, JSON.stringify(entry)]);
    await this.redis(["LTRIM", REDIS_KEY, "0", String(MAX_ENTRIES - 1)]);
  }
  async list(limit: number) {
    const raw = await this.redis(["LRANGE", REDIS_KEY, "0", String(Math.min(limit, MAX_ENTRIES) - 1)]);
    return Array.isArray(raw) ? parseEntries(raw) : [];
  }
}

class FileAgentLogStore implements AgentLogStore {
  private chain: Promise<unknown> = Promise.resolve();
  constructor(private readonly file: string) {}

  private async read(): Promise<AgentLogEntry[]> {
    try {
      const data: unknown = JSON.parse(await readFile(this.file, "utf8"));
      return Array.isArray(data) ? parseEntries(data) : [];
    } catch {
      return [];
    }
  }
  append(entry: AgentLogEntry) {
    // Serialised, and written via a temp file, so concurrent calls never lose or tear entries.
    const next = this.chain.then(async () => {
      const entries = [entry, ...(await this.read())].slice(0, MAX_ENTRIES);
      await mkdir(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.${randomBytes(4).toString("hex")}.tmp`;
      await writeFile(tmp, JSON.stringify(entries), "utf8");
      await rename(tmp, this.file);
    });
    this.chain = next.catch(() => undefined);
    return next;
  }
  async list(limit: number) {
    await this.chain;
    return (await this.read()).slice(0, limit);
  }
}

class MemoryAgentLogStore implements AgentLogStore {
  private entries: AgentLogEntry[] = [];
  async append(entry: AgentLogEntry) {
    this.entries = [entry, ...this.entries].slice(0, MAX_ENTRIES);
  }
  async list(limit: number) {
    return this.entries.slice(0, limit);
  }
}

const globalForLog = globalThis as typeof globalThis & { __safesettleAgentLog?: AgentLogStore };

export function getAgentLogStore(): AgentLogStore {
  if (!globalForLog.__safesettleAgentLog) {
    const redis = getSharedRedisCommand();
    globalForLog.__safesettleAgentLog = redis
      ? new RedisAgentLogStore(redis)
      : process.env.VERCEL
        ? new MemoryAgentLogStore()
        : new FileAgentLogStore(path.join(process.cwd(), ".data", "agent-log.json"));
  }
  return globalForLog.__safesettleAgentLog;
}

export function newAgentLogId(): string {
  return randomBytes(6).toString("base64url");
}

/** Records one tool call; a storage failure is logged, never thrown. */
export async function recordAgentCall(entry: Omit<AgentLogEntry, "id" | "at">): Promise<void> {
  try {
    await getAgentLogStore().append({ id: newAgentLogId(), at: new Date().toISOString(), ...entry });
  } catch (error) {
    console.warn("[agent-log] could not record tool call", error instanceof Error ? error.message : error);
  }
}
