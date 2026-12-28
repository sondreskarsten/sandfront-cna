import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import PhaseControls from "./PhaseControls.svelte";
import PatrolPanel from "./PatrolPanel.svelte";
import { guide } from "./sandfront";
import type { View } from "./types";

const piece = "unit:de:15-krad-bn";
const source = { piece, hex: "C4610", points: 1, targets: ["C4111"] };
const patrol = {
  combined: true,
  to_act: "axis",
  clock: { phase: "patrol", stage: 3, half: "B", segment: null, game_turn: 57 },
  pending: null,
  pieces: { [piece]: { id: piece, kind: "combat", side: "axis", location: { hex: source.hex } } },
  field: { units: { [piece]: { fuel: 0, ammo: 0 } } },
  patrol_options: [],
} as unknown as View;

const controls = (view: View) => render(PhaseControls, {
  props: { view, ticked: [], onorder: () => {} },
}).body;
const panel = (view: View) => render(PatrolPanel, {
  props: { view, onsend: () => {} },
}).body;

describe("patrol decisions", () => {
  it("explains the minimum cost when pricing removed every source", () => {
    const [heading, detail, rule] = guide(patrol);
    expect(heading).toBe("No patrols available");
    expect(detail).toContain("2 fuel and 1 ammo");
    expect(detail).toContain("other orders");
    expect(rule).toBe("16.16");
    expect(panel(patrol)).not.toContain("patrol-panel");
    expect(controls(patrol)).toContain('data-order="pass"');
    expect(controls(patrol)).toContain("Finish patrols");
  });

  it("trusts eligible sources even with no visible carried fuel or ammunition", () => {
    const supplied = { ...patrol, patrol_options: [source] };
    expect(guide(supplied)[0]).toBe("Patrols");
    expect(guide(supplied)[1]).not.toContain("fuel");
    expect(panel(supplied)).toContain("Send patrol");
    expect(controls(supplied)).toContain("Finish patrols");
  });

  it("never infers a shortage from an omitted list, abstract supply or another decision", () => {
    const pending = { ...patrol, pending: { "patrol-report": { side: "axis", count: 1, report: { target: "C4111" } } } } as unknown as View;
    const support = { ...patrol, support: { title: "Convoys", hint: "Review routes", rule: "32.0" } } as unknown as View;
    const repair = { ...patrol, clock: { ...patrol.clock, phase: "repair" as const } };
    for (const v of [
      { ...patrol, patrol_options: undefined }, { ...patrol, combined: false },
      { ...patrol, to_act: null }, pending, support, repair,
    ]) {
      expect(guide(v)[1]).not.toContain("2 fuel");
    }
    expect(controls(pending)).not.toContain("Finish patrols");
    expect(controls(repair)).toContain("Pass");
    expect(controls(repair)).not.toContain("Finish patrols");
  });
});
