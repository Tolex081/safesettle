import "server-only";
import { mkdir, open, readdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { InvoiceIdSchema, PaymentInvoiceSchema, type PaymentInvoice, type PaymentReceipt } from "@/types/invoice";
import { InvoiceConflictError, type DeleteInvoiceOutcome, type InvoiceStore, type WalletInvoices } from "./store";

/**
 * One JSON file per invoice under `<project>/.data/invoices/` (gitignored).
 *
 * Why: zero setup for a hackathon demo, human-readable, and survives dev-server
 * restarts. Writes go to a temp file then `rename`, so a crash never leaves a
 * half-written invoice. A per-id promise chain serialises read-modify-write within
 * this process.
 *
 * Limits: single-process only (no cross-instance locking), and serverless hosts
 * (Vercel) have an ephemeral filesystem. Swap in a database-backed `InvoiceStore`
 * for production.
 */
export class FileInvoiceStore implements InvoiceStore {
  private readonly locks = new Map<string, Promise<unknown>>();

  constructor(private readonly dir: string) {}

  private fileFor(id: string): string {
    // Ids are validated to [A-Za-z0-9_-], so they cannot escape the directory.
    return path.join(this.dir, `${InvoiceIdSchema.parse(id)}.json`);
  }

  private withLock<T>(id: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.locks.get(id) ?? Promise.resolve();
    const run = prev.then(fn, fn);
    const settled = run.catch(() => undefined);
    this.locks.set(id, settled);
    void settled.then(() => {
      if (this.locks.get(id) === settled) this.locks.delete(id);
    });
    return run;
  }

  private async write(invoice: PaymentInvoice): Promise<void> {
    const file = this.fileFor(invoice.id);
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(tmp, `${JSON.stringify(invoice, null, 2)}\n`, "utf8");
    await rename(tmp, file);
  }

  async create(invoice: PaymentInvoice): Promise<void> {
    const valid = PaymentInvoiceSchema.parse(invoice);
    await mkdir(this.dir, { recursive: true });
    await this.withLock(valid.id, async () => {
      // "wx" fails if the file exists: an atomic existence check.
      const handle = await open(this.fileFor(valid.id), "wx").catch((error: NodeJS.ErrnoException) => {
        if (error.code === "EEXIST") throw new InvoiceConflictError(`Invoice ${valid.id} already exists`);
        throw error;
      });
      await handle.close();
      await this.write(valid);
    });
  }

  async get(id: string): Promise<PaymentInvoice | null> {
    if (!InvoiceIdSchema.safeParse(id).success) return null;
    let raw: string;
    try {
      raw = await readFile(this.fileFor(id), "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
    // An empty file means `create` is mid-flight; treat as not found yet.
    if (raw.trim() === "") return null;
    return PaymentInvoiceSchema.parse(JSON.parse(raw));
  }

  markPaid(id: string, settlementSignature: string, receipt: PaymentReceipt | null): Promise<PaymentInvoice | null> {
    return this.withLock(id, async () => {
      const current = await this.get(id);
      if (!current || current.status === "PAID") return current;
      const paid = PaymentInvoiceSchema.parse({ ...current, status: "PAID", settlementSignature, receipt });
      await this.write(paid);
      return paid;
    });
  }

  deletePending(id: string, merchantWallet: string): Promise<DeleteInvoiceOutcome> {
    if (!InvoiceIdSchema.safeParse(id).success) return Promise.resolve("not-found");
    // Under the same lock as markPaid, so a payment being settled cannot race the delete.
    return this.withLock(id, async () => {
      const current = await this.get(id);
      if (!current) return "not-found";
      if (current.merchantWallet !== merchantWallet) return "not-owner";
      if (current.status === "PAID") return "paid";
      await unlink(this.fileFor(id));
      return "deleted";
    });
  }

  /** One file per claimed signature under `claims/`; "wx" makes the first claim win. */
  async claimSignature(signature: string, invoiceId: string): Promise<string> {
    if (!/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(signature)) throw new Error("Not a transaction signature");
    const dir = path.join(this.dir, "claims");
    const file = path.join(dir, `${signature}.txt`);
    await mkdir(dir, { recursive: true });
    try {
      await writeFile(file, InvoiceIdSchema.parse(invoiceId), { encoding: "utf8", flag: "wx" });
      return invoiceId;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      return (await readFile(file, "utf8")).trim();
    }
  }

  /** Reads every invoice: fine for the local development store, which holds a handful. */
  async listByWallet(wallet: string, limit: number): Promise<WalletInvoices> {
    const files = await readdir(this.dir).catch(() => [] as string[]);
    const all: PaymentInvoice[] = [];
    for (const file of files) {
      if (!file.endsWith(".json")) continue;
      const invoice = await this.get(file.slice(0, -".json".length)).catch(() => null);
      if (invoice) all.push(invoice);
    }
    const newest = (a: PaymentInvoice, b: PaymentInvoice) => b.createdAt.localeCompare(a.createdAt);
    return {
      created: all.filter((i) => i.merchantWallet === wallet).sort(newest).slice(0, limit),
      paid: all.filter((i) => i.receipt?.payerWallet === wallet).sort(newest).slice(0, limit),
    };
  }
}
