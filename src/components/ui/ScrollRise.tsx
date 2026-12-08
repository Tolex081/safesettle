"use client";

import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useLayoutEffect, useRef, type ReactNode } from "react";

/**
 * The site's one scroll animation: rows marked `data-rise` step up into their channel lane
 * as the report scrolls into view, a few at a time, like travellers filing through.
 *
 * Rows are fully visible without JavaScript and for visitors who prefer reduced motion.
 */
export function ScrollRise({
  children,
  className,
  watch,
}: {
  children: ReactNode;
  className?: string;
  /** Re-arms the rise when the content it wraps is replaced (a new report landing). */
  watch?: string | number;
}) {
  const root = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = root.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    gsap.registerPlugin(ScrollTrigger);

    const ctx = gsap.context(() => {
      const rows = gsap.utils.toArray<HTMLElement>("[data-rise]", el);
      if (rows.length === 0) return;
      const RISE = { y: 0, opacity: 1, duration: 0.8, ease: "expo.out", stagger: 0.05, overwrite: true };

      // Rows already on screen file in at once; only rows further down wait for the scroll.
      const fold = window.innerHeight;
      const inView = rows.filter((r) => r.getBoundingClientRect().top < fold);
      const below = rows.filter((r) => r.getBoundingClientRect().top >= fold);
      if (inView.length > 0) gsap.fromTo(inView, { y: 14, opacity: 0 }, RISE);
      if (below.length === 0) return;
      gsap.set(below, { y: 14, opacity: 0 });
      ScrollTrigger.batch(below, {
        start: "top bottom",
        once: true,
        onEnter: (batch) => gsap.to(batch, RISE),
      });
      // Token logos load after layout; re-measure so no row is left waiting off its mark.
      const refresh = () => ScrollTrigger.refresh();
      window.addEventListener("load", refresh, { once: true });
      gsap.delayedCall(1, refresh);
    }, el);

    return () => ctx.revert();
  }, [watch]);

  return (
    <div ref={root} className={className}>
      {children}
    </div>
  );
}
