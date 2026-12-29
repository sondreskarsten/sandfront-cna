import { describe, expect, it } from "vitest";
import { cleanJournal, dutyFor, recordDeployment, recordOrder, windowFor } from "./role-journal";
import type { Order, View } from "./types";

const position = {
  to_act: "axis",
  clock: { game_turn: 12, stage: 2, phase: "movement-combat", half: "A", segment: "movement" },
  pending: { reaction: { side: "axis", eligible: ["private"] } },
} as View;

function support(phase: string): View {
  return { ...position, support: { phase, turn: 11, stage: 3, commands: [
    { id: "private", title: "private" }, { id: "alternative", title: "alternative" },
  ] } as View["support"] };
}

describe("staff duties", () => {
  it("uses the suspended decision's own clock and differentiates sea, land and air", () => {
    expect(windowFor(support("lanes"))).toEqual({ turn: 11, stage: 3 });
    expect(dutyFor(support("lanes"))).toBe("air");
    expect(dutyFor(support("harbour"))).toBe("rear");
    expect(dutyFor(support("convoys"))).toBe("logistics");
    expect(dutyFor({ ...support("convoys"), to_act: "cw" })).toBe("air");
    const orders = ["convoys", "convoy"].map(phase =>
      recordOrder([], support(phase), { campaign: "end" }, "Staff")[0].label);
    expect(orders).toEqual(["Orders closed (Naval convoys)", "Orders closed (Truck transport)"]);
    expect(dutyFor(support("maintenance"), { campaign: "stop.private" })).toBe("rear");
  });

  it("uses pending land decisions and specific accepted orders", () => {
    const v = { ...position, clock: { ...position.clock, phase: "repair" as const, segment: null } };
    expect(dutyFor(v)).toBe("front");
    expect(dutyFor({ ...v, pending: null })).toBe("rear");
    const cases: [Order, string][] = [
      [{ raid: "private" }, "chief"], [{ "declare-initiative": { player_a: "cw" } }, "chief"],
      [{ "release-reserve": { pieces: [] } }, "rear"], [{ "convoy-lanes": { lanes: [] } }, "air"],
      [{ station: { ship: "private", hex: "private" } }, "front"], [{ barrage: { fires: [] } }, "front"],
      [{ "destroy-supply": { hex: "private" } }, "logistics"],
    ];
    for (const [order, duty] of cases) expect(dutyFor(v, order)).toBe(duty);
  });
});

describe("confirmed orders", () => {
  const first = recordOrder([], support("lanes"), { campaign: "private" }, "LLM");
  it("retains neither options nor private fields and rejects untrusted labels", () => {
    expect(first).toEqual([{ side: "axis", duty: "air", turn: 11, stage: 3,
      source: "LLM", label: "Convoy air missions", count: 1 }]);
    const invalid = [
      { side: "toString" }, { duty: "front" }, { source: "bot" }, { label: "private" },
      { turn: 112 }, { stage: 0 }, { count: -1 }, { count: 0.5 }, { count: 31 },
    ];
    expect(cleanJournal([null, ...invalid.map(x => ({ ...first[0], ...x })),
      { ...first[0], id: "private" }])).toEqual(first);
    expect(cleanJournal({})).toEqual([]);
    expect(recordOrder([], { ...position, to_act: null }, "pass", "Human")).toEqual([]);
  });

  it("records both automatic deployments and bounds actions independently without mutating prior receipts", () => {
    const deployed = recordDeployment([], position);
    expect(deployed.map(r => r.side)).toEqual(["axis", "cw"]);
    expect(deployed.every(r => r.duty === "rear" && r.source === "Staff")).toBe(true);
    let log = deployed;
    for (let i = 0; i < 35; i++) log = recordOrder(log, position, "pass", "Computer");
    log = recordOrder(log, position, "pass", "Human");
    expect(log.map(r => [r.side, r.source, r.count])).toEqual([
      ["cw", "Staff", 1], ["axis", "Computer", 29], ["axis", "Human", 1],
    ]);
    expect(deployed.map(r => r.count)).toEqual([1, 1]);
    expect(cleanJournal(log)).toEqual(log);
  });
});

describe("decision receipts", () => {
  function pass(pending: View["pending"]) {
    const v: View = { ...position, pending, clock: { ...position.clock, segment: "close-assault" } };
    return recordOrder([], v, "pass", "Staff")[0].label;
  }

  it("distinguishes default losses, holding position and ordinary passes", () => {
    expect(pass({ losses: { ask: { side: "cw", needed: 2 } } })).toBe("Default losses assigned");
    expect(pass({ "forced-retreat": { side: "axis", pieces: ["private"], hexes: 1, from: ["private"],
      reason: "assault-result", raw: 1, overrun: false } })).toBe("No retreat ordered");
    expect(pass({ "retreat-before-assault": { side: "cw" } })).toBe("Retreat window closed");
    expect(pass(position.pending)).toBe("Reaction declined");
    expect(pass(null)).toBe("Pass (Close assault)");
  });

  it("gives every sealed answer the same receipt and keeps support windows separate", () => {
    const pending: View["pending"] = { sealed: { step: "barrage", waiting: ["axis"] } };
    const v = { ...position, pending };
    const empty = recordOrder([], v, { barrage: { fires: [] } }, "Pasted");
    const fire = recordOrder([], v, { barrage: { fires: [
      { piece: "private", points: 3, target: "private" },
    ] } }, "Pasted");
    expect(fire).toEqual(empty);
    expect(fire[0]).toMatchObject({ source: "Pasted", label: "Sealed response submitted" });
    expect(pass(pending)).toBe("Sealed response submitted");
    expect(recordOrder([], { ...support("air"), pending }, { campaign: "end" }, "Staff")[0].duty).toBe("air");
  });

  it("skips shipping navigation and credits actual crew and cargo orders", () => {
    for (const campaign of ["back", "ship-private", "hold-add-1", "hold-cancel"]) {
      expect(recordOrder([], support("coastal"), { campaign }, "Human")).toEqual([]);
    }
    expect(recordOrder([], support("coastal"), { campaign: "hold-confirm" }, "Human")[0].duty).toBe("logistics");
    for (const campaign of ["crew.join.private", "crew.private.private"]) {
      expect(recordOrder([], support("arrivals"), { campaign }, "Staff")[0])
        .toMatchObject({ duty: "air", label: "Ground crews" });
    }
  });
});
