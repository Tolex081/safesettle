"use client";

import { MotionConfig } from "motion/react";
import type { ReactNode } from "react";

/** Honors the visitor's reduced-motion setting for every Motion hover and press. */
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user" transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}>
      {children}
    </MotionConfig>
  );
}
