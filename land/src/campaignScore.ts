import type { Side, VictoryReport } from "./types";

// Preserve the adjudicator’s winner and level. Display the components of
// the recorded score without looking up current stocks or re-running play.
export function campaignScore(report: VictoryReport) {
  if (!report.points || report.automatic || !report.scored) return null;
  const rows = report.scored;
  const sides: Side[] = ["axis", "cw"];
  const reserve = (s: Side) => rows.find(r => r.holder === s && r.objective.includes("64.74"));
  if (!sides.every(reserve)) return null;
  const scores = sides.map(side => {
    const unused = reserve(side)!.points;
    const places = rows.filter(r => r.holder === side && r.hexes.length > 0);
    const territory = places.reduce((n, r) => n + r.points, 0);
    const recorded = report.points![side];
    // The engine floors the net adjustment in the legacy integer total.
    // A negative odd adjustment also needs its missing half added back.
    const adjustment = side === "cw" ? report.withdrawal_halves : undefined;
    const total = recorded + (adjustment == null ? 0 : Math.abs(adjustment % 2) / 2);
    const other = total - territory - unused;
    return { side, total, unused, territory, other,
      unready: places.filter(r => !r.points && r.unsupplied?.length).length };
  });
  const [axis, cw] = scores;
  const scale = Math.max(1, ...scores.map(r => r.unused + r.territory + Math.max(0, r.other)));
  return { scores, scale, difference: Math.abs(axis.total - cw.total) };
}
