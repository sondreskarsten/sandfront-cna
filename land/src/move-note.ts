import type { Illegal, Order, PreviewResult, Side } from "./types"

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
