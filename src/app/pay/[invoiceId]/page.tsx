import type { Metadata } from "next";
import { io } from "next/cache";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CheckoutPanel } from "@/components/checkout/CheckoutPanel";
import { solanaPayUrl } from "@/lib/checkout/solana-pay";
import { getInvoiceStore } from "@/lib/invoice";
import { InvoiceIdSchema } from "@/types/invoice";

type PayPageProps = PageProps<"/pay/[invoiceId]">;

export const metadata: Metadata = { title: "Pay invoice" };

function CheckoutSkeleton() {
  return (
    <div aria-label="Loading invoice" className="grid gap-y-6 lg:grid-cols-12 lg:gap-x-8">
      <div className="space-y-5 rounded-xl bg-paper-deep p-7 lg:col-span-5">
        <div className="hall-pulse h-5 w-40 rounded bg-paper-sunk" />
        <div className="hall-pulse h-16 w-64 rounded bg-paper-sunk" />
        <div className="hall-pulse h-4 w-full rounded bg-paper-sunk" />
        <div className="hall-pulse h-4 w-3/4 rounded bg-paper-sunk" />
      </div>
      <div className="space-y-3 rounded-xl border border-rule p-7 lg:col-span-7">
        {[0, 1, 2].map((i) => (
          <div key={i} className="hall-pulse h-14 w-full rounded-lg bg-paper-deep" />
        ))}
      </div>
    </div>
  );
}

/** Checkout: invoice details, token picker, live quote, sign and send. */
export default function PayPage({ params }: PayPageProps) {
  return (
    <main className="flex w-full flex-1 flex-col">
      <div className="mx-auto w-full max-w-[1312px] flex-1 px-5 pt-10 pb-20 sm:px-10 md:pt-14">
        <h1 className="sr-only">Pay invoice</h1>
        <Suspense fallback={<CheckoutSkeleton />}>
          <InvoiceCheckout params={params} />
        </Suspense>
      </div>
    </main>
  );
}

async function InvoiceCheckout({ params }: Pick<PayPageProps, "params">) {
  const { invoiceId } = await params;
  const parsed = InvoiceIdSchema.safeParse(invoiceId);
  if (!parsed.success) notFound();

  // Invoice status changes when paid: always read it fresh, never into the static shell.
  await io();
  const invoice = await getInvoiceStore().get(parsed.data);
  if (!invoice) notFound();

  return (
    <CheckoutPanel initialInvoice={invoice} solanaPayUrl={invoice.status === "PENDING" ? solanaPayUrl(invoice) : null} />
  );
}
