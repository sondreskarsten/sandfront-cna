// Abstract supply's facts for the panels (§32): a supply unit's load and
// a hex's motorisation points. The view already hides both from the side
// not to act (3.61), so these only read what is there.
import type { Piece, PieceId, Reach, View, RouteFuel, FuelShortfall, Purpose } from "./types";

export function routeFuelText(source: RouteFuel, name: (id: PieceId) => string): string {
  const parts = [];
  if (source.tank) parts.push(source.tank + " on board");
  if (source.dump) parts.push(source.dump + " from the depot");
  for (const t of source.trucks) parts.push(t.fuel + " from " + name(t.owner) + " · " + t.id);
  return parts.join(" + ");
}

export function missingFuelText(cost: FuelShortfall): string {
  return "Short by " + cost.short + " fuel. The cheapest route needs " + cost.need +
    " and the stack can draw " + cost.available + ". Unload convoy fuel here or bring up first-line trucks.";
}

/** "ammo n · fuel n", or null when the view carries no load. */
export function loadLabel(p: Pick<Piece, "load">): string | null {
  return p.load ? `ammo ${p.load.ammo} · fuel ${p.load.fuel}` : null;
}

/** The side to act's motorisation points in `place` (a hex id or box), null for none. */
export function motorisationAt(view: View, place: string): number | null {
  if (!view.to_act) return null;
  return view.motorisation?.[view.to_act]?.[place] ?? null;
}

/** "n fuel" or "lo–hi fuel" over the stack's destinations; null when none burns fuel. */
export function fuelSummary(reaches: Pick<Reach, "fuel" | "carrier_fuel">[]): string | null {
  const owed = reaches.map((r) => (r.fuel ?? 0) + (r.carrier_fuel ?? 0));
  const hi = Math.max(0, ...owed);
  if (hi === 0) return null;
  const lo = Math.min(...owed);
  return lo === hi ? `${hi} fuel` : `${lo}–${hi} fuel`;
}

/** §32.24 applies once per real supply unit and stage. Route costs
 * remain the engine's figures and can also include combat escorts. */
export function supplyFuelDue(view: View, purpose: Purpose, ids: PieceId[]): number | null {
  if (!view.modules?.supply_move_fuel || view.combined || !view.to_act ||
      (purpose !== "move" && purpose !== "react")) return null;
  const supplies = ids.map(id => view.pieces[id]).filter(p =>
    p?.kind === "supply-unit" && p.side === view.to_act && p.load && typeof p.location === "object" && "hex" in p.location);
  return supplies.length ? supplies.filter(p => !p.fuelled).length : null;
}

/** "name at hex, fuel n": a supply unit offered to pay a move's fuel. */
export function sourceLabel(view: View, id: PieceId, name: (id: PieceId) => string): string {
  const p = view.pieces[id];
  const at = p && typeof p.location === "object" && "hex" in p.location ? ` at ${p.location.hex}` : "";
  const unit = p?.kind === "supply-unit" && id.startsWith("supply:") ? `Supply ${id.split(":").pop()}` : name(id);
  return `${unit}${at}, fuel ${p?.load?.fuel ?? "?"}`;
}

/** What a firer's or committer's fire or assault owes in ammunition (32.21), and whether nothing in range can pay; null when nothing is owed. */
export function ammoNote(q: { ammo?: number; ammo_short?: boolean }, act: "fire" | "assault"): string | null {
  if (!q.ammo) return null;
  return `${act === "fire" ? "firing" : "assaulting"} costs ${q.ammo} ammunition${q.ammo_short ? ": none in range" : ""}`;
}

/** Each Axis convoy lane's port, as cna's `convoy-lanes.json` numbers them (56.1). */
export const LANE_PORTS: Record<number, string> = { 1: "Bizerta", 2: "Tripoli", 3: "Benghazi", 4: "Benghazi", 5: "Tobruk", 6: "Tobruk" };

/** "lane 6 (Tobruk)". */
export function laneName(lane: number): string {
  const port = LANE_PORTS[lane];
  return port ? `lane ${lane} (${port})` : `lane ${lane}`;
}

/** The lanes with `lane` dropped if named, else added last: the order fills them (32.63). */
export function toggleLane(lanes: readonly number[], lane: number): number[] {
  return lanes.includes(lane) ? lanes.filter((l) => l !== lane) : [...lanes, lane];
}
