"use client";

import { useEffect } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Warning } from "@/components/ui/Icon";

/**
 * Fallback for an unexpected error while rendering a page (for example the invoice store
 * being unreachable when /pay/[invoiceId] loads). Keeps the navbar and offers a retry.
 */
export default function RouteError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex w-full flex-1 flex-col">
      <div className="mx-auto w-full max-w-[1312px] flex-1 px-5 pt-14 pb-20 sm:px-10">
        <div role="alert" className="max-w-[40rem] rounded-xl border border-rule p-6 md:p-8">
          <p className="flex items-center gap-2 text-title font-bold text-risk">
            <Warning size={18} />
            Something went wrong
          </p>
          <p className="mt-3 text-ui leading-relaxed text-ink-2">
            This page could not load. No payment was made. Try again, or go back to the start.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button onClick={retry}>Try again</Button>
            <ButtonLink href="/" kind="quiet">
              Back to start
            </ButtonLink>
          </div>
        </div>
      </div>
    </main>
  );
}
