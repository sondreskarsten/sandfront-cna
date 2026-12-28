import type { LocalEngine } from "./engine";
import type { Seats } from "./sandfront";
import type { Side, View } from "./types";

type Local = Pick<LocalEngine, "game">;
// The combined client prices the native overlay. A lack of priced routes
// need not mean there were no destinations in the first place.
type Combined = Local["game"] & {
  raw?: Pick<Local["game"], "reachable">;
  ctx?: (options: { side: Side }) => unknown;
};
type Logistics = {
  restrictions(context: unknown, pieces: string[]): {
    noMove: boolean; hidden?: unknown; illegal?: unknown; masked?: unknown;
  };
};

function onlyEmpty(raw: string): boolean {
  const result = JSON.parse(raw);
  return Object.keys(result).length === 1 && Array.isArray(result.ok) && result.ok.length === 0;
}

function responder(v: View, seats: Seats): string | null {
  const actor = v.to_act;
  if (!actor || "masked" in v || "hidden" in v || seats[actor] !== "human" || seats[actor === "cw" ? "axis" : "cw"] !== "bot" ||
      v.combined !== true || v.over !== null || v.support || !v.pending || !("reaction" in v.pending) ||
      Object.keys(v.pending).length !== 1 || v.clock.phase !== "movement-combat" ||
      v.clock.segment !== "movement" || !["A", "B"].includes(v.clock.half ?? "") || !v.player_a ||
      !Number.isInteger(v.clock.game_turn) || !(v.clock.game_turn > 0) || ![1, 2, 3].includes(v.clock.stage) ||
      (v.player_a === actor) === (v.clock.half === "A")) return null;

  const { side, eligible } = v.pending.reaction;
  if (actor !== side || "masked" in v.pending.reaction || "hidden" in v.pending.reaction ||
      !Array.isArray(eligible) || eligible.length !== 1 ||
      !Array.isArray(v.raids) || v.raids.length || v.rommel_recalled || v.rommel_return_hex ||
      v.rommel_return_options?.length) return null;
  // Captured units and equipment can still be placed while an answer is pending.
  for (const held of [v.fresh_prisoners, v.fresh_wrecks, v.fresh_tanks]) {
    const here = held?.[side];
    if (here && Object.keys(here).length) return null;
  }

  // Only a visible individual combat unit with its owner's fields. Do not
  // infer anything from an enemy counter, a missing unit or a masked stack.
  const [id] = eligible;
  const p = v.pieces[id];
  if (!id || p?.id !== id || p.side !== actor || p.kind !== "combat" || "masked" in p || p.hidden || p.attached_to ||
      !p.location || typeof p.location !== "object" || !("hex" in p.location) || !p.location.hex ||
      !(p.toe && p.toe > 0) || !p.cohesion || !Number.isFinite(p.cp_spent) || !v.field?.units[id]) return null;
  return id;
}

// A local, synchronous read. The caller must still recheck the same view,
// session and command settings at dispatch if it queues the answer.
export function emptyReaction(engine: Local, view: View, seats: Seats, current = () => true): "pass" | null {
  try {
    const id = responder(view, seats);
    const side = view.to_act;
    if (!id || !side) return null;
    const game: Combined = engine.game;
    const logistics = (globalThis as { SandLogistics?: Logistics }).SandLogistics;
    if (!logistics || !game.raw || !game.ctx) return null;
    const { game_turn, stage, half } = view.clock;
    const live = () => current() && game === engine.game && side === view.to_act &&
      view.clock.game_turn === game_turn && view.clock.stage === stage && view.clock.half === half &&
      responder(view, seats) === id;
    const pieces = JSON.stringify([id]);
    if (!live() || !onlyEmpty(game.raw.reachable(side, pieces, "react")) ||
        !live() || !onlyEmpty(game.reachable(side, pieces, "react"))) return null;

    // Require a positive prohibition from the same support engine as the
    // field game. A dry marker alone also appears on infantry that can move.
    if (!live()) return null;
    const limits = logistics.restrictions(game.ctx({ side }), [id]);
    if (limits.noMove !== true || "hidden" in limits || "illegal" in limits || "masked" in limits) return null;
    // Declining a reaction can itself trigger captures. Only accept an
    // explicit event-free answer. Concealed rolls and refusals stay manual.
    return live() && onlyEmpty(game.preview(side, '"pass"')) && live() ? "pass" : null;
  } catch {
    return null;
  }
}
