import { describe, expect, it } from "vitest";
import { sourceLabel, supplyFuelDue } from "./supply";
import type { View } from "./types";

const piece = { kind: "supply-unit", side: "axis", location: { hex: "C4218" }, load: { ammo: 40, fuel: 50 } };
const view = {
  to_act: "axis",
  modules: { supply_move_fuel: true },
  pieces: {
    "supply:axis:16": piece,
    "supply:axis:17": piece,
    done: { ...piece, fuelled: true },
    dummy: { ...piece, kind: "dummy-supply-unit" },
    escort: { ...piece, kind: "combat" },
    enemy: { ...piece, side: "cw" },
    blank: { ...piece, load: undefined },
  },
} as unknown as View;
const units = ["supply:axis:16", "supply:axis:17"];

describe("Land supply fuel on the map", () => {
  it("distinguishes identical loads by supply number", () => {
    const labels = units.map(id => sourceLabel(view, id, () => "Supply"));
    expect(labels).toEqual(["Supply 16 at C4218, fuel 50", "Supply 17 at C4218, fuel 50"]);
  });
  it("counts only unpaid supply units and leaves escorts to the route quote", () => {
    expect(supplyFuelDue(view, "move", [...units, "escort", "done", "dummy"])).toBe(2);
    expect(supplyFuelDue(view, "react", ["done", units[0]])).toBe(1);
    expect(supplyFuelDue(view, "move", ["done"])).toBe(0);
    expect(supplyFuelDue(view, "move", ["dummy", "escort", "enemy", "blank", "absent"])).toBeNull();
  });
  it("never applies to a previous game, Combined or movement by rail or retreat", () => {
    expect(supplyFuelDue({ ...view, modules: {} }, "move", units)).toBeNull();
    expect(supplyFuelDue({ ...view, combined: true }, "move", units)).toBeNull();
    expect(supplyFuelDue(view, "rail", units)).toBeNull();
    expect(supplyFuelDue(view, "retreat-before-assault", units)).toBeNull();
    expect(supplyFuelDue(view, "forced-retreat", units)).toBeNull();
  });
});
