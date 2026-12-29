import { expect, it } from "vitest";
import { dutyActions } from "./duty-actions";
import type { Duty } from "./role-journal";
import type { View } from "./types";

const v = {
  to_act: "axis", clock: { phase: "movement-combat", segment: "close-assault" },
  pending: null, pieces: {}, assaults_to_resolve: ["A1001"], anti_armour_releases: [{}],
  raids: [{ id: "raid", title: "Raid" }],
} as unknown as View;

function targets(view: View, role: Duty) {
  return dutyActions(view, role).map(a => a.target);
}
function support(phase: string, ...ids: string[]): View {
  const commands = ids.map((id, priority) => ({ id, title: "Confirm " + id, priority }));
  return { ...v, support: { phase, commands } as View["support"] };
}

it("keeps active assaults separate from raids and pending decisions", () => {
  expect(targets(v, "front")).toEqual(["assault-panel", "release-panel", "phase-controls"]);
  expect(targets(v, "chief")).toEqual(["raids"]);
  const reaction: View = { ...v, pending: { reaction: { side: "axis", eligible: [] } } };
  expect(targets(reaction, "front")).toEqual(["pending"]);
  expect(targets(reaction, "chief")).toEqual([]);
  expect(targets({ ...v, pending: { sealed: { step: "barrage", waiting: ["axis"] } } }, "front"))
    .toEqual(["sealed-panel"]);
  expect(targets({ ...v, to_act: null }, "front")).toEqual([]);
  expect(targets({ ...v, over: { axis: null, cw: null, checked: [], unchecked: [] } }, "front")).toEqual([]);
});

it("routes initiative, setup and available starting stores", () => {
  const initiative: View = { ...v, raids: [], clock: { ...v.clock, phase: "initiative-declaration", segment: null } };
  expect(targets(initiative, "chief")[0]).toBe("initiative-choice");
  const setup: View = { ...v, pending: { "set-up": { side: "axis" } },
    starting_options: [{ piece: "one", hex: "A1001", points: 1, spare: 1 }] };
  expect(targets(setup, "rear")).toEqual(["setup"]);
  expect(targets(setup, "logistics")).toEqual(["equip-unit"]);
  expect(targets(setup, "chief")).toEqual([]);
});

it("respects mixed arrivals, ignores exits and never exposes a suspended decision", () => {
  const view = support("arrivals", "crew.join.a", "divert-b", "order-c", "back", "later", "end");
  expect(dutyActions(view, "air")).toEqual([{
    label: "Review ground crews", target: "support", option: "crew.join.a", detail: "Confirm crew.join.a",
  }]);
  expect(dutyActions(view, "rear").map(a => a.option)).toEqual(["divert-b"]);
  expect(dutyActions(view, "logistics").map(a => a.option)).toEqual(["order-c"]);
  expect(targets(view, "front")).toEqual([]);
  expect(targets(view, "chief")).toEqual([]);
  expect(targets(support("works", "airworks.a", "stop.b"), "rear")).toEqual(["support"]);
});

it("prioritises distinct cargo options without mutating commands or creating orders", () => {
  const view = support("convoys", "custom-1", "dispatch-1", "lane-1", "stage-1", "load-1", "load-2");
  const before = JSON.stringify(view);
  const actions = dutyActions(view, "logistics");
  expect(actions.map(a => a.option)).toEqual(["load-2", "stage-1", "lane-1"]);
  expect(actions.every(a => a.label.startsWith("Review ") && !("order" in a))).toBe(true);
  expect(JSON.stringify(view)).toEqual(before);
  const cw = { ...support("convoys", "recon-1"), to_act: "cw" as const };
  expect(targets(cw, "logistics")).toEqual([]);
  expect(targets(cw, "air")).toEqual(["support"]);
});

it("links a deferring lead to Air without relabelling the owner or opening unrelated desks", () => {
  const view = support("works", "airworks.water.A10", "later", "after-reorganisation", "back", "end");
  view.support!.commands[0].hex = "B4933";
  expect(dutyActions(view, "rear")).toEqual([expect.objectContaining({
    label: "Air · Review B4933", option: "airworks.water.A10", target: "support",
  })]);
  expect(dutyActions(view, "air")[0].label).toBe("Review airfield · B4933");
  expect(dutyActions(view, "chief")).toEqual([]);
  expect(dutyActions(support("works", "later", "after-reorganisation", "back", "end"), "rear")).toEqual([]);
  expect(dutyActions(support("works", "stop.b", "airworks.water.A10"), "rear").map(a => a.option))
    .toEqual(["stop.b"]);
});

it("labels the actual water and flight target options with their own hex", () => {
  const water = support("logistics", "draw-C4102");
  water.support!.commands[0].hex = "C4102";
  expect(dutyActions(water, "logistics")[0].label).toBe("Review water · C4102");
  const air = support("air", "sector.C3814");
  air.support!.commands[0].hex = "C3814";
  expect(dutyActions(air, "air")[0].label).toBe("Review flight target · C3814");
});
