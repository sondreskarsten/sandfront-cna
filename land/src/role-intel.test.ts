import { expect, it } from "vitest";
import { roleIntel } from "./role-intel";
import type { Piece, Side, Situation, SituationRow, View } from "./types";

function piece(id: string, hex: string, side: Side = "axis", kind: Piece["kind"] = "combat") {
  return { id, name: id, side, kind, location: { hex }, engaged: false, contact: false } as Piece;
}
function view(): View {
  return { to_act: "axis", clock: { game_turn: 3, stage: 1 }, pieces: {
    a: piece("a", "C4416"), b: piece("b", "C3626", "cw"), c: piece("c", "C4021"),
  }, moved: [], assaults_to_resolve: [], pending: null } as unknown as View;
}
function row(hex: string, alert = false): SituationRow {
  return { title: "Flight", label: "Readiness", detail: "Report", alert, hex };
}
function report(): Situation {
  return { side: "axis", turn: 3, stage: 1, stocks: { ammo: 7, water: 8, stores: 9, fuel: 10 },
    aircraft: 24, ready: 19, trucks: 13, pages: { ground: [], works: [], supplies: [], transport: [],
      air: [row("C4416"), row("C4416"), row("Malta", true), row("C4021", true)] } };
}
const duties = ["chief", "logistics", "rear", "air", "front"] as const;
it.each(duties)("keeps %s brief and side specific", duty => {
  const v = view();
  const axis = roleIntel(v, duty, null);
  v.to_act = "cw";
  const cw = roleIntel(v, duty, null);
  expect(axis.focus).not.toBe(cw.focus);
  for (const result of [axis, cw]) {
    expect(result.metrics).toHaveLength(3);
    expect(result.focus.length).toBeLessThanOrEqual(115);
  }
  v.to_act = null;
  expect(roleIntel(v, duty, report()).sites).toEqual([]);
});
it("counts engineering orders once across several sites, excluding damage, stale and opposing reports", () => {
  const v = view(), r = report();
  v.combined = true;
  r.engineeringProjects = 1;
  r.pages.works = ["C4416", "C4021", "C4415"].map(hex=>({...row(hex), label:"Under way"}));
  r.pages.works.push({...row("C4021", true), label:"Damaged"});
  const count = () => roleIntel(v, "rear", r).metrics.find(m=>m.label==="Projects")?.value;
  expect(count()).toBe("1");
  expect(roleIntel(v, "rear", r).sites.map(s=>s.hex)).toHaveLength(3);
  r.side="cw";
  expect(count()).toBe("—");
  r.side="axis";r.stage=2;
  expect(count()).toBe("—");
  v.combined=false;
  expect(count()).toBe("0");
});
it("rejects old or opposing reports and prioritises distinct mapped air bases", () => {
  const v = view(), r = report();
  v.combined = true;
  expect(roleIntel(v, "air", r).sites.map(s => s.hex)).toEqual(["C4416", "C4021"]);
  for (const bad of [{ ...r, side: "cw" as const }, { ...r, stage: 2 }, { ...r, turn: 2 }]) {
    expect(roleIntel(v, "air", bad)).toEqual(roleIntel(v, "air", null));
    expect(roleIntel(v, "logistics", bad)).toEqual(roleIntel(v, "logistics", null));
  }
  expect(roleIntel(v, "logistics", r).metrics.map(m => m.value)).toEqual(["13", "10", "8"]);
});
it("only presents patrol orders from a visible friendly actor", () => {
  const v = view();
  v.pieces.a.hidden = true;
  v.raids = ["a", "b", "c"].map(id => ({ id: id + ".dump.C4414", title: id, hex: "C4414" }));
  expect(roleIntel(v, "chief", null).sites.map(s => s.title)).toEqual(["c"]);
});
it("keeps enemy load, prisoner and recovery figures out of Land summaries", () => {
  const v = view();
  for (const p of Object.values(v.pieces)) {
    p.kind = "supply-unit";
    p.load = { fuel: 9, ammo: 1 };
  }
  v.prisoners = { axis: { C4414: 3 }, cw: { C4021: 9 } };
  v.broken_down = { C3626: [{ side: "cw", weapon: "tank", points: 2 }] };
  expect(roleIntel(v, "logistics", null).metrics.map(m => m.value)).toEqual(["2", "18", "2"]);
  expect(roleIntel(v, "rear", null).sites.map(s => s.hex)).toEqual(["C4414"]);
});
it("prioritises reactions and interrupted movement ahead of routine positions", () => {
  const v = view();
  v.pieces.d = piece("d", "C4414");
  v.pieces.e = piece("e", "C3626");
  v.pieces.f = piece("f", "A2802");
  v.pending = { reaction: { side: "axis", eligible: ["b", "f"] } };
  const result = roleIntel(v, "front", null);
  expect(result.sites).toHaveLength(5);
  expect(result.sites[0].title).toBe("f");
  v.pending = null;
  v.paused = { pieces: ["d"], start: "C4416" };
  expect(roleIntel(v, "front", null).sites[0].title).toBe("d");
});

