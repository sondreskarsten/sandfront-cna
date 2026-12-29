import { expect, it } from "vitest";
import { allowance, bookedAt, cargoMenu, stageRoom, tons } from "./convoy-map";
import type { LaneRow, TheatrePhase } from "./types";

const lane: LaneRow = {lane:6,origin:"Italy",port:"Tobruk",hex:"C4807",planned:[],searched:null,cover:0,attacked:false};
const phase = (ids:string[]):TheatrePhase=>({
  phase:"convoys",key:"convoys",title:"Naval convoys",rule:"60.37",hint:"",
  lines:["Turn 1 · B · die 2 · 9987.5 t left of 10000 t"],turn:1,stage:1,
  commands:ids.map(id=>({id,title:id}))
});

it("reports booked lift from the engine quote and omits an unknown or inconsistent allowance",()=>{
  const q=allowance(phase([]).lines,1)!;
  expect(tons(q.left)).toBe("9,987.5 t");
  expect(q.booked).toBeCloseTo(0.125);
  expect(allowance(phase([]).lines,2)).toBeUndefined();
  expect(allowance(["Turn 1 · B · die 2 · 10 t left of 2 t"],1)).toBeUndefined();
  expect(allowance(["Turn 1 · 10 tons"],1)).toBeUndefined();
});

it("only the acting Axis can plan, with the offered command objects",()=>{
  const v=phase(["custom-2","clear-1","dispatch-2-front"]);
  const menu=cargoMenu(v,[lane]);
  expect(menu?.kind).toBe("split");
  if(menu?.kind==="split"){
    expect(menu.turns).toHaveLength(1);
    expect(menu.turns[0].order).toBe(v.commands[0]);
    expect(menu.turns[0].turn).toBe(2);
  }
  expect(cargoMenu(v,[{...lane,planned:undefined}])).toBeUndefined();
  expect(cargoMenu({...v,phase:"convoy"},[lane])).toBeUndefined();
  expect(cargoMenu(phase(["back","lane-2-6","lane-2-3"]),[lane])).toBeUndefined();
});

it("keeps missing stages and load quantities unavailable",()=>{
  expect(stageRoom("2500 t / 2500 t / 2500 t remaining per stage")).toBe("2,500 t each");
  expect(stageRoom("0 t / 40.5 t / 680 t remaining per stage")).toBe("0 / 40.5 / 680 t");
  expect(stageRoom("unknown")).toBe("Choose");
  const stage=cargoMenu(phase(["back","stage-1-6-1","stage-1-6-3"]),[lane]);
  expect(stage?.kind==="stage" && stage.options.map(o=>o.stage)).toEqual(["1","3"]);
  const load=cargoMenu(phase(["back","load-1-6-3-fuel-1","load-1-6-3-fuel-10"]),[lane]);
  expect(load?.kind==="load" && load.options.map(o=>o.id)).toEqual(["load-1-6-3-fuel-1","load-1-6-3-fuel-10"]);
});

it("separates a later reservation from a sailing and collapses duplicate cargo rows",()=>{
  const pending={turn:2,stage:1};
  expect(bookedAt({...lane,planned:[pending,pending],sailing:[3,3]})).toBe("Sailing · stage 3  /  T2 · stage 1");
});
