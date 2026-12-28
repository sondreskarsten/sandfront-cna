import type { PieceId, StartingTrucks, View } from "./types";

const classes = ["light", "medium", "heavy"] as const;

// A suggestion for manual setup only. Leave as many medium points as
// possible for forming new supply units from this same allocation.
export function convoyLoad(left: StartingTrucks): StartingTrucks {
  const heavy = Math.min(left.heavy, 30);
  const medium = Math.min(left.medium, 30 - heavy);
  return { light: 0, medium, heavy };
}

export function withinAllocation(load: StartingTrucks, left: StartingTrucks): boolean {
  return classes.every(k => Number.isSafeInteger(load[k]) && load[k] >= 0 && load[k] <= left[k])
    && classes.some(k => load[k] > 0);
}

export function receiverLabel(id: PieceId, held: number, need: number): string {
  const number = id.split(":").at(-1)?.replace(/^dummy-/, "");
  return (need === 6 ? "Dummy " : "Supply ") + number + " · " + held + "/" + need;
}

// Never infer the other player's dummy counters or holdings.
export function receiverAt(view: View, id: PieceId): string | null {
  const p = view.pieces[id];
  if (!view.to_act || view.combined || !p || p.side !== view.to_act ||
      !["supply-unit", "dummy-supply-unit"].includes(p.kind)) return null;
  const where = p.location;
  if (typeof where !== "object" || !("hex" in where)) return null;
  const rows = view.supply_convoys?.[view.to_act];
  if (!rows?.length || !(p.motorised || rows.some(c => !c.eliminated && c.hex === where.hex))) return null;
  return receiverLabel(id, p.motorised ?? 0, p.kind === "supply-unit" ? 30 : 6);
}

/** The ordinary hex pool can complete a partial load in a single order. */
export function topUp(view: View, id: PieceId | null) {
  if (!id || !view.to_act || view.combined || view.pending || view.clock.phase !== "organisation") return 0;
  const p = view.pieces[id];
  if (!p?.motorised || p.side !== view.to_act || typeof p.location !== "object"
    || !("hex" in p.location) || !["supply-unit", "dummy-supply-unit"].includes(p.kind)) return 0;
  const gap = (p.kind === "supply-unit" ? 30 : 6) - p.motorised;
  const available = view.motorisation?.[view.to_act]?.[p.location.hex] ?? 0;
  return gap > 0 && gap <= available ? gap : 0;
}

// Keep the owner's original row numbers. An eliminated or remote convoy
// must never change which row an order names.
export function transportChoices(view: View, selected: PieceId | null) {
  const side = view.to_act;
  if (!side || view.combined || view.pending || view.clock.phase !== "organisation") return [];
  const rows = view.supply_convoys?.[side] ?? [];
  if (!rows.length) return [];
  const supplies = selected ? [view.pieces[selected]] : Object.values(view.pieces);
  return rows.flatMap(({ hex, trucks, eliminated }, index) => {
    if (eliminated) return [];
    const free = trucks.medium + trucks.heavy;
    return supplies.flatMap(p => {
      if (p?.side !== side || typeof p.location !== "object" || !("hex" in p.location)
         || p.location.hex !== hex || !["supply-unit", "dummy-supply-unit"].includes(p.kind)) return [];
      const need = p.kind === "supply-unit" ? 30 : 6;
      const held = p.motorised ?? 0;
      if (!free && !held) return [];
      return [{ id: p.id, hex, trucks, convoy: index + 1, free, need, held,
        take: Math.min(free, Math.max(0, need - held)) }];
    });
  });
}
