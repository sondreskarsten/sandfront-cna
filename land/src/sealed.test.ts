import { describe, expect, it } from "vitest";
import { withoutSite } from "./assignment-brief";
import { assignmentRisk, assignOrder, barrageOrder, committed, fireRowFor, mostAt, passConsequence, retreatOrderWords, roleRowFor, shipPoints } from "./sealed";
import type { Committer, Firer, PieceId, View } from "./types";

const gun: Firer = { piece: "u:gun", points: 6, forward: true, targets: ["u:krrc", "u:cldgds"], ammo: 0, ammo_short: false };
const bn: Committer = { piece: "u:bn", points: 5, anti_armour: false, anti_armour_targets: [], close_assault_targets: ["C3922"], one_assault: false, ammo: 0, ammo_short: false };
const tanks: Committer = { piece: "u:tanks", points: 4, anti_armour: true, anti_armour_targets: ["C3922"], close_assault_targets: ["C3922", "C3921"], one_assault: true, ammo: 0, ammo_short: false };

describe("the barrage panel", () => {
  it("starts a ship's row at the one count it fires at its first target (30.2x)", () => {
    const ship: Firer = { ...gun, piece: "ship:cw:valiant", forward: false, ship_points: { "u:krrc": 3, "u:cldgds": 6 } };
    expect(fireRowFor(ship)).toEqual({ piece: "ship:cw:valiant", points: 3, target: "u:krrc" });
    expect(shipPoints(ship, "u:cldgds")).toBe(6);
    expect(shipPoints(gun, "u:krrc")).toBeUndefined();
  });

  it("starts a firer's row at its whole TOE and first target, and sends the rows as fires", () => {
    const row = fireRowFor(gun);
    expect(row).toEqual({ piece: "u:gun", points: 6, target: "u:krrc" });
    expect(barrageOrder([row, { ...row, points: 2, target: "u:cldgds" }])).toEqual({
      barrage: { fires: [{ piece: "u:gun", points: 6, target: "u:krrc" }, { piece: "u:gun", points: 2, target: "u:cldgds" }] },
    });
    expect(barrageOrder([])).toEqual({ barrage: { fires: [] } });
  });
});

describe("the coastal guns of Tobruk", () => {
  it("fire all points at a ship and fewer at the land", () => {
    const guns = { piece: "u:coast", points: 6, land_points: 4, targets: ["u:x"] } as unknown as Firer;
    expect(mostAt(guns, "u:x")).toBe(4);
    expect(mostAt(guns, "ship:warspite")).toBe(6);
    expect(fireRowFor(guns).points).toBe(4);
  });
});

describe("the assignment panel", () => {
  it("names a hex for the phasing side only", () => {
    expect(roleRowFor(bn, "close-assault", true)).toEqual({ piece: "u:bn", role: "close-assault", points: 5, target: "C3922" });
    expect(roleRowFor(bn, "close-assault", false)).toEqual({ piece: "u:bn", role: "close-assault", points: 5, target: "" });
    expect(roleRowFor(bn, "anti-armour", true).target).toBe("");
  });

  it("groups rows by unit into assignments, each role only where it has rows", () => {
    const rows = [roleRowFor(bn, "close-assault", true), roleRowFor(tanks, "anti-armour", true), { ...roleRowFor(tanks, "close-assault", true), points: 2 }];
    expect(assignOrder(rows, true)).toEqual({
      "assign-forces": {
        assignments: [
          { piece: "u:bn", close_assault: [{ target: "C3922", points: 5 }] },
          { piece: "u:tanks", anti_armour: [{ target: "C3922", points: 4 }], close_assault: [{ target: "C3922", points: 2 }] },
        ],
      },
    });
    expect(assignOrder([roleRowFor(bn, "close-assault", false)], false)).toEqual({
      "assign-forces": { assignments: [{ piece: "u:bn", close_assault: [{ points: 5 }] }] },
    });
    expect(assignOrder([], true)).toEqual({ "assign-forces": { assignments: [] } });
    expect(committed(rows, "u:tanks")).toBe(6);
    expect(committed(rows, "u:nobody")).toBe(0);
  });
});

