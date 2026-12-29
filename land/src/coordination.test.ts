import { expect, it } from "vitest";
import { coordination } from "./coordination";
import { duties } from "./role-journal";
import type { Piece, Situation, SituationRow, View } from "./types";

function view() {
  const unit = (id: string, hex: string, side: Piece["side"]) => ({
    id, side, kind: "combat", location: { hex }, contact: true, engaged: false,
  } as Piece);
  return { to_act: "axis", clock: { game_turn: 2, stage: 1, phase: "movement-combat" },
    pieces: { a: unit("a", "C4416", "axis"), b: unit("b", "C4021", "cw") } } as unknown as View;
}
function row(hex: string, label: string): SituationRow {
  return { hex, label, title: "Rail line cut", alert: true, detail: "" };
}
function report(): Situation {
  return { side: "axis", turn: 2, stage: 1, ready: 48, aircraft: 50, trucks: 20,
    stocks: { ammo: 17, water: 20, stores: 4, fuel: 11 },
    pages: { ground: [{ ...row("C4416", "No ammo"), id: "a" }],
      air: [row("Malta", "0 / 2 ready")], transport: [],
      supplies: [row("C4414", "7 stock")], works: [row("C3626", "Damaged")] } };
}

it.each(duties)("gives %s two distinct other desks with or without a field book", duty => {
  for (const book of [null, report()]) {
    const result = coordination(view(), duty, book);
    expect(result).toHaveLength(2);
    expect(new Set(result.map(r => r.duty)).size).toBe(2);
    expect(result.every(r => r.duty !== duty && r.reason && r.caption && r.value)).toBe(true);
  }
});
it("picks the selected dump over depot totals and distinguishes mission readiness", () => {
  const v = view(), r = report();
  expect(coordination(v, "front", r).map(s => s.value)).toEqual(["17 ammo", "48 ready"]);
  expect(coordination(v, "front", r, "C4414")[0]).toMatchObject({ hex: "C4414", value: "7 stock" });
  expect(coordination(v, "front", r, "Malta")[1].hex).toBeUndefined();
  r.pages.air.push(row("C3626", "0 / 2 ready"));
  expect(coordination(v, "front", r, "C3626")[0]).toMatchObject({ duty: "air", value: "0 / 2 ready" });
});
it("pairs a supply warning with engineering damage and prioritises the selected route", () => {
  const v = view(), r = report();
  expect(coordination(v, "logistics", r).map(s => s.value)).toEqual(["No ammo", "Rail line cut"]);
  expect(coordination(v, "logistics", r, "C3626")[0].duty).toBe("rear");
  v.pieces.a.hidden = true;
  expect(coordination(v, "logistics", r)[0].value).toBe("0 on map");
});
it("uses the active support window and drops opposing or stale reports", () => {
  const v = view(), r = report();
  v.support = { key: "air", phase: "air-plan", turn: 3, stage: 2 } as View["support"];
  expect(coordination(v, "chief", r)).toEqual(coordination(v, "chief", null));
  r.turn = 3;
  r.stage = 2;
  expect(coordination(v, "chief", r)[0].value).toBe("48 ready");
  v.to_act = "cw";
  expect(coordination(v, "chief", r)).toEqual(coordination(v, "chief", null));
  v.to_act = null;
  expect(coordination(v, "chief", r)).toEqual([]);
});
it("links an offered air facility to stock at the crew location", () => {
  const v = view();
  v.support = { phase: "works", stage: 1, turn: 2, commands: [
    { id: "airworks.water.A10", hex: "C3626", title: "Alighting area · C3626" },
  ] } as View["support"];
  v.field = { markers: [{ hex: "C3626", dump: 77, fuel: 56 }], pins: [], units: {} };
  const result = coordination(v, "rear", report());
  expect(result.map(s => [s.duty, s.value, s.hex])).toEqual([
    ["air", "Alighting area", "C3626"], ["logistics", "56 fuel", "C3626"],
  ]);
});
it("prioritises damaged ports and mapped aircraft during naval convoys", () => {
  const v = view();
  v.support = { phase: "convoys", turn: 2, stage: 1 } as View["support"];
  v.harbours = [{ name: "Port", hex: "C4414", level: 2, max: 6, mined: false, blocked: true }];
  v.field = { markers: [{ hex: "C3626", air: 12 }], pins: [], units: {} };
  expect(coordination(v, "logistics", report()).map(s => [s.duty, s.value])).toEqual([
    ["rear", "2/6"], ["air", "12 ready"],
  ]);
});
it("finds an actual stack and dump at initiative, then flags restricted troops for air support", () => {
  const v = view(), r = report();
  v.pieces.a.contact = false;
  r.pages.ground = [];
  v.field = { markers: [{ hex: "C4414", air: 12, fuel: 7, dump: 9 }], pins: [], units: {} };
  expect(coordination(v, "chief", r).map(s => s.hex)).toEqual(["C4416", "C4414"]);
  r.pages.ground = [{ ...row("C4416", "No move"), id: "a" }];
  expect(coordination(v, "air", r).map(s => s.value)).toEqual(["Unit restricted", "7 fuel"]);
});
