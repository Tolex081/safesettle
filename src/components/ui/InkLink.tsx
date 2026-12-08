"use client";

import { motion, type Variants } from "motion/react";
import Link from "next/link";
import type { ReactNode } from "react";
import { INK } from "@/lib/theme";

const MotionLink = motion.create(Link);

type Tone = "ink" | "muted" | "accent";
type Look = "nav" | "inline";

const TONE: Record<Tone, { rest: string; hover: string }> = {
  ink: { rest: INK.ink, hover: INK.ink2 },
  muted: { rest: INK.ink2, hover: INK.ink },
  accent: { rest: INK.accent, hover: INK.accentPress },
};

function variantsFor(tone: Tone): { root: Variants; line: Variants; icon: Variants } {
  return {
    root: { rest: { color: TONE[tone].rest }, hover: { color: TONE[tone].hover } },
    line: { rest: { scaleX: 0 }, hover: { scaleX: 1 } },
    icon: { rest: { x: 0, y: 0 }, hover: { x: 2, y: 0 } },
  };
}

type Common = {
  children: ReactNode;
  tone?: Tone;
  look?: Look;
  /** Draws the underline at rest: the current page in the nav. */
  active?: boolean;
  /** Trailing icon that nudges on hover. */
  icon?: ReactNode;
  className?: string;
};

type AsLink = Common & { href: string; external?: boolean; title?: string; "aria-current"?: "page" };
type AsButton = Common & { onClick: () => void; disabled?: boolean; type?: "button" | "submit" };

function Body({ children, look, icon, v }: { children: ReactNode; look: Look; icon?: ReactNode; v: ReturnType<typeof variantsFor> }) {
  return (
    <>
      <span className="relative">
        {children}
        {look === "inline" ? <span aria-hidden className="absolute inset-x-0 -bottom-[3px] h-px bg-rule-strong" /> : null}
        <motion.span
          aria-hidden
          variants={v.line}
          className={`absolute inset-x-0 origin-left bg-current ${look === "nav" ? "-bottom-[6px] h-[2px]" : "-bottom-[3px] h-px"}`}
        />
      </span>
      {icon ? (
        <motion.span aria-hidden variants={v.icon} className="inline-flex">
          {icon}
        </motion.span>
      ) : null}
    </>
  );
}

/**
 * Every text link and text button on the site: colour shifts and an ink rule draws
 * under the label on hover and keyboard focus.
 */
export function InkLink(props: AsLink | AsButton) {
  const { children, tone = "muted", look = "inline", active = false, icon, className = "" } = props;
  const v = variantsFor(tone);
  // Vertical padding widens the hit area to ~34px without moving surrounding text.
  const cls = `-my-2 inline-flex items-center gap-1.5 py-2 ${className}`;
  const motionProps = {
    variants: v.root,
    initial: active ? "hover" : "rest",
    animate: active ? "hover" : "rest",
    whileHover: "hover",
    whileFocus: "hover",
  } as const;

  if ("href" in props) {
    const { href, external, title } = props;
    if (external) {
      return (
        <motion.a {...motionProps} href={href} target="_blank" rel="noreferrer" title={title} className={cls}>
          <Body look={look} icon={icon} v={v}>
            {children}
            <span className="sr-only"> (opens in a new tab)</span>
          </Body>
        </motion.a>
      );
    }
    return (
      <MotionLink {...motionProps} href={href} title={title} aria-current={props["aria-current"]} className={cls}>
        <Body look={look} icon={icon} v={v}>
          {children}
        </Body>
      </MotionLink>
    );
  }

  const { onClick, disabled = false, type = "button" } = props;
  return (
    <motion.button
      {...motionProps}
      whileHover={disabled ? undefined : "hover"}
      whileFocus={disabled ? undefined : "hover"}
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`${cls} cursor-pointer disabled:cursor-not-allowed disabled:opacity-45`}
    >
      <Body look={look} icon={icon} v={v}>
        {children}
      </Body>
    </motion.button>
  );
}
