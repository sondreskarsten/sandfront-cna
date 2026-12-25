import { describe, expect, it } from "vitest";
import { pendingKind, pendingTitle, zocQuestion } from "./pending";
import type { PatrolReport, Pending } from "./types";

const report: PatrolReport = { side: "cw", target: "C4020", sources: [], killed: 0, captured: 0, objective_die: 0, objective_killed: 0, objective_captured: 0 };
const all: Pending[] = [
  { "set-up": { side: "axis" } },
  { "declare-zoc": { side: "cw", hexes: ["C3922"], at_start: true } },
  { reaction: { side: "cw", eligible: ["unit:cw:4-rha"] } },
  { sealed: { step: "barrage", waiting: ["axis", "cw"] } },
  { "retreat-before-assault": { side: "cw" } },
  { "forced-retreat": { side: "cw", pieces: [], hexes: 2, from: ["C4021"], reason: "assault-result", raw: 3, overrun: false } },
  { "fleet-strike": { side: "axis" } },
  { "harbour-damage": { side: "axis", points: 3, strike: false } },
  { losses: { ask: { side: "cw", needed: 7 } } },
  { "patrol-report": { side: "axis", count: 2, report } },
  { "patrol-loss": { side: "axis", pieces: [], report } },
];

describe("pending", () => {
  it("names every variant", () => {
    expect(all.map(pendingKind)).toEqual(["set-up", "declare-zoc", "reaction", "sealed", "retreat-before-assault", "forced-retreat", "fleet-strike", "harbour-damage", "losses", "patrol-report", "patrol-loss"]);
    expect(all.map(pendingTitle)).toEqual([
      "Set-up · Axis",
      "ZOC declaration · Commonwealth",
      "Reaction · Commonwealth",
      "Sealed barrage · Axis",
      "Retreat before assault · Commonwealth",
      "Forced retreat · Commonwealth",
      "Strike on the fleet · Axis",
      "Damage in Alexandria · Axis",
      "Losses · Commonwealth",
      "Answer to a patrol · Axis",
      "Loss to a patrol · Axis",
    ]);
  });
  it("throws, not guesses, on a variant it does not know", () => {
    expect(() => pendingKind({ teleport: {} } as unknown as Pending)).toThrow(/unknown pending/);
  });
  it("asks the ZOC question for the moment", () => {
    expect(zocQuestion({ hexes: ["C3922"], at_start: true })).toMatch(/^The movement segment opens.*this hex of yours exerts/);
    expect(zocQuestion({ hexes: ["C3922", "C3721"], at_start: false })).toMatch(/^An enemy stack is about to move.*which of these 2 hexes/);
  });
});
