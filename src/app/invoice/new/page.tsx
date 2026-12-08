import type { Metadata } from "next";
import { CreateInvoiceForm } from "@/components/checkout/CreateInvoiceForm";

export const metadata: Metadata = { title: "Create invoice" };

export default function NewInvoicePage() {
  return (
    <main className="flex w-full flex-1 flex-col">
      <div className="mx-auto w-full max-w-[1312px] flex-1 px-5 sm:px-10">
        <CreateInvoiceForm
          intro={
            <>
              <h1 className="sign text-[clamp(2.25rem,4.5vw,3.25rem)] leading-[1]">
                Get paid in <span className="text-accent">USDC</span>
              </h1>
              <p className="mt-4 max-w-[36rem] text-lede leading-[1.55] text-ink-2">
                Create a payment link. Your client pays with any liquid token they hold, and the exact amount arrives in
                your wallet as USDC.
              </p>
            </>
          }
        />
      </div>
    </main>
  );
}
