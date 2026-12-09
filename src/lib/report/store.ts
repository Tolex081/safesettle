import "server-only";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { getSharedRedisCommand } from "@/lib/invoice/redis-store";
import { ReportIdSchema, ReportSnapshotSchema, type ReportSnapshot } from "@/types/report";
import type { WalletAuditReport } from "@/types/wallet";
import { buildReportSnapshot } from "./grade";

/** Shared cards expire after 30 days; the audit itself can always be re-run. */
const REPORT_TTL_SECONDS = 30 * 24 * 60 * 60;
/** Saving must never hold up the audit response for long. */
const SAVE_TIMEOUT_MS = 3_000;

const key = (id: string) => `safesettle:report:${id}`;
const localDir = () => path.join(process.cwd(), ".data", "reports");

/** Redis when configured; local JSON files in development; nothing on a serverless host without Redis. */
function backend(): "redis" | "file" | null {
  if (getSharedRedisCommand()) return "redis";
  return process.env.VERCEL ? null : "file";
}

async function write(snapshot: ReportSnapshot): Promise<void> {
  const json = JSON.stringify(ReportSnapshotSchema.parse(snapshot));
  const redis = getSharedRedisCommand();
  if (redis) {
    await redis(["SET", key(snapshot.id), json, "EX", String(REPORT_TTL_SECONDS)]);
    return;
  }
  await mkdir(localDir(), { recursive: true });
  const file = path.join(localDir(), `${snapshot.id}.json`);
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, json, "utf8");
  await rename(tmp, file);
}

/**
 * Saves the shareable card for a finished audit and returns its id, or null when no
 * store is available or saving fails. Failure only hides the share buttons.
 */
export async function saveReportSnapshot(report: WalletAuditReport): Promise<string | null> {
  if (!backend()) return null;
  const id = randomBytes(12).toString("base64url");
  try {
    await Promise.race([
      write(buildReportSnapshot(report, id)),
      new Promise((_, reject) => setTimeout(() => reject(new Error("timed out")), SAVE_TIMEOUT_MS)),
    ]);
    return id;
  } catch (error) {
    console.warn("[report] could not save the report card", error instanceof Error ? error.message : error);
    return null;
  }
}

export async function getReportSnapshot(id: string): Promise<ReportSnapshot | null> {
  if (!ReportIdSchema.safeParse(id).success) return null;
  let raw: unknown;
  const redis = getSharedRedisCommand();
  if (redis) {
    raw = await redis(["GET", key(id)]);
  } else if (backend() === "file") {
    raw = await readFile(path.join(localDir(), `${id}.json`), "utf8").catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
  } else {
    return null;
  }
  if (typeof raw !== "string") return null;
  const parsed = ReportSnapshotSchema.safeParse(JSON.parse(raw));
  return parsed.success ? parsed.data : null;
}
