import { expect, test } from "vitest";
import { formatEvent, formatEvents } from "./format";
import type { Event } from "./types";

const roll = (value: number): Event => ({ "die-rolled": { purpose: "initiative", value } });
const won: Event = { "initiative-determined": { holder: "cw", rolled: true } };

test("the initiative holder can give the first move to the other side", () => {
  const lines = formatEvents([roll(2), roll(6), won, { "initiative-declared": { player_a: "axis" } }]);
  expect(lines).toEqual([
    "Axis rolls 2 for initiative.",
    "Commonwealth rolls 6 for initiative.",
    "Commonwealth wins initiative after modifiers.",
    "Axis moves first as Player A.",
  ]);
});

test("rerolls identify a tie only when the engine rolled again", () => {
  const lines = formatEvents([roll(4), roll(4), roll(2), roll(6), won]);
  expect(lines[2]).toBe("Tie after modifiers. Axis rerolls 2 for initiative.");
  expect(formatEvents([roll(2), roll(2), won]).join(" ")).not.toContain("Tie");
});

test("a scenario grant needs no roll and a partial event stream remains unassigned", () => {
  const grant: Event = { "initiative-determined": { holder: "axis", rolled: false } };
  expect(formatEvent(grant)).toBe("The scenario grants initiative to Axis.");
  const weather: Event = { "die-rolled": { purpose: "weather", value: 3 } };
  const partial: Event[] = ["set-up-complete", roll(1), weather, roll(6), won, "rommel-recalled", "bizerta-opened"];
  expect(formatEvents(partial)).toEqual(partial.map(e => formatEvent(e)));
});
