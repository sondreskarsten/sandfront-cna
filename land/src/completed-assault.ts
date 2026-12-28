import type { LocalEngine } from "./engine";
import type { LocalCommand } from "./local-command";
import type { Clock, Side, View } from "./types";

type Settings = Pick<LocalCommand, "seats" | "staff" | "paused" | "privacy" | "finishAssaults">;
type Local = Pick<LocalEngine, "game">;

function empty(list: unknown): boolean {
  return Array.isArray(list) && list.length === 0;
}

// A Land view has no theatre fields. A missing raid list on a Combined
// view must never be treated as evidence that the player has no orders.
function land(v: View & {modules?: {abstract_supply?: boolean}}): boolean {
  return v.modules?.abstract_supply === true && !("combined" in v) && !("raids" in v) &&
    !("support" in v) && !("field" in v) && !("lanes" in v) && !("harbours" in v);
}

function finished(v: View, side: Side): boolean {
  const c = v.clock;
  if (v.to_act !== side || v.over !== null || v.pending !== null ||
      v.paused || v.support || "hidden" in v || "masked" in v || c.phase !== "movement-combat" ||
      c.segment !== "close-assault" || !Number.isInteger(c.game_turn) || c.game_turn < 1 ||
      ![1,2,3].includes(c.stage) || !["A","B"].includes(c.half ?? "") ||
      (v.player_a !== "axis" && v.player_a !== "cw") ||
      (c.half === "A") !== (v.player_a === side)) return false;
  // An empty target list alone does not rule out starting another assault (§14.23).
  if (!empty(v.assaults_to_resolve) || !empty(v.anti_armour_releases) ||
      v.rommel_recalled || v.rommel_return_hex || v.rommel_return_options?.length ||
      v.raider_formings?.length || v.surrender_options || v.voluntary_options) return false;
  for (const held of [v.fresh_prisoners, v.fresh_wrecks, v.fresh_tanks]) {
    if (Object.keys(held?.[side] ?? {}).length) return false;
  }
  if (v.combined !== true) return land(v);
  // Only the standard dump demolitions (§54.14) tested across both segments.
  // Other raid types, missing offers and unfamiliar commands remain manual.
  return Array.isArray(v.raids) && v.raids.every(o => o.hex &&
    [1,2,3].some(n => o.id === `blow-${o.hex}-${n}`));
}

// On the native Land fork the combat record closes, stage history updates
// and §17.5 surrender choices may first appear. All other public state,
// including pieces, standing priorities and any optional orders, must agree.
function sameLandOptions(before: View, next: View): boolean {
  if (!land(next) || Object.keys(next.combat).length) return false;
  const standing = (v: View & {stage_record?: unknown}) => {
    const {clock, combat, stage_record, surrender_options, ...rest} = v;
    return JSON.stringify(rest);
  };
  return standing(before) === standing(next);
}

function reserve(c: Clock, from: Clock): boolean {
  return c.phase === "movement-combat" && c.segment === "reserve-release" &&
    c.game_turn === from.game_turn && c.stage === from.stage && c.half === from.half;
}

// Ending assaults can still force a retreat (§10.3). A concealed answer,
// extra event, changed half or absence of an explicit next phase fails closed.
function onlyReserve(raw: string, from: Clock): boolean {
  const result = JSON.parse(raw);
  if (Object.keys(result).length !== 1 || !Array.isArray(result.ok) || result.ok.length !== 1) return false;
  const [event] = result.ok;
  const start = event["phase-started"];
  return Object.keys(event).length === 1 && !!start && Object.keys(start).length === 1 &&
    !!start.clock && Object.keys(start.clock).length === 5 && reserve(start.clock, from);
}

// Local solo only. Recheck at dispatch with the current view and
// settings. Never send a command here or advance out of reserve release.
export function quietAssaultEnd(engine: Local, view: View, settings: Settings,
    current: () => boolean = () => true): "pass" | null {
  try {
    const side = view.to_act;
    if ((side !== "axis" && side !== "cw") || !finished(view, side)) return null;
    const game = engine.game;
    const live = () => current() && engine.game === game && !settings.paused && !settings.privacy &&
      settings.finishAssaults === true && settings.staff[side] === (view.combined === true) &&
      settings.seats[side] === "human" &&
      settings.seats[side === "axis" ? "cw" : "axis"] === "bot" && finished(view, side);
    if (!live() || !onlyReserve(game.preview(side, '"pass"'), view.clock) || !live()) return null;

    // The combined game can offer additional orders beyond the combat
    // panel. Confirm they survive in the same commander's next public view.
    const probe = game.fork();
    if (probe === game) return null;
    try {
      const before: View = JSON.parse(probe.view());
      const raids = JSON.stringify(view.raids);
      if (!finished(before, side) || before.combined !== view.combined ||
          before.clock.game_turn !== view.clock.game_turn || before.clock.stage !== view.clock.stage ||
          before.clock.half !== view.clock.half || JSON.stringify(before.raids) !== raids ||
          !live() || !onlyReserve(probe.apply(side, '"pass"'), view.clock)) return null;
      const next: View = JSON.parse(probe.view());
      return live() && next.to_act === side && next.player_a === view.player_a &&
        next.pending === null && next.over === null && !next.support && !next.paused &&
        !("hidden" in next) && !("masked" in next) && reserve(next.clock, view.clock) &&
        (view.combined ? next.combined === true && JSON.stringify(next.raids) === raids : sameLandOptions(before, next))
        ? "pass" : null;
    } finally {
      probe.free();
    }
  } catch {
    return null;
  }
}
