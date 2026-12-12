"use client";

import { useEffect, useRef } from "react";
import { callApi } from "@/lib/api/client";
import type { ConfirmPaymentResult, PaymentInvoice } from "@/types/invoice";

/** How often an open, unpaid invoice asks the server whether a payment has landed. */
const WATCH_INTERVAL_MS = 5_000;
const FIRST_CHECK_MS = 1_500;

/**
 * Watches an unpaid invoice for a payment made anywhere: a scanned Solana Pay QR code, the
 * checkout opened on a phone, or another browser. The server looks the payment up on
 * Solana and settles it, so this page turns Paid on its own. Polls only while the tab is
 * visible, and checks at once when it comes back into view.
 */
export function useInvoiceWatch(invoiceId: string, enabled: boolean, onPaid: (invoice: PaymentInvoice) => void): void {
  const onPaidRef = useRef(onPaid);
  useEffect(() => {
    onPaidRef.current = onPaid;
  }, [onPaid]);

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let running = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();

    const schedule = (ms: number) => {
      clearTimeout(timer);
      if (!stopped) timer = setTimeout(() => void tick(), ms);
    };
    const tick = async () => {
      if (stopped || running) return;
      if (document.visibilityState !== "visible") return schedule(WATCH_INTERVAL_MS);
      running = true;
      try {
        const res = await callApi<ConfirmPaymentResult>("/api/invoice/detect", {
          json: { invoiceId },
          signal: controller.signal,
        });
        if (stopped) return;
        if (res.ok && res.data.state === "PAID") {
          stopped = true;
          onPaidRef.current(res.data.invoice);
          return;
        }
      } catch {
        return; // aborted: the page moved on
      } finally {
        running = false;
      }
      schedule(WATCH_INTERVAL_MS);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") schedule(0);
    };

    schedule(FIRST_CHECK_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      controller.abort();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled, invoiceId]);
}
