// Prisoner points (§28): open information, each captor's by hex; the
// side to act marches its own in its truck convoy phase, guarded by
// guard points (28.2x), and escapees wait where they got away.
import type { HexId, Order, PreviewResult, Side, View } from "./types";

export type PrisonerPreview = (side: Side, order: Order) => Promise<PreviewResult>;
type PrisonerOrder = Extract<Order, { "detail-guards": unknown } | { "release-guards": unknown } | { "march-prisoners": unknown }>;

/** Report only legality, never projected events. A native dice response
 * passed validation, but a sealed answer did not run validation at all.
 * The effect's cleanup drops a late reply to a superseded selection. */
export function checkPrisonerOrder(
  preview: PrisonerPreview, side: Side, order: PrisonerOrder, receive: (refusal: string | null) => void,
): () => void {
  let current = true;
  preview(side, order).then(result => {
    if (!current) return;
    if ("illegal" in result) {
      const { reason, case: rule } = result.illegal;
      const guard = "detail-guards" in order ? order["detail-guards"] : "release-guards" in order ? order["release-guards"] : null;
      let message = guard ? reason.replace(guard.piece, "This unit") : reason;
      if (guard && rule === "28.21" && reason.startsWith(guard.piece)) {
        message = `Choose a unit that can spare ${guard.points} infantry TOE and keep at least 1 TOE`;
      } else if (guard && rule === "28.22") {
        message = "Choose the unit that posted these guards or return fewer";
      } else if (guard && rule === "19.61") {
        message = "Return fewer guards to stay within the unit’s printed strength";
      }
      receive(`${message} (§${rule})`);
    } else {
      receive("hidden" in result && result.hidden === "sealed" ? "Complete the sealed decision first." : null);
    }
  }, () => {
    if (current) receive("Could not check the order. Select it again.");
  });
  return () => { current = false; };
}

type BySide = Partial<Record<Side, Record<HexId, number>>> | undefined;

function at(map: BySide, hex: HexId): { side: Side; points: number }[] {
  return (["axis", "cw"] as Side[]).flatMap((side) => {
    const points = map?.[side]?.[hex];
    return points ? [{ side, points }] : [];
  });
}

/** Every captor's prisoner points in `hex`. */
export function prisonersAt(view: View, hex: HexId): { side: Side; points: number }[] {
  return at(view.prisoners, hex);
}

/** Every side's guard points in `hex` (28.21). */
export function guardsAt(view: View, hex: HexId): { side: Side; points: number }[] {
  return at(view.guards, hex);
}

/** Show the risk before sending an order, without revealing hidden
 * water stocks, the location of friendly rescuers or the escape result. */
export function escortPlan(view: View, hex: HexId, points: number) {
  if (!view.to_act || !Number.isInteger(points) || points < 1) return null;
  const held = view.prisoners?.[view.to_act]?.[hex] ?? 0;
  if (points > held) return null;
  const available = view.guards?.[view.to_act]?.[hex] ?? 0;
  const needed = Math.ceil(points / 5);
  const remaining = held - points;
  // Only the marching group costs a guard for every started five.
  // Stationary prisoners at the origin need one guard (28.23).
  // If the column cannot depart, there is no hypothetical camp balance.
  const atCamp = needed > available ? null : available - needed;
  return {
    available, needed, remaining, atCamp,
    exposed: atCamp === 0 ? remaining : 0,
    campStores: Math.ceil(held / 5), guardStores: available * 2,
  };
}

/** Prisoner points left uncovered if the player releases guards. */
export function uncoveredAfterRelease(view: View, hex: HexId, release: number): number {
  if (!view.to_act || !Number.isInteger(release) || release < 1) return 0;
  const guards = (view.guards?.[view.to_act]?.[hex] ?? 0) - release;
  if (guards < 0) return 0;
  const held = view.prisoners?.[view.to_act]?.[hex] ?? 0;
  if (view.marched?.includes(hex)) return Math.max(0, held - guards * 5);
  return guards ? 0 : held;
}

/** Escapees in `hex` by their own side (28.25). */
export function escapeesAt(view: View, hex: HexId): { side: Side; points: number }[] {
  return at(view.escapees, hex);
}

/** Whether the side to act may detail or release guards now: phase C, or its own phase H (28.21). */
export function guardPhase(view: View): boolean {
  return !!view.to_act && (view.clock?.phase === "organisation" || view.clock?.phase === "truck-convoy");
}

/** The side to act's prisoners just taken, which it may place up to three hexes away (28.12). */
export function placeable(view: View): { hex: HexId; points: number }[] {
  if (!view.to_act) return [];
  const held = view.prisoners?.[view.to_act] ?? {};
  return Object.entries(view.fresh_prisoners?.[view.to_act] ?? {})
    .map(([hex, points]) => ({ hex, points: Math.min(points, held[hex] ?? 0) }))
    .filter(({ points }) => points > 0);
}

/** The side to act's prisoners that may move: just taken (28.12), or in its phase H (28.13) not in a hex marched into. */
export function marchable(view: View): { hex: HexId; points: number }[] {
  const fresh = placeable(view);
  if (fresh.length > 0 || !view.to_act || view.clock?.phase !== "truck-convoy") return fresh;
  const done = new Set(view.marched ?? []);
  return Object.entries(view.prisoners?.[view.to_act] ?? {})
    .filter(([hex]) => !done.has(hex))
    .map(([hex, points]) => ({ hex, points }));
}
