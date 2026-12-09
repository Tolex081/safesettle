import type { Metadata } from "next";
import { io } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { InvoiceSummary } from "@/components/checkout/InvoiceSummary";
import { PaymentReceiptView } from "@/components/checkout/PaymentReceiptView";
import { getInvoiceStore } from "@/lib/invoice";
import { getSolanaNetwork } from "@/lib/solana/connection";
import { InvoiceIdSchema } from "@/types/invoice";

type ReceiptPageProps = PageProps<"/receipt/[invoiceId]">;

export const metadata: Metadata = { title: "Verified Safe Receipt", robots: { index: false } };

/** A paid invoice's receipt on its own page: shareable with an accountant, printable. */
export default function ReceiptPage({ params }: ReceiptPageProps) {
  return (
    <main className="flex w-full flex-1 flex-col">
      <div className="mx-auto w-full max-w-[1312px] flex-1 px-5 pt-10 pb-20 sm:px-10 md:pt-14">
        <h1 className="sign mb-8 text-heading leading-tight">Verified Safe Receipt</h1>
        <Suspense fallback={<div aria-label="Loading receipt" className="hall-pulse h-96 rounded-xl bg-paper-deep" />}>
          <Receipt params={params} />
        </Suspense>
      </div>
    </main>
  );
}

async function Receipt({ params }: Pick<ReceiptPageProps, "params">) {
  const { invoiceId } = await params;
  const parsed = InvoiceIdSchema.safeParse(invoiceId);
  if (!parsed.success) notFound();

  await io();
  const invoice = await getInvoiceStore().get(parsed.data);
  if (!invoice) notFound();
  // No receipt before payment: send the visitor to pay instead.
  if (invoice.status !== "PAID") redirect(`/pay/${invoice.id}`);

  const network = getSolanaNetwork();
  return (
    <div className="grid gap-y-6 lg:grid-cols-12 lg:gap-x-8 print:block">
      <div className="lg:col-span-5">
        <InvoiceSummary invoice={invoice} network={network} />
      </div>
      <div className="rounded-xl border border-rule p-6 md:p-8 lg:col-span-7 lg:self-start print:mt-6">
        <PaymentReceiptView invoice={invoice} network={network} standalone />
      </div>
    </div>
  );
}
