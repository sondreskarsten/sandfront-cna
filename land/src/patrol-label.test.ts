import { describe, expect, it } from "vitest";
import { patrolLabel } from "./patrol-label";
import type { Order, Piece, View } from "./types";

const route = "Patrol C3822 from C3926";
const hq = "unit:cw:4th-armored-bde-hq";
const tanks = "unit:cw:6-rtr";
const patrol = (...sources: [string, number][]): Order => ({ patrol: { target: "C3822", sources } });
const view = {
  to_act: "cw",
  combined: true,
  pieces: {
    [hq]: { id: hq, side: "cw", kind: "hq", name: "4th Armored Bde HQ", abbreviation: "4", toe: 1 },
    [tanks]: { id: tanks, side: "cw", kind: "combat", name: "6th Royal Tank Regt", unit_type: "Tank Bn-Eq", toe: 10 },
  },
  patrol_options: [
    { piece: hq, hex: "C3926", points: 1, targets: ["C3822"] },
    { piece: tanks, hex: "C3926", points: 2, targets: ["C3822"] },
  ],
} as unknown as View;

describe("patrol suggestions", () => {
  it("distinguishes identical routes and warns when a single loss could take the HQ's last point", () => {
    const orders = [patrol([hq, 1]), patrol([tanks, 1])];
    const before = structuredClone({ view, orders });
    const [first, second] = orders.map(order => patrolLabel(view, order, route));
    expect(first).toBe(`${route} · 4th Armored Bde HQ sends 1 of 1 TOE (last TOE at risk) · 2 fuel, 1 ammo`);
    expect(second).toBe(`${route} · 6th Royal Tank Regt (Tank Bn-Eq) sends 1 of 10 TOE · 2 fuel, 1 ammo`);
    expect({ view, orders }).toEqual(before);
  });

  it("counts the actual dispatch from each source and waives costs with abstract supply", () => {
    const order = patrol([hq, 1], [tanks, 1]);
    const text = patrolLabel(view, order, route);
    expect(text).toContain("4th Armored Bde HQ sends 1 of 1 TOE");
    expect(text).toContain("6th Royal Tank Regt (Tank Bn-Eq) sends 1 of 10 TOE");
    expect(text).toContain("4 fuel, 2 ammo");
    const abstract = patrolLabel({ ...view, combined: false }, order, route);
    expect(abstract).toContain("last TOE at risk");
    expect(abstract).not.toMatch(/fuel|ammo/);
  });

  it("uses the current strength and warns about the whole dispatch from a depleted unit", () => {
    const pieces = { [tanks]: { ...view.pieces[tanks], toe: 2 } };
    const text = patrolLabel({ ...view, pieces }, patrol([tanks, 1], [tanks, 1]), route);
    expect(text).toContain("sends 2 of 2 TOE (all TOE at risk)");
  });

  it("identifies an HQ even with only an abbreviation, without inventing missing strength", () => {
    const pieces = { [hq]: { ...view.pieces[hq], name: null, toe: undefined } };
    const text = patrolLabel({ ...view, pieces }, patrol([hq, 1]), route);
    expect(text).toContain("4 (HQ) sends 1 TOE");
    expect(text).not.toMatch(/at risk|undefined|unit:cw/);
  });

  it("never discloses missing or opposing units, even alongside an own source", () => {
    const enemy: Piece = { ...view.pieces[tanks], side: "axis" };
    const order = patrol([hq, 1], [tanks, 1]);
    expect(patrolLabel({ ...view, pieces: { ...view.pieces, [tanks]: enemy } }, order, route)).toBe(route);
    expect(patrolLabel({ ...view, to_act: null }, order, route)).toBe(route);
    expect(patrolLabel(view, patrol(["unseen", 1]), route)).toBe(route);
  });

  it("preserves unrelated labels including replies to a patrol", () => {
    expect(patrolLabel(view, "pass", "Finish patrols")).toBe("Finish patrols");
    expect(patrolLabel(view, { "take-patrol-loss": { piece: tanks } }, "Take loss")).toBe("Take loss");
  });
});
