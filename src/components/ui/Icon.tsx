import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function base({ size = 14, ...rest }: IconProps) {
  return {
    width: size,
    height: size,
    viewBox: "0 0 16 16",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.5,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    focusable: false,
    ...rest,
  };
}

/** → */
export function ArrowRight(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M2.5 8h11M9 3.5 13.5 8 9 12.5" />
    </svg>
  );
}

/** ↗ external */
export function ArrowUpRight(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4.5 11.5 11.5 4.5M5.5 4.5h6v6" />
    </svg>
  );
}

export function Warning(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M8 2.2 14.2 13H1.8L8 2.2Z" />
      <path d="M8 6.5v3M8 11.4v.1" />
    </svg>
  );
}

export function Check(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="m3 8.5 3.2 3L13 4.5" />
    </svg>
  );
}

/* Channel shapes: every state colour travels with its word and one of these. */
function shape({ size = 10, ...rest }: IconProps) {
  return { width: size, height: size, viewBox: "0 0 10 10", "aria-hidden": true, focusable: false, ...rest };
}

export function ChannelCircle(props: IconProps) {
  return (
    <svg {...shape(props)}>
      <circle cx="5" cy="5" r="4.5" fill="currentColor" />
    </svg>
  );
}

export function ChannelTriangle(props: IconProps) {
  return (
    <svg {...shape(props)}>
      <path d="M5 .6 9.6 9.2H.4L5 .6Z" fill="currentColor" />
    </svg>
  );
}

export function ChannelSquare(props: IconProps) {
  return (
    <svg {...shape(props)}>
      <rect x="1" y="1" width="8" height="8" rx="1" fill="currentColor" />
    </svg>
  );
}