it("filters active squadrons while counting off-map and shared-base squadrons separately", () => {
  const v = view(), r = report();
  v.pieces.d = piece("d", "A2802", "axis", "ground-support");
  r.pages.air.push(row("C4416", true));
  for (const filter of ["ready", "prep"] as const) {
    const info = roleIntel(v, "air", r, filter);
    expect(info.airCounts).toEqual({ ready: 2, prep: 3 });
    expect(info.sites.map(s => s.hex)).toEqual(filter === "ready" ? ["C4416"] : ["C4021", "C4416"]);
    expect(info.sites.every(s => s.alert === (filter === "prep"))).toBe(true);
  }
  expect(roleIntel(v, "air", { ...r, side: "cw" }, "ready").airCounts).toBeUndefined();
});
it("keeps a blocked port, actual stocks and a truck site ahead of ration alerts", () => {
  const v = view(), r = report();
  v.harbours = [{ hex: "A2802", name: "Port", blocked: true, mined: false, level: 0, max: 1 }];
  r.pages.supplies = ["C4416", "C4414", "C3626"].map(hex => ({ ...row(hex), detail: "10 fuel" }));
  r.pages.transport = [{ ...row("C4021"), title: "3 medium trucks" }];
  r.pages.ground = [{ ...row("C4416", true), id: "a", label: "Half rations" }];
  const info = roleIntel(v, "logistics", r);
  expect(info.sites[0].detail).toContain("Blocked");
  expect(info.sites[1].detail).toContain("10 fuel");
  expect(info.sites[2].title).toBe("3 medium trucks");
});
it("ranks contacts, halts and spent CP without attributing side-level combat to units", () => {
  const v = { ...view(), halted: ["c", "b"], stage_record: { fought: ["axis"] } };
  v.pieces.d = { ...piece("d", "A2802"), cp_spent: 7 };
  v.pieces.e = { ...piece("e", "C4414"), contact: true };
  const r = report();
  r.pages.ground = [{ ...row("C4416", true), id: "a", label: "Half rations" }];
  const info = roleIntel(v, "front", r);
  expect(info.sites.map(s => s.title)).toEqual(["e", "c", "d", "a"]);
  expect(info.sites[1].detail).toContain("Halted");
  expect(info.sites[2].detail).toContain("7 CP spent");
  expect(info.focus).toContain("Axis fired");
  expect(info.metrics.map(m => m.value)).toEqual(["1", "1", "1"]);
  expect(JSON.stringify(info.sites)).not.toMatch(/fought|rations/);
});
it("promotes the visiting commander’s dump without losing the truck at the same hex or later sites", () => {
  const v = view(), r = report();
  v.to_act = r.side = "cw";
  v.combined = true;
  const detail = "575 stores · 950 ammo · 1758 fuel · 50 water";
  r.pages.supplies = ["C4416", "C4414", "C3626", "A2802"].map(hex => row(hex));
  r.pages.supplies.push({ ...row("C4807"), title: "Tobruk", detail });
  r.pages.transport = [{ ...row("C4807"), title: "Truck group" }];
  const normal = roleIntel(v, "logistics", r).sites;
  const visit = roleIntel(v, "logistics", r, undefined, "C4807").sites;
  expect(normal).toHaveLength(5);
  expect(visit[0]).toMatchObject({ hex: "C4807", title: "Dump · Tobruk", detail, alert: false, more: [{title: "Truck group"}] });
  expect(visit.slice(1)).toEqual(normal.slice(0, 4));
});
it("focus cannot bypass visibility, report freshness, map bounds or air filters", () => {
  const v = view(), r = report();
  v.combined = true;
  v.field = { markers: [{ hex: "C4807", ammo: 950, dump: 950 }], units: {}, pins: [] };
  r.pages.supplies = [row("C4807"), row("unknown")];
  for (const bad of [null, { ...r, side: "cw" as const }, { ...r, turn: 4 }, { ...r, stage: 2 }]) {
    expect(roleIntel(v, "logistics", bad, undefined, "C4807").sites).toEqual([]);
  }
  expect(roleIntel(v, "logistics", r, undefined, "unknown")).toEqual(roleIntel(v, "logistics", r));
  expect(roleIntel(v, "air", r, "ready", "C4021")).toEqual(roleIntel(v, "air", r, "ready"));
  v.pieces.a.hidden = true;
  expect(roleIntel(v, "front", r, undefined, "C4416").sites.map(s => s.hex)).toEqual(["C4021"]);
});

