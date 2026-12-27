import { expect, test } from "vitest";
import { campaignScore } from "./campaignScore";
import type { VictoryReport } from "./types";

function report(halves: number): VictoryReport {
  return {
    axis: "strategic", cw: null, checked: [], unchecked: [],
    points: {axis: 2322, cw: 870 + Math.floor(halves / 2)},
    withdrawal_halves: halves || undefined,
    scored: [
      {objective:"benghazi", holder:"axis", points:75, hexes:["A4827"]},
      {objective:"tobruk", holder:"axis", points:0, hexes:["C4807"], unsupplied:["defender"]},
      {objective:"Unused production (§64.74)", holder:"axis", points:2247, hexes:[]},
      {objective:"Unused production (§64.74)", holder:"cw", points:870, hexes:[]},
    ],
  };
}
test("Campaign points separate occupation, unsupplied places and unused stock", () => {
  const t = campaignScore(report(0))!;
  expect(t.scores[0]).toMatchObject({side:"axis", territory:75, unused:2247, unready:1, total:2322});
  expect(t.scores[1]).toMatchObject({side:"cw", territory:0, unused:870, unready:0, total:870});
  expect(t.scale).toBe(2322);
});
test("Whole points already include the floor of positive and negative withdrawals", () => {
  for (const h of [-4,-3,-1,0,1,2,5,6]) {
    const t = campaignScore(report(h))!;
    expect(t.scores[1].total).toBe(870+h/2);
    expect(t.scores[1].other).toBe(h/2);
  }
});
test("Automatic wins and other scenarios do not gain a campaign breakdown", () => {
  expect(campaignScore({...report(0),automatic:"64.72"})).toBeNull();
  expect(campaignScore({...report(0),scored:[]})).toBeNull();
  expect(campaignScore({...report(0),points:undefined})).toBeNull();
});
