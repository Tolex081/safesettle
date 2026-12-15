import type { Metadata } from "next";
import { AgentActivityPanel } from "@/components/history/AgentActivityPanel";
import { HistoryPanel } from "@/components/history/HistoryPanel";

export const metadata: Metadata = { title: "History", robots: { index: false } };

/** The connected wallet's invoices and recent transactions, after it signs in, then agent activity. */
export default function ActivityPage() {
  return (
    <main className="flex w-full flex-1 flex-col">
      <div className="mx-auto w-full max-w-[1100px] flex-1 px-5 pt-10 pb-20 sm:px-10 md:pt-14">
        <h1 className="sign text-[clamp(2.25rem,4.5vw,3.25rem)] leading-[1]">History</h1>
        <p className="mt-4 max-w-[40rem] text-lede leading-[1.55] text-ink-2">
          The invoices you created and paid, and your wallet&apos;s recent transactions on Solana.
        </p>
        <div className="mt-10">
          <HistoryPanel />
        </div>
        <AgentActivityPanel />
      </div>
    </main>
  );
}
