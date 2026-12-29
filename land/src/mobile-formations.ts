import type { Engine } from "./engine";
import type { HexId, Illegal, Piece, PieceId, Reach, View } from "./types";

type Lead = { id: PieceId; hex: HexId };
type Reader = Pick<Engine, "reachable" | "preview">;

// The other side may need to declare control before the first march.
// Later declarations interrupt an existing march and must keep its route.
export function movementOpening(before: View, next: View): boolean {
  if (!next.to_act || next.over || next.support || next.pending || next.moved.length ||
      next.clock.phase !== "movement-combat" || next.clock.segment !== "movement") return false;
  return before.clock.segment !== "movement" ||
    !!(before.pending && "declare-zoc" in before.pending && before.pending["declare-zoc"].at_start);
}

function at(piece?: Piece) {
  const location = piece?.location;
  return location && typeof location === "object" && "hex" in location ? location.hex : undefined;
}

// Restore only the stack that paused. Other units may be at the same
// hex. Their inclusion could make this a new move instead of a continuation.
export function interruptedMarch(v: View) {
  const ids = v.paused?.pieces;
  if (!ids?.length || v.pending || v.support || v.over || !v.to_act ||
      v.clock.phase !== "movement-combat" || v.clock.segment !== "movement") return null;
  const hex = at(v.pieces[ids[0]]);
  if (!hex || ids.some(id => v.pieces[id]?.side !== v.to_act || at(v.pieces[id]) !== hex)) return null;
  const members = new Set(ids);
  const leads = ids.filter(id => {
    const parent = v.pieces[id].attached_to;
    return !parent || !members.has(parent);
  });
  return leads.length ? {hex, leads} : null;
}

// Only the destination is remembered in the local UI. After contact the
// engine may offer an entirely different route or no route at all.
export type MarchGoal = {side: NonNullable<View["to_act"]>; pieces: PieceId[]; destination: HexId};
export function returnDestination(v: View, goal: MarchGoal, selected: PieceId[], routes: Reach[]) {
  const stop = interruptedMarch(v);
  if (!stop || goal.side !== v.to_act || goal.destination === stop.hex ||
      selected.length !== stop.leads.length ||
      !stop.leads.every(id => selected.includes(id) && goal.pieces.includes(id)) ||
      !goal.pieces.every(id => v.paused!.pieces.includes(id))) return null;
  return routes.some(r => r.hex === goal.destination) ? goal.destination : null;
}

// Offer field formations only. A detached element at a different hex can
// move independently. A headquarters can move the local chain as one.
export function fieldLeads(v: View): Lead[] {
  // Other formations end a paused march. Their previews may all require
  // hidden breakdown rolls. Offer the actual continuation separately.
  if (v.over || !v.to_act || v.pending || v.support || v.paused ||
      v.clock.phase !== "movement-combat" || v.clock.segment !== "movement") return [];
  const moved = new Set(v.moved), continuing = new Set(v.continuing);
  const own = Object.values(v.pieces).filter(p => p.side === v.to_act && at(p));
  const attached = (p: Piece) => p.attached_to && at(v.pieces[p.attached_to]) === at(p);
  const formations = new Set(own.filter(attached).map(p => p.attached_to));
  // A previously moved unit can still have a second legal march. The
  // movement ledger orders the scan, it does not establish eligibility.
  const rank = (p: Piece) => (moved.has(p.id) ? 6 : 0)
    + (v.cycle && !continuing.has(p.id) ? 3 : 0)
    + (p.kind !== "hq" ? 1 : formations.has(p.id) ? 0 : 2);
  return own.filter(p => !attached(p) && (p.kind === "combat" || p.kind === "raider" || p.kind === "hq"))
    .sort((a,b) => rank(a) - rank(b)
      || at(a)!.localeCompare(at(b)!) || a.id.localeCompare(b.id))
    .map(p => ({ id: p.id, hex: at(p)! }));
}

// A paused stack can also be pinned by the zone it just entered. Ask
// about the specific group and accept only a route the engine previews.
async function marchPath(engine: Reader, v: View, group: {hex: HexId; leads: PieceId[]}, current: () => boolean) {
  if (!v.to_act || !current()) return null;
  const result = await engine.reachable(v.to_act, group.leads, "move");
  if (!current() || !("ok" in result)) return null;
  let attempts = 0;
  for (const r of result.ok) {
    if (r.hex === group.hex || !r.path.length) continue;
    if (!current()) return null;
    const preview = await engine.preview(v.to_act, { move: { pieces: group.leads, path: r.path } });
    if (!current()) return null;
    if ("ok" in preview) return r.path;
    if (++attempts % 4 === 0) await new Promise(resolve => setTimeout(resolve, 0));
  }
  return null;
}

export async function hasMarch(engine: Reader, v: View, group: {hex: HexId; leads: PieceId[]}, current: () => boolean) {
  return !!await marchPath(engine, v, group, current);
}

