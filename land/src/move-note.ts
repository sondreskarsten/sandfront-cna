import type { Event, Illegal, Order, PreviewResult, Side, View } from "./types"
import { label } from "./counters"

// The destination of a proposal may never have been reached. Rely on the
// accepted march and its final location, never on the route request alone.
export function arrival(order: Order, events: readonly Event[], next: View) {
  if (typeof order !== "object" || !("move" in order) || next.pending || next.paused || next.support || next.over) return null
  const {pieces,path} = order.move
  const to = path.at(-1)
  if (!to || !pieces.length || !pieces.every(id=>{
    const p=next.pieces[id]
    return p && p.side===next.to_act && !p.hidden && typeof p.location==="object" && "hex" in p.location && p.location.hex===to
  })) return null
  for (const event of events) {
    if (typeof event !== "object") continue
    if ("move-interrupted" in event || "reaction-offered" in event) return null
  }
  return events.some(e=>typeof e==="object" && "moved" in e && e.moved.to===to && pieces.every(id=>e.moved.pieces.includes(id))) ? to : null
}

// Replace the acting formation's shorthand, keeping the engine's route and costs.
export function moveCaption(v:View, order:Order, text:string) {
  if (typeof order!=="object") return text
  const step="move" in order ? order.move : "move-off-map" in order ? order["move-off-map"] : null
  if (!step?.pieces.length || !v.to_act) return text
  const units=step.pieces.map(id=>v.pieces[id])
  if (!units.every(p=>p && !p.hidden && p.side===v.to_act)) return text
  const codes=[...new Set(units.map(p=>p.abbreviation||p.name||p.id))].slice(0,5).join(", ")
  if (!text.startsWith(codes+" ")) return text
  const names=units.slice(0,2).map(p=>label(p).long).join(", ")
  return names+(units.length>2?" +"+(units.length-2):"")+text.slice(codes.length)
}

type Copy = {
  apply: (side: Side, order: string) => string
  preview: (side: Side, order: string) => string
  free: () => void
}

export function stackingNotice(refusal?: Illegal) {
  if (!refusal || !["9.14","9.25"].includes(refusal.case) || !refusal.reason ||
      "hidden" in refusal || "masked" in refusal) return ""
  return "Before ending movement, reduce this stack. " + refusal.reason + " (§" + refusal.case + ")."
}

// A journey may be legal while ending the segment there is not. Ask the
// engine about the whole segment, including setup exceptions and §9.25.
// Never probe a concealed or interrupted outcome, or play the other seat.
export function moveNote(fork: () => Copy, side: Side, order: Order, forecast: PreviewResult) {
  if (typeof order !== "object" || !("move" in order) || !("ok" in forecast) ||
      "hidden" in forecast || "masked" in forecast) return null
  const steps = forecast.ok.flatMap(e => typeof e === "object" && "moved" in e ? [e.moved] : [])
  if (!steps.length || steps.at(-1)?.to !== order.move.path.at(-1) ||
      forecast.ok.some(e => typeof e === "object" && ("move-interrupted" in e || "reaction-offered" in e))) return null
  const selected = new Set(order.move.pieces)
  const extra = new Set(steps[0].pieces.filter(id => !selected.has(id))).size
  let note = ""
  try {
    const copy = fork()
    try {
      if (JSON.parse(copy.apply(side, JSON.stringify(order))).ok) {
        const end: PreviewResult = JSON.parse(copy.preview(side, JSON.stringify("end-segment")))
        if ("illegal" in end && !("hidden" in end) && !("masked" in end)) note = stackingNotice(end.illegal)
      }
    } finally {
      copy.free()
    }
  } catch {
    // A secondary forecast cannot invalidate a legal movement order.
  }
  return note || extra ? {note,extra} : null
}
