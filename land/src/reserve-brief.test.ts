import { expect, it } from "vitest";
import { render } from "svelte/server";
import ReserveBrief from "./ReserveBrief.svelte";
import { reserveBrief } from "./reserve-brief";
import type { Piece, Situation, View } from "./types";

function piece(id: string, location: Piece["location"], extra: Partial<Piece> = {}) {
  return { id, name: id, side: "axis", kind: "combat", location, ...extra } as Piece;
}
function position() {
  return {
    to_act: "axis", clock: { game_turn: 26, stage: 3, phase: "movement-combat", segment: "movement" },
    pieces: {
      box: piece("Box unit", { box: "tripoli" }, { landed: true }),
      road: piece("Column", { transit: { from: "tunis", to: "gabes", done: 2 } }),
      field: piece("In reserve", { hex: "C4416" }, { reserve: "I" }),
      tray: piece("Waiting", { pending: {} }),
      enemy: piece("Opposing unit", { box: "malta" }, { side: "cw", landed: true }),
    },
    tripoli: { lots: [{ weapon: "Tracked", stage: 3, points: 5, towed: 3 }], rolled: [], repaired: { Armour: 2 } },
    repaired: { axis: { C4416: { Gun: 1 } }, cw: { C4414: { Rifle: 6 } } },
    lanes: [{ lane: 6, port: "Benghazi", hex: "A4827", planned: [{ turn: 27, stage: 3 }], sailing: [1] }],
  } as unknown as View;
}
function report(): Situation {
  return { side: "axis", turn: 26, stage: 3, trucks: 0, aircraft: 0, ready: 0,
    production: ["0 scheduled · 0 in training or transit · 0 trained"],
    stocks: { fuel: 0, stores: 3, ammo: 8, water: 6 },
    pages: { ground: [], works: [], air: [], transport: [], supplies: [
      { hex: "Tripoli", title: "Tripoli depot", detail: "3 stores", label: "", alert: false },
    ] } };
}
const show = (view: View, report: Situation | null = null, planning = false) =>
  render(ReserveBrief, { props: { view, report, planning, locate() {}, boxes() {}, review() {} } }).body;

it("keeps seven boxes, movement progress, placement, landed flags and field reserves distinct", () => {
  const v = position(), before = structuredClone(v);
  const b = reserveBrief(v, null)!;
  expect(b.boxes).toHaveLength(7);
  expect(b.empty).toHaveLength(6);
  expect(b.transit).toEqual([{ name: "Column", route: "Tunis → Gabes", done: 2 }]);
  expect(b.landed.map(p => p.name)).toEqual(["Box unit"]);
  expect(b.reserves.map(p => p.name)).toEqual(["In reserve"]);
  const html = show(v);
  expect(html).toContain("Planned · T27 · stage 3");
  expect(html).toContain("Sailing · stage 1");
  expect(html).toContain("forces-boxes");
  expect(html).toContain("Centre map on A2802");
  expect(html).not.toMatch(/Waiting|Opposing unit|Rifle|Centre map on Tripoli|data-order=/);
  expect(v).toEqual(before);
});

it("hides the other command, closed positions and stale reports", () => {
  const v = position();
  const cw = show({ ...v, to_act: "cw" }, report());
  expect(cw).toContain("Opposing unit");
  expect(cw).not.toMatch(/Tracked|Armour|Box unit|Benghazi|Column|Tripoli depot|trained|forces-boxes/);
  expect(show({ ...v, to_act: null })).not.toContain("reserve-brief");
  expect(reserveBrief({ ...v, over: {} as View["over"] }, report())).toBeNull();
  for (const old of [{ ...report(), stage: 1 }, { ...report(), turn: 25 }])
    expect(show(v, old)).toEqual(show(v));
});

it("distinguishes a reported zero from no production module and respects the support clock", () => {
  const v = position();
  expect(show(v, report())).toContain("0 trained");
  expect(show(v)).toContain("No production report");
  v.support = { phase: "production", key: "production", turn: 25, stage: 3,
    lines: ["2 trained"], commands: [], title: "Production planning", hint: "", rule: "20.0" };
  const html = show(v, { ...report(), turn: 25 });
  expect(html).toContain("Tripoli depot");
  expect(html).toContain("2 trained");
  expect(html).not.toMatch(/forces-boxes|0 trained/);
  expect(show(v, report())).not.toContain("Tripoli depot");
  expect(show(v, null, true)).not.toContain("forces-review");
});

it("opens only the existing movement or setup route and keeps shared spares per option", () => {
  const v = position();
  v.pieces = { island: piece("Not on the road", { box: "crete" }) };
  expect(show(v)).not.toContain("forces-boxes");
  const setup = position();
  setup.pending = { "set-up": { side: "axis" } };
  setup.starting_options = [{ piece: "field", hex: "C4416", points: 1, spare: 0 },
    { piece: "enemy", hex: "C4416", points: 1, spare: 765 }];
  expect(show(setup)).toContain("Show placement tray");
  expect(show(setup)).toContain("0 spare");
  expect(show(setup)).not.toContain("765");
  expect(show({ ...setup, combined: true })).not.toContain("Spare capacity");
  expect(show(setup, null, true)).not.toMatch(/forces-boxes|forces-review/);
});

it("shows actual receipts only in the convoy window and keeps them inside the reported total", () => {
  const v = position();
  v.field = { markers: [{ hex: "C4416", received: { ammo: 2 } }], units: {}, pins: [] };
  expect(show(v, report())).not.toContain("Received this stage");
  v.support = { phase: "convoy", key: "logistics", turn: 26, stage: 3,
    lines: [], commands: [], title: "Truck transport", hint: "", rule: "5.2" };
  expect(show(v, report())).toContain("Received this stage");
  expect(reserveBrief(v, report())?.stock?.ammo).toBe(8);
});
