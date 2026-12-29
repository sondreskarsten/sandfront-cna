// The sealed panels' own state (spec, *Sealed options*): what the
// player has typed against the engine's options, and the order it
// becomes. Pure functions; the engine alone judges the points.
import { phaseReason, sideName } from "./clock";
import { formatEvent, retreatCaption, type Namer, type Retreat } from "./format";
import { centre, W } from "./geom";
import type { Allocation, Assignment, Committer, Fire, Firer, HexId, Order, Piece, PieceId, PreviewResult, Side, View } from "./types";
import weapons from "../../vendor/cna/data/tables/weapon-systems.json";

/** One row of the barrage panel: a firer's points at a target, as typed. */
export interface FireRow {
  piece: PieceId;
  points: number;
  target: PieceId | "";
}

/** One row of the assignment panel: a unit's points in one role, at a hex for the phasing side. */
export interface RoleRow {
  piece: PieceId;
  role: "anti-armour" | "close-assault";
  points: number;
  target: HexId | "";
}

/** A fresh row for a firer: its whole TOE at its first target, the usual answer; a ship fires the one count it has at that target (30.2x). */
export function fireRowFor(f: Firer): FireRow {
  const target = f.targets[0] ?? "";
  return { piece: f.piece, points: shipPoints(f, target) ?? mostAt(f, target), target };
}

/** The most points a land unit fires at `target`: the coastal guns of Tobruk fire fewer at the land than at ships. */
export function mostAt(f: Firer, target: PieceId | ""): number {
  return target.startsWith("ship:") ? f.points : Math.min(f.points, f.land_points ?? f.points);
}

/** A ship's only point count at `target` (30.2x); undefined for a land unit, which chooses its points. */
export function shipPoints(f: Firer, target: PieceId | ""): number | undefined {
  return f.ship_points ? (f.ship_points[target] ?? 0) : undefined;
}

/** A fresh row for a unit in a role: all its points, at its first target where it names one. */
export function roleRowFor(u: Committer, role: RoleRow["role"], phasing: boolean): RoleRow {
  const targets = role === "anti-armour" ? u.anti_armour_targets : u.close_assault_targets;
  return { piece: u.piece, role, points: (role==="anti-armour"?u.anti_max:u.close_max)??u.points, target: phasing ? (targets[0] ?? "") : "" };
}

/** The barrage order the rows make: every row as a `Fire`, blank targets and all; the engine says what is wrong. */
export function barrageOrder(rows: FireRow[]): Order {
  const fires: Fire[] = rows.map((r) => ({ piece: r.piece, points: r.points, target: r.target }));
  return { barrage: { fires } };
}

/** The assignment order the rows make: one `Assignment` per unit with rows, a point never in both roles; an unlisted unit is withheld. */
export function assignOrder(rows: RoleRow[], phasing: boolean): Order {
  const byPiece = new Map<PieceId, Assignment>();
  for (const r of rows) {
    const a = byPiece.get(r.piece) ?? { piece: r.piece, anti_armour: [], close_assault: [] };
    const alloc: Allocation = phasing ? { target: r.target, points: r.points } : { points: r.points };
    (r.role === "anti-armour" ? a.anti_armour! : a.close_assault!).push(alloc);
    byPiece.set(r.piece, a);
  }
  const assignments = [...byPiece.values()].map((a) => ({
    piece: a.piece,
    ...(a.anti_armour!.length > 0 ? { anti_armour: a.anti_armour } : {}),
    ...(a.close_assault!.length > 0 ? { close_assault: a.close_assault } : {}),
  }));
  return { "assign-forces": { assignments } };
}

/** The points a unit's rows commit in all, against its TOE. */
export function committed(rows: RoleRow[], piece: PieceId): number {
  return rows.filter((r) => r.piece === piece).reduce((n, r) => n + r.points, 0);
}

