import type { Engine } from "./engine";
import type { HexId, Piece, PieceId, View } from "./types";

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
export async function hasMarch(engine: Reader, v: View, group: {hex: HexId; leads: PieceId[]}, current: () => boolean) {
  if (!v.to_act || !current()) return false;
  const result = await engine.reachable(v.to_act, group.leads, "move");
  if (!current() || !("ok" in result)) return false;
  let attempts = 0;
  for (const r of result.ok) {
    if (r.hex === group.hex || !r.path.length) continue;
    if (!current()) return false;
    const preview = await engine.preview(v.to_act, { move: { pieces: group.leads, path: r.path } });
    if (!current()) return false;
    if ("ok" in preview) return true;
    if (++attempts % 4 === 0) await new Promise(resolve => setTimeout(resolve, 0));
  }
  return false;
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
