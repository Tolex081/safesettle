import type { Metadata } from "next";
import { PosTerminal } from "@/components/pos/PosTerminal";

export const metadata: Metadata = {
  title: "Point of sale",
  description: "Take in-store payments in any Solana token. The merchant receives exact USDC.",
};

export default function PosPage() {
  return (
    <main className="flex w-full flex-1 flex-col">
      <div className="mx-auto w-full max-w-[1100px] flex-1 px-5 pt-8 pb-16 sm:px-10 md:pt-12">
        <h1 className="sign text-center text-[clamp(2rem,4vw,2.75rem)] leading-[1]">Point of sale</h1>
        <p className="mx-auto mt-3 max-w-[34rem] text-center text-small leading-[1.55] text-ink-2">
          Key in the price and let the customer scan. They pay with any liquid Solana token; you receive exact USDC.
        </p>
        <PosTerminal />
      </div>
    </main>
  );
}
