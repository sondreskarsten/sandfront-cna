import { describe, expect, it } from "vitest";
import { render } from "svelte/server";
import type { View } from "./types";
import PhaseControls from "./PhaseControls.svelte";
import StackPanel from "./StackPanel.svelte";
import StartingStores from "./StartingStores.svelte";
import { convoyLoad, withinAllocation, transportChoices } from "./supply-transport";

const trucks = { light: 5, medium: 20, heavy: 12 };
const id = "supply:axis:1";
const row = { pool: 2, hex: "C4807", trucks, eliminated: false };
function scene(held = 0, kind = "supply-unit") {
  return {
    clock: { phase: "organisation", stage: 1, game_turn: 1 }, to_act: "axis", pending: null,
    moved: [], zoc: {}, continuing: [], shifted: [], combat: {}, assaults_to_resolve: [],
    pieces: { [id]: { kind, id, side: "axis", location: { hex: "C4807" }, motorised: held } },
    supply_convoys: { axis: [{ ...row, hex: "C4321" }, { ...row, eliminated: true }, row] },
  } as unknown as View;
}
const controls = (view: View, ticked = [id]) => render(PhaseControls, {
  props: { view, ticked, locate: () => {}, onorder: () => {} },
}).body;

describe("Land supply transport", () => {
  it("offers optional setup even after all other purchases have been spent", () => {
    const view = { ...scene(), starting_truck_options: [{ pool: 2, area: "Libya", remaining: trucks, example: "C4807" }] };
    const html = render(StartingStores, { props: { view, active: false, hex: null, locate: () => {},
      check: async () => null, send: async () => true } }).body;
    expect(html).toContain("Stage trucks");
    expect(html).not.toContain("Form supply unit");
    expect(convoyLoad(trucks)).toEqual({ light: 0, medium: 18, heavy: 12 });
    expect(withinAllocation(trucks, trucks)).toBe(true);
    for (const heavy of [13, 1.5, -1, NaN]) expect(withinAllocation({ ...trucks, heavy }, trucks)).toBe(false);
    expect(withinAllocation({ light: 0, medium: 0, heavy: 0 }, trucks)).toBe(false);
  });

  it("preserves row IDs, shows actual spend and routes to the unit from the map", () => {
    expect(controls(scene(), [])).toContain("Manage supply trucks · C4807");
    const html = controls(scene());
    expect(html).toContain("Convoy 3 · C4807");
    expect(html).toContain("Assign 20 medium and 10 heavy");
    expect(html).not.toContain("Convoy 1");
    expect(html).not.toContain("Attach motorisation");
    expect(controls(scene(29))).toContain("1 short");
    expect(controls(scene(30))).toContain("Returns add 30 medium");
    expect(transportChoices(scene(5, "dummy-supply-unit"), id)[0].take).toBe(1);
  });

  it("identifies the same receiver on the unit and convoy, only for its own seat", () => {
    const stack = (view: View) => render(StackPanel, { props: { view, hex: row.hex } }).body;
    for (const held of [0, 29, 30, 32]) {
      const v = scene(held);
      const label = "Supply 1 · " + held + "/30";
      expect(controls(v)).toContain(label);
      expect(stack(v)).toContain(label);
      expect(stack({ ...v, to_act: "cw" })).not.toContain("supply-transport-held");
    }
    const loaded = controls(scene(32));
    expect(loaded).toContain("Transport ready");
    expect(loaded).toContain("combat escort");
    expect(loaded).not.toContain("Ready to move");
    expect(stack(scene(5, "dummy-supply-unit"))).toContain("Dummy 1 · 5/6");
  });

  it("offers the missing local points only when an incomplete load is affordable", () => {
    const stock = { motorisation: { axis: { C4807: 25 } } };
    expect(controls({ ...scene(5), ...stock })).toContain("Complete transport · 25 from hex");
    expect(controls({ ...scene(4), ...stock })).not.toContain("Complete transport");
    expect(controls({ ...scene(30), ...stock })).not.toContain("Complete transport");
    expect(controls({ ...scene(5, "dummy-supply-unit"), ...stock })).toContain("Complete transport · 1 from hex");
  });

  it("never presents another side's trucks, unrelated phases or unusable rows", () => {
    const v = scene();
    expect(transportChoices({ ...v, to_act: "cw" }, id)).toEqual([]);
    expect(transportChoices({ ...v, combined: true }, id)).toEqual([]);
    expect(transportChoices({ ...v, clock: { ...v.clock, phase: "rail" } }, id)).toEqual([]);
    expect(transportChoices(scene(0, "combat"), id)).toEqual([]);
    const light = { ...v, supply_convoys: { axis: [{ ...row, trucks: { light: 10, medium: 0, heavy: 0 } }] } };
    expect(transportChoices(light, id)).toEqual([]);
    const back = { ...light, pieces: scene(1).pieces };
    expect(transportChoices(back, id)[0]).toMatchObject({ take: 0, held: 1, free: 0 });
    expect(controls(back)).toContain("return-convoy");
    expect(controls(back)).not.toContain("assign-convoy");
  });
});
