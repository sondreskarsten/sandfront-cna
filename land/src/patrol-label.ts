import type { Order, PieceId, View } from "./types";

/** A patrol detaches strength, not the entire counter (§16.12). The order
 * gives the points sent, patrol_options gives a limit, and the unit's
 * current TOE is what a loss would come out of (§16.33). */
export function patrolLabel(view: View, order: Order, description: string): string {
  if (typeof order !== "object" || !("patrol" in order) || !view.to_act) return description;

  const sent = new Map<PieceId, number>();
  for (const [id, points] of order.patrol.sources) {
    sent.set(id, (sent.get(id) ?? 0) + points);
  }
  if (!sent.size) return description;

  const parts = [description];
  let total = 0;
  for (const [id, points] of sent) {
    const unit = view.pieces[id];
    if (!unit || unit.side !== view.to_act) return description;
    const name = unit.name || unit.abbreviation;
    if (!name) return description;
    const role = unit.kind === "hq" ? "HQ" : unit.unit_type;
    const source = role && !name.includes(role) ? `${name} (${role})` : name;
    const strength = unit.toe === undefined ? `${points}` : `${points} of ${unit.toe}`;
    const risk = points !== unit.toe ? "" : points === 1 ? " (last TOE at risk)" : " (all TOE at risk)";
    parts.push(`${source} sends ${strength} TOE${risk}`);
    total += points;
  }
  // Abstract supply waives the §16.16 cost (§32.25).
  if (view.combined) parts.push(`${2 * total} fuel, ${total} ammo`);
  return parts.join(" · ");
}