it.each(["axis", "cw"] as const)("%s distinguishes a guarded camp from a full escort", side => {
  const v = view();
  v.to_act = side;
  v.combined = true;
  v.prisoners = { [side]: { C4416: 5, C4021: 6 } };
  v.guards = { [side]: { C4416: 1, C4021: 1 } };
  v.broken_down = { C4021: [{ side, weapon: "tank", points: 2 }] };
  const info = roleIntel(v, "rear", null);
  expect(info.focus).toContain("C or J");
  expect(info.sites[0]).toMatchObject({ hex: "C4021", alert: true, more: [{ title: "Vehicle recovery" }] });
  expect(info.sites[0].detail).toContain("1/2 guards to march all · 1 short");
  expect(info.sites[0].detail).not.toContain("Unguarded");
  expect(info.sites[1]).toMatchObject({ hex: "C4416", alert: false });
  expect(info.sites[1].detail).toContain("1/1 guards to march all");
  v.guards[side]!.C4021 = 2;
  v.marched = ["C4021"];
  expect(roleIntel(v, "rear", null).sites.find(s=>s.hex==="C4021")!.detail).toContain("Already marched");
  v.fresh_prisoners = { [side]: { C4416: 3 } };
  expect(roleIntel(v, "rear", null).sites[0].detail).toContain("3 just taken");
});

it("keeps stacked commanders, reaction, assault and troop reports distinct", () => {
  const v = view();
  v.pieces.a.kind = "hq";
  v.pieces.a.engaged = true;
  v.pieces.d = { ...piece("d", "C4416"), contact: true };
  v.pieces.e = { ...piece("e", "C4416"), contact: true, hidden: true };
  v.pieces.f = { ...piece("f", "C4416", "cw"), contact: true };
  expect(roleIntel(v, "chief", null).sites[0]).toMatchObject({ title: "a", more: [{title: "d"}] });
  v.assaults_to_resolve = ["C4416"];
  v.pending = { reaction: { side: "axis", eligible: ["d"] } };
  expect(roleIntel(v, "front", null).sites[0]).toMatchObject({
    title: "d", more: [{title: "Close assault"}, {title: "a"}],
  });
});

it("preserves every ready squadron at a shared base and all matching locations", () => {
  const r = report();
  r.pages.air = ["C4416","C4416","C4416","C4414","C3626","A2802","C4807"].map((h,i) =>
    ({ ...row(h,i===1), title: "Flight "+i }));
  const result = roleIntel(view(), "air", r, "ready");
  expect(result.sites).toHaveLength(5);
  expect(result.sites[0]).toMatchObject({ title:"Flight 0", more:[{ title:"Flight 2" }] });
  expect(result.airCounts).toEqual({ ready:6, prep:1 });
});