describe("the forced retreat panel", () => {
  const name = (id: PieceId) => ({ "u:krrc": "1st KRRC", "u:gds": "3rd Coldstream Guards" })[id] ?? id;
  it("warns about default losses only for this side's actual standing cost", () => {
    const stack = {side:"cw",pieces:["u:gds"]};
    const due = {ok:[{"losses-due":{side:"cw" as const, points:1}}]};
    const delegated = passConsequence(due, name, stack, true, true);
    expect(delegated.text).toContain("Staff will assign default losses if possible");
    expect(delegated.text).toContain("Commanders");
    expect(delegated.button).toBe("Stand with default losses");
    expect(passConsequence(due, name, {...stack,side:"axis"}, true, true).text).not.toContain("Staff");
    expect(passConsequence({hidden:"dice"}, name, stack, true, true).text).not.toContain("Staff");
  });
  it("spells out what Pass does from the engine's preview of it", () => {
    expect(passConsequence({ ok: [{ "losses-due": { side: "cw", points: 3 } }] }, name)).toEqual({
      text: "Standing costs 3 damage. Choose which units take the losses next.",
      button: "Stand and allocate losses",
    });
    expect(passConsequence({ ok: [{ captured: { piece: "Rommel", hex: "C3922" } }] }, name)).toEqual({
      text: "If you stand, the enemy captures Rommel at C3922.",
      button: "Stand and accept capture",
    });
    const paid = passConsequence(
      {
        ok: [
          { "retreat-bought-out": { pieces: ["u:krrc", "u:gds"], short: 2 } },
          { losses: { piece: "u:krrc", points: 2, toe: 4 } },
          { losses: { piece: "u:gds", points: 1, toe: 5 } },
        ],
      },
      name,
    );
    expect(paid).toEqual({
      text: "Pass stands where it is, 2 hexes short of the order, and loses 3 points for it: 1st KRRC 2, 3rd Coldstream Guards 1.",
      button: "Pass: stand and pay",
    });
    expect(passConsequence({ ok: [{ "retreat-bought-out": { pieces: ["u:krrc"], short: 1 } }, { losses: { piece: "u:krrc", points: 1, toe: 0 } }, { eliminated: { piece: "u:krrc" } }] }, name)).toEqual({
      text: "Pass stands where it is, 1 hex short of the order, and 1st KRRC loses 1 point for it; 1st KRRC eliminated.",
      button: "Pass: stand and pay",
    });
    expect(passConsequence({ ok: [] }, name)).toEqual({ text: "Pass stands where it is at no cost: the stack already meets the order.", button: "Pass: stand" });
    expect(passConsequence({ ok: [{ "retreat-bought-out": { pieces: ["hq"], short: 1 } }] }, name)).toEqual({
      text: "Standing leaves the stack 1 hex short. The preview shows no additional losses.", button: "Stand here",
    });
    expect(passConsequence({ ok: [{ losses: { piece: "u:krrc", points: 5, toe: 0 } }, { surrendered: { pieces: ["u:krrc"] } }] }, name)).toEqual({
      text: "Pass surrenders 1st KRRC.",
      button: "Pass: surrender",
    });
    expect(passConsequence({ ok: [{ disorganised: { piece: "u:krrc", dp: 3, level: -3 } }] }, name)).toEqual({
      text: "Pass stands where it is: 1st KRRC takes 3 DP, now cohesion level -3.",
      button: "Pass: stand",
    });
    expect(passConsequence({ illegal: { case: "15.82", reason: "the stack must retreat the full 3 hexes (R-012)" } }, name)).toEqual({
      text: "Pass would be refused: the stack must retreat the full 3 hexes (R-012) (15.82).",
      button: "Pass",
    });
    expect(passConsequence({ hidden: "dice" }, name)).toEqual({ text: "Can't preview Pass: it rolls dice.", button: "Pass" });
    expect(passConsequence({ hidden: "sealed" }, name).text).toContain("sealed");
  });
  it("distinguishes the stack, the hostile sources and the reason for each order", () => {
    const position = { pieces: { t: { side: "cw", location: { hex: "C3921" } } } } as unknown as View;
    const order = { side: "cw" as const, pieces: ["t"], hexes: 3, from: ["C4020", "C4020", "C4021"] };
    const duty = retreatOrderWords({ ...order, reason: "must-attack" }, position);
    expect(duty).toContain("Commonwealth at C3921");
    expect(duty).toContain("Enemy control from C4020, C4021.");
    expect(duty).toContain("separate from the defender’s roll");
    expect(duty).toContain("−4 or better");
    expect(duty).toContain("whole stack");
    expect(retreatOrderWords({ ...order, reason: "must-attack", hexes: 1 })).toContain("Terrain blocked");
    expect(retreatOrderWords({ ...order, reason: "assault-result" })).toContain("Assault from C4020, C4021.");
    expect(retreatOrderWords({ ...order, reason: "withheld" })).toContain("3 disorganisation points");
    expect(retreatOrderWords({ ...order, side: "axis", reason: "rommel-alone", hexes: 1 })).toContain("risks capture");
  });
});