// §10.32 exempts stacks with only guns or pinned troops. A tank's TOE
// may consist entirely of listed weapons. Count only a known non-gun
// point, using the same nation-specific names as combat/strength.rs.
const tanks = new Set(weapons.rows.filter(row => row.class === "tank").map(row => row.id));
const tankNames = new Set(weapons.rows.filter(row => row.class === "tank").map(row => row.nation + ":" + row.weapon));
function hasNonGun(p: Piece): boolean {
  if (p.kind !== "combat" || !p.toe || p.toe < 1 || !p.unit_type || /Engineer|Construction/.test(p.unit_type)) return false;
  const models: Record<string, string> = p.nation ? weapons.oa_names[p.nation] : {};
  let other = p.toe;
  for (const w of p.weapons ?? []) {
    if (w.points > 0 && (tanks.has(models[w.weapon]) || tankNames.has(p.nation + ":" + w.weapon))) return true;
    other -= w.points;
  }
  return other > 0 && !/Artillery|Anti-tank|Anti-air/.test(p.unit_type);
}

function adjacent(a: HexId, b: HexId): boolean {
  if (!/^[A-EM]\d{4}$/.test(a) || !/^[A-EM]\d{4}$/.test(b) || a.startsWith("M") !== b.startsWith("M")) return false;
  const [x, y] = centre(a), [u, v] = centre(b);
  return Math.abs(Math.hypot(x - u, y - v) - W) < 1e-6;
}

// The combined view reports which friendly hexes are under enemy control.
// A declaration alone does not show where the zone still reaches. Even
// with both facts we cannot know the outcome of the barrage or a probe.
type CombatView = View & { campaign_zoc?: Partial<Record<Side, HexId[]>> };
export function assignmentRisk(view: CombatView, order: Order): string | null {
  const side = view.to_act;
  if (typeof order !== "object" || !("assign-forces" in order) || !side || view.support || view.over ||
      !view.pending || !("sealed" in view.pending) || view.pending.sealed.step !== "assign-forces" ||
      view.pending.sealed.waiting[0] !== side || view.clock.segment !== "force-assignment" ||
      !view.player_a || !view.clock.half || (view.clock.half === "A") !== (side === view.player_a)) return null;
  const underControl = new Set(view.campaign_zoc?.[side]);
  if (!underControl.size) return null;
  const assigned = new Set<HexId>();
  for (const a of order["assign-forces"].assignments) {
    const p = view.pieces[a.piece];
    if (!p || p.hidden || p.side !== side) return null;
    for (const row of a.close_assault ?? []) if (row.target && row.points > 0) assigned.add(row.target);
  }
  const sites = new Set<HexId>(), nearby = new Set<HexId>();
  for (const p of Object.values(view.pieces)) {
    if (p.hidden || typeof p.location !== "object" || !("hex" in p.location)) continue;
    const h = p.location.hex;
    if (p.side !== side) {
      if (p.kind === "combat" && view.zoc[h] === true && !assigned.has(h)) nearby.add(h);
    } else if (underControl.has(h) && !view.combat.pinned?.includes(p.id) && hasNonGun(p)) sites.add(h);
  }
  const candidates = [...nearby];
  const exposed = [...sites].filter(h => candidates.some(e => adjacent(h, e)));
  if (!exposed.length) return null;
  const sources = candidates.filter(e => exposed.some(h => adjacent(h, e)));
  return `${sideName(side)} at ${exposed.sort().join(", ")} faces enemy control. No close assault planned on nearby ${sources.sort().join(", ")}. If control from there persists and the barrage fell short, the whole stack may have to retreat up to 3 hexes when assaults end (§10.3).`;
}

/**
 * What answering a forced retreat with Pass does, from the engine's
 * preview of it: the shortfall and losses it would take, a surrender,
 * nothing at all, or a refusal. Each as the panel's line and its button.
 */
