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