describe("declared enemy zones before sealing assignments", () => {
  const view = {
    to_act: "cw", player_a: "cw", clock: { half: "A", segment: "force-assignment" },
    pending: { sealed: { step: "assign-forces", waiting: ["cw", "axis"] } },
    combat: {}, zoc: { C4020: true, C4021: false, C3018: true },
    campaign_zoc: { cw: ["C3921"] },
    pieces: {
      t: { id: "t", nation: "cw", side: "cw", kind: "combat", unit_type: "Tank Bn-Eq", toe: 7,
        weapons: [{ weapon: "A9", points: 7 }], location: { hex: "C3921" } },
      g: { id: "g", nation: "cw", side: "cw", kind: "combat", unit_type: "Artillery Battalion-Eq", toe: 6,
        weapons: [{ weapon: "18/25-pounders", points: 6 }], location: { hex: "C3921" } },
      foe: { side: "axis", kind: "combat", location: { hex: "C4020" } },
      declined: { side: "axis", kind: "combat", location: { hex: "C4021" } },
      distant: { side: "axis", kind: "combat", location: { hex: "C3018" } },
    }
  } as unknown as Parameters<typeof assignmentRisk>[0];
  const attack = (target: string, points = 1) => assignOrder([{ piece: "t", role: "close-assault", target, points }], true);
  const empty = assignOrder([], true);
  it("keeps the Sollum proposal separate from withholding and its edited draft", () => {
    const sollum = { ...view, zoc: { C4021: true } };
    const rows = [{ piece: "t", role: "close-assault" as const, target: "C4021", points: 1 }];
    const proposal = assignOrder(rows, true);
    const removed = assignOrder(withoutSite(sollum, rows, "C4021"), true);
    const warning = assignmentRisk(sollum, empty);
    expect(warning).toContain("C4021");
    expect(assignmentRisk(sollum, proposal)).toBeNull();
    expect(assignmentRisk(sollum, removed)).toBe(warning);
    expect(assignmentRisk(sollum, assignOrder(rows, true))).toBeNull();
  });
  it("flags an omitted source conditionally, including empty plans and anti-armour alone", () => {
    const risk = assignmentRisk(view, attack("C4021"));
    expect(risk).toContain("C3921");
    expect(risk).toContain("C4020");
    expect(risk).toContain("may have to retreat up to 3 hexes");
    expect(risk).not.toMatch(/C4021|C3018/);
    expect(assignmentRisk(view, empty)).toBe(risk);
    expect(assignmentRisk(view, attack("C4020", 0))).toBe(risk);
    expect(assignmentRisk(view, assignOrder([{ piece: "t", role: "anti-armour", points: 1, target: "C4020" }], true))).toBe(risk);
    expect(assignmentRisk(view, attack("C4020"))).toBeNull();
  });
  it("requires a current declaration, a known affected site, a visible source and eligible friendly troops", () => {
    expect(assignmentRisk({ ...view, zoc: { C4020: false } }, empty)).toBeNull();
    expect(assignmentRisk({ ...view, campaign_zoc: undefined }, empty)).toBeNull();
    expect(assignmentRisk({ ...view, campaign_zoc: { axis: ["C3921"] } }, empty)).toBeNull();
    expect(assignmentRisk({ ...view, pieces: { ...view.pieces, foe: { ...view.pieces.foe, hidden: true } } }, empty)).toBeNull();
    expect(assignmentRisk({ ...view, combat: { pinned: ["t"] } }, empty)).toBeNull();
    expect(assignmentRisk({ ...view, pieces: { ...view.pieces, t: { ...view.pieces.t, toe: 0 } } }, empty)).toBeNull();
  });
  it("lists only the remaining nearby declarations when one of two targets is removed", () => {
    const both = { ...view, zoc: { C4020: true, C4021: true } };
    expect(assignmentRisk(both, empty)).toContain("C4020, C4021");
    const left = assignmentRisk(both, attack("C4021"));
    expect(left).toContain("C4020");
    expect(left).not.toContain("C4021");
  });
  it("also warns Axis infantry facing a declared Commonwealth zone", () => {
    const axis = {
      ...view, to_act: "axis" as const, clock: { ...view.clock, half: "B" as const },
      pending: { sealed: { step: "assign-forces" as const, waiting: ["axis" as const] } },
      campaign_zoc: { axis: ["C4020"] }, zoc: { C3921: true },
      pieces: { ...view.pieces, foe: { ...view.pieces.foe, unit_type: "Infantry Bn-Eq", toe: 1, id: "foe" } }
    };
    expect(assignmentRisk(axis, empty)).toContain("Axis at C4020");
    expect(assignmentRisk(axis, empty)).toContain("C3921");
  });
  it("works in either half without reading opposing orders or forecasting the barrage", () => {
    const second = { ...view, player_a: "axis" as const, clock: { ...view.clock, half: "B" as const } };
    expect(assignmentRisk(second, empty)).toBeTruthy();
    expect(assignmentRisk({ ...view, player_a: "axis" }, empty)).toBeNull();
    expect(assignmentRisk({ ...view, pending: null }, empty)).toBeNull();
    expect(assignmentRisk(view, "pass")).toBeNull();
    expect(assignmentRisk(view, assignOrder([{ piece: "foe", role: "close-assault", target: "C4021", points: 2 }], true))).toBeNull();
    const combat = { get assignments(): never { throw Error("Sealed answer"); }, barraged: { C4020: 1 } };
    expect(assignmentRisk({ ...view, combat }, empty)).toBe(assignmentRisk(view, empty));
  });
});
