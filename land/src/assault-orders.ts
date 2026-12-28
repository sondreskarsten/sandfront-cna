import type { HexId, Order, PieceId, PreviewResult, Side, View } from "./types";

export type Release = { piece: PieceId; target: HexId; points: number };
type Action = Extract<Order, { assault: unknown } | { "release-anti-armour": unknown }>;
type Preview = (side: Side, order: Order) => Promise<PreviewResult>;

export function closeAssault(view: View): boolean {
  return view.clock.phase === "movement-combat" && view.clock.segment === "close-assault";
}

// Both exits are refused while an assault is outstanding. Once resolved,
// Pass and End segment close this step identically. Reserve release still
// needs both controls, because End segment starts another movement cycle.
export function phaseExits(v: View) {
  const { phase, segment } = v.clock;
  const assault = closeAssault(v);
  const end = phase === "movement-combat" && (segment === "movement" || segment === "reserve-release");
  const pass = phase !== "initiative-declaration" && (!assault || v.assaults_to_resolve.length === 0);
  const label = assault ? "Finish assaults" : phase === "patrol" ? "Finish patrols" : "Pass";
  return { end, pass, label };
}

export function releaseKey(r: Release): string {
  return JSON.stringify([r.piece, r.target]);
}

export function offered(view: View, order: Action): boolean {
  if (!view.to_act || view.over || view.support || view.pending || !closeAssault(view)) return false;
  if ("assault" in order) return view.assaults_to_resolve.includes(order.assault.target);
  const pick = order["release-anti-armour"];
  return Number.isInteger(pick.points) && pick.points > 0 &&
    !!view.anti_armour_releases?.some(r =>
      r.piece === pick.piece && r.target === pick.target && pick.points <= r.points);
}

// Never use preview events to predict an outcome. A concealed die roll
// still allows a legal attack, whereas sealed answers belong to another step.
export async function checkAssault(view: View, order: Action, preview: Preview) {
  const side = view.to_act;
  let reason: string | null = null;
  if (!side || !offered(view, order)) reason = "This order is no longer available.";
  else {
    try {
      const result = await preview(side, order);
      if ("illegal" in result) reason = "Unavailable (§" + result.illegal.case + ")";
      else if (!("ok" in result) && result.hidden !== "dice") reason = "Waiting for combat orders.";
    } catch {
      reason = "Order preview unavailable.";
    }
  }
  return { view, side, order, reason };
}

export type CheckedAssault = Awaited<ReturnType<typeof checkAssault>>;

export function currentAssault(check: CheckedAssault, view: View): boolean {
  return check.view === view && check.side === view.to_act && check.reason === null && offered(view, check.order);
}
