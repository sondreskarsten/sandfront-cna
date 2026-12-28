import type { HexId, PieceId, StartingTrucks, View } from "./types";
import { withinAllocation } from "./supply-transport";

export const offersAttachedTrucks = (scenario: string, combined: boolean) => !combined &&
  ["grazianis-offensive", "italian-campaign", "campaign-game"].includes(scenario);

export function attachedStock(view: View, id: PieceId) {
  const side = view.to_act;
  if (!side || !view.modules?.attached_trucks || view.combined) return null;
  const p = view.pieces[id];
  if (p?.side !== side || p.kind !== "hq" || typeof p.location !== "object" || !("hex" in p.location)) return null;
  const t = view.attached_trucks?.[side]?.[id];
  return t && withinAllocation(t, t) ? t : null;
}

/** Staging suggestions only. Setup's normal engine preview still checks each site. */
export function hqSites(view: View) {
  const side = view.to_act;
  if (!side || view.combined || !view.pending || !("set-up" in view.pending) || view.pending["set-up"].side !== side) return [];
  const used = new Set(view.supply_convoys?.[side]?.map(x => x.hex));
  return Object.keys(view.attached_trucks?.[side] ?? {}).flatMap(piece => {
    const trucks = attachedStock(view, piece);
    const location = view.pieces[piece]?.location;
    if (!trucks || !trucks.medium && !trucks.heavy || typeof location !== "object" ||
      !("hex" in location) || used.has(location.hex)) return [];
    used.add(location.hex);
    return [{ piece, hex: location.hex, trucks }];
  }).sort((a,b) => a.hex.localeCompare(b.hex));
}

// A paid, minimal convoy receives the HQ's own stock later. A light
// truck may form a convoy but never adds a motorisation point.
export function receivingConvoy(remaining: StartingTrucks): StartingTrucks {
  if (remaining.light > 0) return {light:1, medium:0, heavy:0};
  if (remaining.medium > 0) return {light:0, medium:1, heavy:0};
  return {light:0, medium:0, heavy:1};
}

export function releases(view: View) {
  const side = view.to_act;
  if (!side || view.pending || view.clock.phase !== "organisation") return [];
  return (view.truck_release_options ?? []).flatMap(x => {
    const owned = attachedStock(view, x.piece);
    const here = view.pieces[x.piece]?.location;
    const destination = view.supply_convoys?.[side]?.[x.convoy - 1];
    if (!owned || !withinAllocation(x.trucks, owned) || typeof here !== "object" || !("hex" in here) ||
      here.hex !== x.hex || !destination || destination.eliminated || destination.hex !== x.hex) return [];
    return [{ ...x, available: destination.trucks.medium + destination.trucks.heavy }];
  });
}

export function suggestedRelease(stock: StartingTrucks, available: number) {
  const need = Math.max(0, 30 - available);
  const medium = Math.min(need, stock.medium);
  const heavy = Math.min(need - medium, stock.heavy);
  return { light: 0, medium, heavy };
}

export function releaseSites(view: View) {
  const sites = new Map<HexId, PieceId>();
  for (const x of releases(view)) if (!sites.has(x.hex)) sites.set(x.hex, x.piece);
  return [...sites];
}
