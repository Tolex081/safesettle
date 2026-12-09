import { create } from "qrcode";

/** Quiet zone in modules: the QR spec asks for 4, scanners cope well with 2 on a white plate. */
const QUIET = 2;

/**
 * A QR code drawn as one SVG path. Always dark on white whatever the theme: phone
 * cameras and wallet scanners read inverted codes badly.
 */
export function QrCode({ value, size = 220, label }: { value: string; size?: number; label: string }) {
  const { modules } = create(value, { errorCorrectionLevel: "M" });
  const n = modules.size;
  let d = "";
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      if (modules.get(row, col)) d += `M${col + QUIET} ${row + QUIET}h1v1h-1z`;
    }
  }
  const extent = n + QUIET * 2;
  return (
    <svg
      role="img"
      aria-label={label}
      width={size}
      height={size}
      viewBox={`0 0 ${extent} ${extent}`}
      shapeRendering="crispEdges"
      className="block rounded-lg"
    >
      <rect width={extent} height={extent} fill="#ffffff" />
      <path d={d} fill="#000000" />
    </svg>
  );
}
