import { expect, it, vi } from "vitest";
import { dutyChoices } from "./duty-choices";
import type { View } from "./types";
const v={to_act:"axis",clock:{phase:"movement-combat",segment:"close-assault"},
  pieces:{},pending:null,assaults_to_resolve:[],anti_armour_releases:[]} as unknown as View;
const advance={"phase-started":{clock:{segment:"reserve-release"}}};
const preview=()=>JSON.stringify({ok:[advance]});

it("requires an unambiguous reserve handover before showing Finish assaults",()=>{
  expect(dutyChoices(v,preview)).toEqual([{label:"Finish assaults",order:"pass"}]);
  for(const answer of [{hidden:"dice"},{hidden:"sealed",ok:[advance]},{illegal:{}},
    {ok:[]},{ok:[advance,{}]},{ok:[{"phase-started":{clock:{segment:"movement"}}}]}])
    expect(dutyChoices(v,()=>JSON.stringify(answer))).toEqual([]);
});

it("leaves combat choices and placements to their own controls",()=>{
  const probe=vi.fn(preview);
  for(const state of [{support:{}},{pending:{losses:{}}},{over:{}},{paused:{}},
      {fresh_prisoners:{axis:{C4017:1}}},{assaults_to_resolve:["C4021"]},
      {anti_armour_releases:[{}]},{rommel_return_options:["r"]},{to_act:null}])
    expect(dutyChoices({...v,...state} as View,probe)).toEqual([]);
  expect(probe).not.toHaveBeenCalled();
});

it("tests each initiative and reserve exit separately without issuing an order",()=>{
  const initiative={...v,clock:{...v.clock,phase:"initiative-declaration" as const,segment:null}};
  expect(dutyChoices(initiative,preview).map(c=>c.order)).toEqual([
    {"declare-initiative":{player_a:"axis"}},{"declare-initiative":{player_a:"cw"}}]);
  const reserve={...v,clock:{...v.clock,segment:"reserve-release" as const}};
  expect(dutyChoices(reserve,o=>o==="pass"?'{"illegal":{}}':preview()).map(c=>c.order)).toEqual(["end-segment"]);
  const held={...reserve,pieces:{a:{side:"axis",reserve:"I"}}} as unknown as View;
  expect(dutyChoices(held,preview)).toEqual([]);
});
