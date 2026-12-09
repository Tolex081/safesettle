import type { WalletGrade } from "@/types/report";

export const GRADE_PLATE: Record<WalletGrade, string> = {
  A: "bg-plate-safe text-on-plate-safe",
  B: "bg-plate-safe text-on-plate-safe",
  C: "bg-plate-caution text-on-plate-caution",
  D: "bg-plate-risk text-on-plate-risk",
  F: "bg-plate-risk text-on-plate-risk",
};

/** The grade letter on its channel plate; a dash when there was nothing to grade. */
export function GradeMark({ grade, size = 72 }: { grade: WalletGrade | null; size?: number }) {
  return (
    <span
      role="img"
      aria-label={grade ? `Safety grade ${grade}` : "Not graded"}
      style={{ width: size, height: size, fontSize: size * 0.58 }}
      className={`sign inline-flex shrink-0 items-center justify-center rounded-xl leading-none font-black ${
        grade ? GRADE_PLATE[grade] : "border border-rule-strong text-ink-3"
      }`}
    >
      {grade ?? "–"}
    </span>
  );
}
