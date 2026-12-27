import { describe, expect, it } from "vitest";
import { checkPrisonerOrder, escortPlan, marchable, prisonersAt, uncoveredAfterRelease, type PrisonerPreview } from "./prisoners";
import type { PreviewResult, View } from "./types";

const view = {
  to_act: "axis",
  clock: { phase: "truck-convoy" },
  prisoners: { axis: { C4021: 12, C4120: 5 }, cw: { C4021: 3 } },
  marched: ["C4120"],
} as unknown as View;

describe("prisoners in a hex", () => {
  it("lists each captor's points there, open to both sides (28.1x)", () => {
    expect(prisonersAt(view, "C4021")).toEqual([
      { side: "axis", points: 12 },
      { side: "cw", points: 3 },
    ]);
    expect(prisonersAt(view, "C4022")).toEqual([]);
    expect(prisonersAt({ ...view, prisoners: undefined }, "C4021")).toEqual([]);
  });
});

describe("prisoners just taken", () => {
  it("may be placed at once, whatever the phase (28.12)", () => {
    const taken = { ...view, clock: { ...view.clock, phase: "movement-combat" }, fresh_prisoners: { axis: { C4120: 3 } } } as View;
    expect(marchable(taken)).toEqual([{ hex: "C4120", points: 3 }]);
    expect(marchable({ ...taken, to_act: "cw" })).toEqual([]);
  });
});

describe("guard and march previews", () => {
  const order = { "release-guards": { piece: "unit:it:viii-libyan-bn", points: 3 } };
  function answer(preview: PrisonerPreview) {
    return new Promise<string | null>(resolve => checkPrisonerOrder(preview, "axis", order, resolve));
  }

  it("keeps validation separate from projected events and protected results", async () => {
    expect(await answer(async () => ({ ok: [] }))).toBeNull();
    expect(await answer(async () => ({ hidden: "dice" }))).toBeNull();
    expect(await answer(async () => ({ hidden: "sealed" }))).toMatch(/sealed/);
    expect(await answer(async () => { throw new Error("offline"); })).toMatch(/check the order/);
    expect(await answer(async () => ({
      illegal: { case: "28.22", reason: "0 guard points of unit:it:viii-libyan-bn stand in C4021, not 3" },
    }))).toBe("Choose the unit that posted these guards or return fewer (§28.22)");
  });

  it("drops approval from an earlier unit or route after the view changes", async () => {
    let complete!: (result: PreviewResult) => void;
    const pending = new Promise<PreviewResult>(resolve => { complete = resolve; });
    const updates: Array<string | null> = [];
    const cancel = checkPrisonerOrder(() => pending, "axis", order, result => updates.push(result));
    cancel();
    complete({ ok: [] });
    await pending;
    expect(updates).toEqual([]);
  });
});

describe("prisoners that may march", () => {
  it("prices started groups of five and warns about leaving the rest (28.17, 28.24)", () => {
    const camp = { ...view, guards: { axis: { C4021: 2 }, cw: { C4021: 4 } } };
    expect(escortPlan(camp, "C4021", 10)).toEqual({
      available: 2, needed: 2, remaining: 2, atCamp: 0, exposed: 2, campStores: 3, guardStores: 4,
    });
    expect(escortPlan(camp, "C4021", 5)?.exposed).toBe(0);
    expect(escortPlan(camp, "C4021", 11)?.needed).toBe(3);
    for (const n of [0, -1, 2.5, 13, NaN]) expect(escortPlan(camp, "C4021", n)).toBeNull();
    expect(uncoveredAfterRelease(camp, "C4021", 1)).toBe(0);
    expect(uncoveredAfterRelease(camp, "C4021", 2)).toBe(12);
    expect(uncoveredAfterRelease({ ...camp, marched: ["C4021"] }, "C4021", 1)).toBe(7);
    expect(uncoveredAfterRelease({ ...camp, to_act: "cw" }, "C4021", 4)).toBe(3);
  });
  it("never counts the same guard at camp and on the march", () => {
    const camp = { ...view, guards: { axis: { C4021: 3 }, cw: { C4021: 1 } } };
    for (const [points, needed, atCamp, exposed] of [
      [12, 3, 0, 0], [11, 3, 0, 1], [10, 2, 1, 0], [6, 2, 1, 0], [5, 1, 2, 0], [1, 1, 2, 0],
    ]) {
      const plan = escortPlan(camp, "C4021", points)!;
      expect(plan).toMatchObject({ needed, atCamp, remaining: 12 - points, exposed });
      expect(plan.needed + plan.atCamp!).toBe(plan.available);
    }
    const cw = { ...camp, to_act: "cw" as const };
    expect(escortPlan(cw, "C4021", 2)).toMatchObject({ needed: 1, atCamp: 0, exposed: 1 });
    expect(escortPlan(cw, "C4021", 4)).toBeNull();
    expect(escortPlan(view, "C4021", 5)).toMatchObject({ needed: 1, atCamp: null, exposed: 0 });
  });
  it("are the side to act's, in its truck convoy phase, not yet marched in (28.13)", () => {
    expect(marchable(view)).toEqual([{ hex: "C4021", points: 12 }]);
  });

  it("are none outside phase H or with nobody to act", () => {
    expect(marchable({ ...view, clock: { ...view.clock, phase: "rail" } })).toEqual([]);
    expect(marchable({ ...view, to_act: null })).toEqual([]);
  });
});
