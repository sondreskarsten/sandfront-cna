import { afterEach, describe, expect, it, vi } from "vitest";
import { emptyReaction } from "./empty-reaction";
import type { Seats } from "./sandfront";
import type { View } from "./types";

const empty = '{"ok":[]}';
function fixture() {
  const seats: Seats = { axis: "bot", cw: "human" };
  const view = {
    to_act: "cw", combined: true, over: null, player_a: "axis", raids: [],
    clock: { game_turn: 1, stage: 3, half: "A", phase: "movement-combat", segment: "movement" },
    pending: { reaction: { side: "cw", eligible: ["u"] } },
    pieces: { u: { id: "u", side: "cw", kind: "combat", toe: 3, cohesion: {level: 2},
      location: { hex: "C3921" }, cp_spent: 0 } },
    field: { units: { u: { dry: 1 } } },
  } as unknown as View;
  const restrictions = vi.fn((): object => ({ noMove: true }));
  vi.stubGlobal("SandLogistics", { restrictions });
  const game = {
    raw: { reachable: vi.fn(() => empty) },
    reachable: vi.fn(() => empty),
    preview: vi.fn(() => empty),
    ctx: vi.fn(() => "context"),
  };
  const engine = { game } as unknown as Parameters<typeof emptyReaction>[0];
  const check = (current?: () => boolean) => emptyReaction(engine, view, seats, current);
  return { check, seats, view, restrictions, game };
}

afterEach(() => vi.unstubAllGlobals());

describe("local solo reaction handovers", () => {
  it("only queries the acting side's visible unit and checks the exact pass", () => {
    const {check, game, restrictions} = fixture();
    expect(check()).toBe("pass");
    for (const fn of [game.raw.reachable,game.reachable])
      expect(fn).toHaveBeenCalledExactlyOnceWith("cw", '["u"]', "react");
    expect(game.ctx).toHaveBeenCalledExactlyOnceWith({side:"cw"});
    expect(restrictions).toHaveBeenCalledExactlyOnceWith("context", ["u"]);
    expect(game.preview).toHaveBeenCalledExactlyOnceWith("cw", '"pass"');
  });

  it("leaves pending placements, other orders and non-reaction windows open", () => {
    for (const change of [
      { fresh_prisoners: {cw:{C3921:1}} }, { fresh_wrecks: {cw:{C3921:{gun:1}}} },
      { fresh_tanks: {cw:{C3921:{tank:1}}} }, { rommel_recalled:true },
      { rommel_return_options:["u"] }, { raids:[{id:"raid"}] }, { raids:undefined },
      { combined:false }, { over:{} }, { support:{} }, { player_a:"cw" }, { to_act:"axis" },
      { pending:null }, { pending:{losses:{}} }, { pending:{reaction:{side:"axis",eligible:["u"]}} },
      { pending:{reaction:{side:"cw",eligible:[]}} }, { pending:{reaction:{side:"cw",eligible:["u","v"]}} },
      { pending:{reaction:{side:"cw",eligible:["u"],masked:true}} }, { field:undefined },
    ]) {
      const {check,view,game} = fixture();
      Object.assign(view,change);
      expect(check()).toBeNull();
      expect(game.raw.reachable).not.toHaveBeenCalled();
    }
  });

  it("does not probe a missing, obscured, attached or enemy responder", () => {
    for (const change of [{id:"v"},{side:"axis"},{hidden:true},{masked:true},{kind:"hq"},{toe:undefined},
      {cp_spent:undefined},{cohesion:undefined},{location:"eliminated"},{attached_to:"v"}]) {
      const {check,view,game} = fixture();
      Object.assign(view.pieces.u,change);
      expect(check()).toBeNull();
      expect(game.raw.reachable).not.toHaveBeenCalled();
    }
  });

  it("allows no field action on behalf of a model, a bot or a hot-seat player", () => {
    for (const change of [{axis:"human"},{axis:"model"},{cw:"bot"},{cw:"model"}]) {
      const {check,seats,game} = fixture();
      Object.assign(seats,change);
      expect(check()).toBeNull();
      expect(game.raw.reachable).not.toHaveBeenCalled();
    }
  });

  it("requires a successful empty result at all three gates", () => {
    for (const result of ['{"ok":[{}]}','{"illegal":{}}','{"hidden":"dice"}','{"hidden":"sealed"}',
      '{"ok":[],"masked":true}','{"ok":[],"fuel_shortfall":{}}','{"ok":null}',"{}","null","invalid"]) {
      const {check,game} = fixture();
      for (const query of [game.raw.reachable,game.reachable,game.preview]) {
        query.mockReturnValueOnce(result);
        expect(check()).toBeNull();
      }
    }
  });

  it("requires an explicit movement prohibition, including when water is low", () => {
    const {check,restrictions,game} = fixture();
    for (const limits of [{}, {noMove:false}, {noMove:true,hidden:true}, {noMove:true,illegal:{}}]) {
      restrictions.mockReturnValueOnce(limits);
      expect(check()).toBeNull();
    }
    restrictions.mockImplementationOnce(() => {throw Error("unavailable")});
    expect(check()).toBeNull();
    vi.stubGlobal("SandLogistics", undefined);
    expect(check()).toBeNull();
    expect(game.preview).not.toHaveBeenCalled();
  });

  it("discards the result if control, turn or position changed during the read", () => {
    const {check,view,seats,game} = fixture();
    expect(check(() => false)).toBeNull();
    expect(game.raw.reachable).not.toHaveBeenCalled();
    game.raw.reachable.mockImplementationOnce(() => {view.clock.stage=2; return empty});
    expect(check()).toBeNull();
    expect(game.reachable).not.toHaveBeenCalled();
    game.reachable.mockImplementationOnce(() => {view.clock.game_turn++; return empty});
    expect(check()).toBeNull();
    expect(game.preview).not.toHaveBeenCalled();
    let live = true;
    game.preview.mockImplementationOnce(() => {live=false; return empty});
    expect(check(() => live)).toBeNull();
    game.preview.mockImplementationOnce(() => {seats.cw="bot"; return empty});
    expect(check()).toBeNull();
  });
});
