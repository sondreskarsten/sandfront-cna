import { expect, it } from "vitest";
import { stacks } from "./counters";
import type { View } from "./types";

it("keeps a recalled commander off the map until he returns", () => {
  const leader = { id: "unit:de:rommel", kind: "commander", location: { hex: "C2004" } };
  const escort = { id: "escort", kind: "combat", location: { hex: "C2004" } };
  const v = { pieces: { [leader.id]: leader, escort }, rommel_recalled: true } as unknown as View;
  expect(stacks(v).get("C2004")).toEqual([escort]);
  v.rommel_recalled = false;
  leader.location = { hex: "C2006" };
  expect(stacks(v).get("C2006")).toEqual([leader]);
});