// This list is navigation only. It never closes a phase or infers that
// the player is out of choices. A new view invalidates even negative results.
export function fieldNavigator(engine: Reader, v: View) {
  const leads = fieldLeads(v);
  const checked = new Map<PieceId, boolean>();
  async function canMarch({ id, hex }: Lead, current: () => boolean) {
    if (checked.has(id)) return checked.get(id)!;
    const possible = await hasMarch(engine, v, {hex, leads:[id]}, current);
    if (current()) checked.set(id, possible);
    return possible;
  }
  return async (selected: PieceId[], current: () => boolean): Promise<Lead | null> => {
    const start = leads.findIndex(p => selected.includes(p.id));
    for (let n = 1; n <= leads.length; n++) {
      const lead = leads[(start + n) % leads.length];
      if (selected.includes(lead.id)) continue;
      if (!current()) return null;
      const accepted = await canMarch(lead, current);
      if (!current()) return null;
      if (accepted) return lead;
      if (n % 4 === 0) await new Promise(resolve => setTimeout(resolve, 0));
    }
    return null;
  };
}

// A default stack can contain fixed batteries and several independent
// formations. An attached child can also be selected without its leader.
// Recognise only known refusals for the current seat's visible pieces.
// Unknown answers still belong to the ordinary movement panel.
export function formationObstacle(v: View, selected: PieceId[], refusal?: Illegal | null) {
  if (!refusal || !selected.length || !v.to_act || v.pending || v.paused || v.over || v.support ||
      v.clock.phase !== "movement-combat" || v.clock.segment !== "movement") return null;
  const hex = at(v.pieces[selected[0]]);
  const here = (id: PieceId) => v.pieces[id]?.side === v.to_act && at(v.pieces[id]) === hex;
  if (!hex || !selected.every(here)) return null;
  for (const id of selected) {
    if (refusal.case === "6.1x" && refusal.reason === id + ": a CPA of 0 cannot move on its own") {
      const choices = fieldLeads(v).filter(p => p.hex === hex && p.id !== id);
      return { id, hex, kind: "fixed", choices } as const;
    }
    const parent = v.pieces[id].attached_to;
    if (refusal.case !== "19.4x" || !parent || !here(parent) ||
        refusal.reason !== id + " is attached to " + parent + ": detach it first") continue;
    // Movement by a higher HQ also carries its nested local attachments.
    const seen = new Set([id]);
    let leader = parent;
    while (true) {
      if (seen.has(leader)) return null;
      seen.add(leader);
      const next = v.pieces[leader].attached_to;
      if (!next || !here(next)) break;
      leader = next;
    }
    const choices = fieldLeads(v).filter(p => p.hex === hex && p.id === leader);
    return { id, hex, kind: "attached", parent, choices } as const;
  }
  return null;
}

// The hint changes only the selection. Validate the new leader on a real
// route first, including its automatic followers, supply and current phase.
export async function localMarch(engine: Reader, v: View, selected: PieceId[], refusal: Illegal, current: () => boolean) {
  const obstacle = formationObstacle(v, selected, refusal);
  if (!obstacle) return null;
  for (const lead of obstacle.choices) {
    if (!current()) return null;
    if (await hasMarch(engine, v, {hex: lead.hex, leads: [lead.id]}, current))
      return current() ? lead : null;
  }
  return null;
}

// Combined can return an empty destination list without a refusal. A dry
// marker alone cannot explain it: dry foot units can retain legal moves.
// Require the same path to work for one local leader and fail under §52.5
// for a named, dry member when previewed for the whole selection.
export async function dryMarch(engine: Reader, v: View, selected: PieceId[], routesAvailable: boolean, current: () => boolean) {
  const field = v.field;
  if (routesAvailable || !v.combined || !field || !v.to_act || v.pending || v.paused ||
      v.over || v.support || v.clock.phase !== "movement-combat" || v.clock.segment !== "movement" ||
      selected.length < 2 || !current()) return null;
  const hex = at(v.pieces[selected[0]]);
  if (!hex || selected.some(id => v.pieces[id]?.side !== v.to_act || at(v.pieces[id]) !== hex)) return null;
  const dry = selected.filter(id => (field.units[id]?.dry ?? 0) > 0 && !field.pins.includes(id));
  if (!dry.length) return null;
  const whole = await engine.reachable(v.to_act, selected, "move");
  if (!current() || !("ok" in whole) || whole.ok.length || whole.fuel_shortfall) return null;
  for (const lead of fieldLeads(v)) {
    if (lead.hex !== hex || !selected.includes(lead.id)) continue;
    const path = await marchPath(engine, v, {hex, leads:[lead.id]}, current);
    if (!current()) return null;
    if (!path) continue;
    const result = await engine.preview(v.to_act, {move:{pieces:selected,path}});
    if (!current() || !("illegal" in result) || result.illegal.case !== "52.5") return null;
    const id = dry.find(p => p !== lead.id && result.illegal.reason === p + " cannot move while out of water or pinned.");
    return id ? {id, hex, kind:"dry", choices:[lead]} as const : null;
  }
  return null;
}