export function passConsequence(preview: PreviewResult, name: Namer, stack?: { side: string; pieces: PieceId[] }, combined=false, defaultLosses=false): { text: string; button: string } {
  if ("hidden" in preview) return { text: preview.hidden === "sealed" ? "The result of Pass is sealed." : "Can't preview Pass: it rolls dice.", button: "Pass" };
  if ("illegal" in preview) {
    return { text: `Pass would be refused: ${phaseReason(preview.illegal.reason, combined)} (${preview.illegal.case}).`, button: "Pass" };
  }
  // `set-up-complete` is the one bare-string event; it never follows a Pass here.
  const events = preview.ok.filter((e) => typeof e === "object");
  const captured = events.find((e) => "captured" in e && (!stack || stack.pieces.includes(e.captured.piece)));
  if (captured && "captured" in captured) {
    return { text: `If you stand, the enemy captures ${name(captured.captured.piece)} at ${captured.captured.hex}.`, button: "Stand and accept capture" };
  }
  const due = events.find((e) => "losses-due" in e && (!stack || stack.side === e["losses-due"].side));
  if (due && "losses-due" in due) {
    const cost = `Standing costs ${due["losses-due"].points} damage.`;
    if (defaultLosses) return {
      text: `${cost} Staff will assign default losses if possible. To choose units yourself, turn off automatic losses in Commanders first.`,
      button: "Stand with default losses",
    };
    return { text: `${cost} Choose which units take the losses next.`, button: "Stand and allocate losses" };
  }
  const surrendered = events.find((e) => "surrendered" in e);
  if (surrendered && "surrendered" in surrendered) {
    return { text: `Pass surrenders ${surrendered.surrendered.pieces.map(name).join(", ")}.`, button: "Pass: surrender" };
  }
  const bought = events.find((e) => "retreat-bought-out" in e);
  if (bought && "retreat-bought-out" in bought) {
    const short = bought["retreat-bought-out"].short;
    const losses = events.flatMap((e) => ("losses" in e ? [e.losses] : []));
    const total = losses.reduce((n, l) => n + l.points, 0);
    const gone = events.flatMap((e) => ("eliminated" in e ? [`; ${name(e.eliminated.piece)} eliminated`] : [])).join("");
    if (total === 0 && !gone) return {
      text: `Standing leaves the stack ${short} hex${short === 1 ? "" : "es"} short. The preview shows no additional losses.`,
      button: "Stand here",
    };
    const points = `${total} point${total === 1 ? "" : "s"}`;
    // One loser is named outright; several are listed with their shares.
    const loss =
      losses.length === 1
        ? `${name(losses[0].piece)} loses ${points} for it`
        : `loses ${points} for it${losses.length > 1 ? `: ${losses.map((l) => `${name(l.piece)} ${l.points}`).join(", ")}` : ""}`;
    return {
      text: `Pass stands where it is, ${short} hex${short === 1 ? "" : "es"} short of the order, and ${loss}${gone}.`,
      button: "Pass: stand and pay",
    };
  }
  if (events.length === 0) return { text: "Pass stands where it is at no cost: the stack already meets the order.", button: "Pass: stand" };
  return { text: `Pass stands where it is: ${events.map((e) => formatEvent(e, name, combined)).join(" ")}`, button: "Pass: stand" };
}

/** Only a pending question establishes an actual duty and its sources. */
export function retreatOrderWords(p: Retreat, view?: View): string {
  const why = {
    "assault-result": "Surviving defenders must respond. Check the cost of standing or stopping short (§15.82).",
    withheld: "The stack also took 3 disorganisation points (§15.29).",
    "must-attack": p.hexes === 1
      ? "Terrain blocked the assault. The whole stack must fall back if a route is open (§15.34)."
      : "This is separate from the defender’s roll. Each enemy position needed a close assault, a probe at −4 or better before shifts, or enough barrage fire. The whole stack must fall back, guns included (§10.3).",
    "rommel-alone": "Rommel must escape separately. He may cross enemy zones but risks capture if he stops alone in one (§31.0).",
  }[p.reason];
  return `${retreatCaption(p, view)} ${why}`;
}
