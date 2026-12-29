import type { Order, View } from "./types"

// A sealed defence can cover dozens of positions. Describe only what this
// command intends to commit. No opposing orders or forecasts are consulted.
export function assignmentBrief(view: View, order: Order) {
  if (!view.to_act || typeof order !== "object" || !("assign-forces" in order)) return null
  const units = new Set<string>()
  const sites = new Map<string, Set<string>>()
  let attacking = false, defending = false
  for (const row of order["assign-forces"].assignments) {
    const p = view.pieces[row.piece]
    if (!p || p.hidden || p.side !== view.to_act) return null
    for (const item of [...row.close_assault ?? [], ...row.anti_armour ?? []]) {
      if (item.points <= 0) continue
      const home = typeof p.location === "object" && "hex" in p.location ? p.location.hex : null
      const hex = item.target ?? home
      if (!hex) return null
      if (item.target) attacking = true
      else defending = true
      if (!sites.has(hex)) sites.set(hex, new Set())
      sites.get(hex)!.add(p.id)
      units.add(p.id)
    }
  }
  if (!units.size || (attacking && defending)) return null
  const count = units.size + (units.size===1?" unit":" units")
  const places = sites.size + (attacking ? " target" : " position") + (sites.size===1?"":"s")
  return {
    scope: count + " across " + places,
    note: attacking ? "All targets below are in this order." : "Friendly positions covered. Enemy attacks are still sealed.",
    sites: Array.from(sites, ([hex, ids])=>({hex, count:ids.size})).sort((a,b)=>b.count-a.count || a.hex.localeCompare(b.hex))
  }
}
