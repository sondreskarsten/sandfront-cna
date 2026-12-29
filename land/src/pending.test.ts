import { describe, expect, it } from "vitest";
import { pendingGuide, pendingKind, pendingTitle, zocQuestion } from "./pending";
import { readFileSync, readdirSync } from "node:fs";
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
  it("points each interrupt at the matching rule in the packaged reference", () => {
    const directory = new URL("../../sandfront-rules/", import.meta.url);
    const references = new Set<string>();
    for (const file of readdirSync(directory).filter(name => name.startsWith("sandfront_rules_"))) {
      const book = JSON.parse(readFileSync(new URL(file, directory), "utf8"));
      for (const row of book.rules) references.add(row.id);
      for (const id of Object.keys(book.headings ?? {})) references.add(id);
    }
    const guides = all.map(p => pendingGuide(p, "movement"));
    expect(guides.map(g => g[2])).toEqual([
      "59.2", "10.16", "8.5", "12.2", "13.2", "15.82", "32.73", "30.46", "15.83", "16.51", "16.34",
    ]);
    for (const [title, hint, rule] of guides) {
      expect(references.has(rule), rule).toBe(true);
      expect(title).toMatch(/^[A-Z]/);
      expect(hint).not.toContain("pending decision");
    }
    expect(guides[1][0]).toContain("C3922");
    expect(guides[1][1]).toContain("start adjacent");
    expect(guides[5][0]).toContain("2 hexes");
    expect(guides[8][1]).toContain("7 damage");
    expect(guides[9][0]).toContain("C4020");
    expect(guides[10][0]).toContain("C4020");
    expect(pendingGuide(all[8]!, "anti-armour")[2]).toBe("14.43");
    expect(pendingGuide({ "harbour-damage": { side: "axis", points: 4, strike: true } }, null)[2]).toBe("32.74");
    expect(pendingGuide({ sealed: { step: "gun-positions", waiting: ["axis"] } }, null)[2]).toBe("12.1");
    expect(pendingGuide({ sealed: { step: "assign-forces", waiting: ["cw"] } }, null)[2]).toBe("14.12");
    const stopped = pendingGuide({ "declare-zoc": { side: "axis", at_start: false, hexes: ["C3922"] } }, "movement");
    expect(stopped[1]).toContain("move paused");
    expect(stopped[1]).toContain("Declare");
  });

  it("still asks for a draft when only the second side is waiting", () => {
    expect(pendingTitle({ sealed: { step: "assign-forces", waiting: ["cw"] } })).toBe("Draft force assignment · Commonwealth");
    expect(pendingTitle({ sealed: { step: "gun-positions", waiting: ["axis"] } })).toBe("Draft gun positions · Axis");
  });

  it("names every variant", () => {
    expect(all.map(pendingKind)).toEqual(["set-up", "declare-zoc", "reaction", "sealed", "retreat-before-assault", "forced-retreat", "fleet-strike", "harbour-damage", "losses", "patrol-report", "patrol-loss"]);
    expect(all.map(pendingTitle)).toEqual([
      "Set-up · Axis",
      "ZOC declaration · Commonwealth",
      "Reaction · Commonwealth",
      "Draft barrage · Axis",
      "Retreat before assault · Commonwealth",
      "Forced retreat · Commonwealth",
      "Strike on the fleet · Axis",
      "Damage in Alexandria · Axis",
      "Losses · Commonwealth",
      "Answer to a patrol · Axis",
      "Loss to a patrol · Axis",
    ]);
  });
  it("distinguishes terrain, mandatory withdrawal and a lone commander from paid shortfalls", () => {
    const base = all[5]!;
    if (!("forced-retreat" in base)) throw Error("expected the forced retreat fixture");
    const question = (reason: "must-attack" | "rommel-alone", hexes: number) =>
      pendingGuide({ "forced-retreat": { ...base["forced-retreat"], reason, hexes } }, "close-assault");
    expect(question("must-attack", 3)[1]).toContain("3 DP");
    expect(question("must-attack", 3)[2]).toBe("10.36");
    expect(question("must-attack", 1)[1]).not.toContain("3 DP");
    expect(question("must-attack", 1)[2]).toBe("15.34");
    expect(question("rommel-alone", 1)[1]).toContain("capture");
    expect(question("rommel-alone", 1)[2]).toBe("31.0");
  });
  it("throws, not guesses, on a variant it does not know", () => {
    expect(() => pendingKind({ teleport: {} } as unknown as Pending)).toThrow(/unknown pending/);
  });
  it("asks the ZOC question for the moment", () => {
    expect(zocQuestion({ hexes: ["C3922"], at_start: true })).toMatch(/^The movement segment opens.*this hex of yours exerts/);
    expect(zocQuestion({ hexes: ["C3922", "C3721"], at_start: false })).toMatch(/^An enemy stack is about to move.*which of these 2 hexes/);
  });
});
