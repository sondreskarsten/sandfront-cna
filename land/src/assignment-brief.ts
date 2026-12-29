import type { RoleRow } from "./sealed"
import type { HexId, Order, PieceId, SealedOptions, View } from "./types"

function position(view: View, id: PieceId) {
  const location = view.pieces[id]?.location
  return location && typeof location === "object" && "hex" in location ? location.hex : null
}

// Copy a proposal only if every allocation has a matching input in this
// command's current panel. Never preview, apply or inspect the other reply.
export function proposedRoles(view: View, order: Order, options: SealedOptions | null): RoleRow[] | null {
  if (!options || !("assign-forces" in options) || typeof order !== "object" || !("assign-forces" in order)) return null
  const { phasing, units } = options["assign-forces"]
  const offered = new Map(units.map(u => [u.piece, u]))
  const roles: RoleRow[] = []
  for (const { piece, anti_armour = [], close_assault = [] } of order["assign-forces"].assignments) {
    const p = view.pieces[piece], u = offered.get(piece)
    if (!view.to_act || !p || p.hidden || p.side !== view.to_act || !u || !position(view, piece)) return null
    offered.delete(piece) // the panel writes one assignment per unit
    if (!anti_armour.length && !close_assault.length) return null
    if (anti_armour.length && !u.anti_armour) return null
    let used = 0
    for (const role of ["anti-armour", "close-assault"] as const) {
      const anti = role === "anti-armour"
      const targets = anti ? u.anti_armour_targets : u.close_assault_targets
      const limit = (anti ? u.anti_max : u.close_max) ?? u.points
      for (const {points, target} of anti ? anti_armour : close_assault) {
        if (!Number.isInteger(points) || points < 1 || points > limit) return null
        if (phasing ? !target || !targets.includes(target) : target !== undefined) return null
        used += points
        roles.push({ piece, role, points, target: target ?? "" })
      }
    }
    if (used > u.points) return null
  }
  return roles.length ? roles : null
}

export function withoutSite(view: View, roles: RoleRow[], hex: HexId) {
  return roles.filter(row => (row.target || position(view, row.piece)) !== hex)
}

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
      const hex = item.target ?? position(view, row.piece)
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
