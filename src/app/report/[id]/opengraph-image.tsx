import { io } from "next/cache";
import { ImageResponse } from "next/og";
import { formatUsd } from "@/lib/format";
import { GRADE_MEANING } from "@/lib/report/grade";
import { shortenAddress } from "@/lib/solana/address";
import type { WalletGrade } from "@/types/report";
import { loadReport } from "./data";

export const alt = "SafeSettle wallet safety report card";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The light theme's plates (globals.css), fixed because the card has no theme. */
const C = {
  paper: "#fcfbff",
  deep: "#f4f1ff",
  ink: "#16122e",
  ink2: "#413b60",
  ink3: "#5f5880",
  accent: "#5b3df5",
  risk: "#c0251a",
  rule: "#e9e4fb",
};
const PLATE: Record<WalletGrade, { bg: string; fg: string }> = {
  A: { bg: "#00875a", fg: "#ffffff" },
  B: { bg: "#00875a", fg: "#ffffff" },
  C: { bg: "#f2b01e", fg: "#16122e" },
  D: { bg: "#e0352a", fg: "#ffffff" },
  F: { bg: "#e0352a", fg: "#ffffff" },
};

function Fact({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", borderTop: `2px solid ${C.rule}`, paddingTop: 14 }}>
      <div style={{ fontSize: 22, color: C.ink3 }}>{label}</div>
      <div style={{ fontSize: 36, fontWeight: 700, color: C.ink, marginTop: 4 }}>{value}</div>
      {note ? <div style={{ fontSize: 20, color: C.ink2, marginTop: 2 }}>{note}</div> : null}
    </div>
  );
}

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await io();
  const report = await loadReport(id);
  const plate = report?.grade ? PLATE[report.grade] : { bg: C.rule, fg: C.ink3 };

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          background: C.paper,
          padding: 56,
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ fontSize: 30, fontWeight: 800, color: C.accent }}>SafeSettle</div>
          <div style={{ fontSize: 22, color: C.ink3 }}>Solana wallet safety report</div>
        </div>

        {report ? (
          <div style={{ display: "flex", flex: 1, marginTop: 36, gap: 48 }}>
            <div style={{ display: "flex", flexDirection: "column", width: 420 }}>
              <div
                style={{
                  width: 240,
                  height: 240,
                  borderRadius: 28,
                  background: plate.bg,
                  color: plate.fg,
                  fontSize: 160,
                  fontWeight: 900,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {report.grade ?? "–"}
              </div>
              <div style={{ fontSize: 28, fontWeight: 700, color: C.ink, marginTop: 24, lineHeight: 1.25 }}>
                {report.grade ? GRADE_MEANING[report.grade] : "No priced holdings to grade."}
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 18 }}>
              <Fact
                label="Portfolio value"
                value={formatUsd(report.totalValueUsd)}
                note={`${report.tokenCount} tokens · wallet ${shortenAddress(report.walletAddress, 4)}`}
              />
              <Fact
                label="Value at risk"
                value={report.riskSharePct !== null ? `${report.riskSharePct}%` : "—"}
              />
              <Fact
                label="Biggest loss"
                value={report.biggestLoss ? `${report.biggestLoss.symbol} ${formatUsd(report.biggestLoss.lossUsd)}` : "None found"}
              />
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", flex: 1, alignItems: "center", fontSize: 48, fontWeight: 700, color: C.ink }}>
            Audit any Solana wallet for spendability risk.
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 20, color: C.ink3, marginTop: 24 }}>
          <div>Powered by Coingecko API</div>
          <div>{report ? new Date(report.auditedAt).toUTCString().slice(5, 16) : "safesettle"}</div>
        </div>
      </div>
    ),
    size,
  );
}
