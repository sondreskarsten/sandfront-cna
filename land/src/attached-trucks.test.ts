import { describe, expect, it } from "vitest";
import { render } from "svelte/server";
import type { View } from "./types";
import { offersAttachedTrucks, attachedStock, hqSites, releases, suggestedRelease, receivingConvoy } from "./attached-trucks";
import PhaseControls from "./PhaseControls.svelte";
import StackPanel from "./StackPanel.svelte";
import StartingStores from "./StartingStores.svelte";

const piece = "unit:it:1st-ccnn-div-hq";
const hex = "C4218";
const trucks = { light:10, medium:25, heavy:10 };
const receiver = { light:1, medium:0, heavy:0 };
const offer = { piece, hex, convoy:2, trucks };
const v = {
  to_act:"axis", modules:{attached_trucks:true}, pending:null,
  clock:{phase:"organisation",stage:1,game_turn:1}, moved:[], zoc:{}, continuing:[], shifted:[], combat:{},
  pieces:{[piece]:{id:piece,name:"1st CCNN Div HQ",side:"axis",kind:"hq",location:{hex}}},
  attached_trucks:{axis:{[piece]:trucks}},
  supply_convoys:{axis:[{pool:2,hex:"C4507",trucks:receiver},{pool:2,hex,trucks:receiver}]},
  truck_release_options:[offer],
} as unknown as View;
const controls = (view: View, ticked = [piece]) => render(PhaseControls, {
  props:{view,ticked,locate:()=>{},onorder:()=>{}},
}).body;
const stack = (view: View) => render(StackPanel, {props:{view,hex}}).body;

describe("Land HQ trucks", () => {
  it("limits the setting to manual Land openings that use Graziani's setup", () => {
    for(const slug of ["grazianis-offensive","italian-campaign","campaign-game"]){
      expect(offersAttachedTrucks(slug,false)).toBe(true);
      expect(offersAttachedTrucks(slug,true)).toBe(false);
    }
    for(const slug of ["short-campaign-game","rommels-arrival","operation-crusader"]){
      expect(offersAttachedTrucks(slug,false)).toBe(false);
    }
  });

  it("suggests a paid receiver at a headquarters without an existing row", () => {
    const setup:View = {...v,pending:{"set-up":{side:"axis"}},supply_convoys:{},starting_truck_options:[
      {pool:2,area:"Libya",example:"A4827",remaining:{light:30,medium:100,heavy:25}},
    ]};
    expect(hqSites(setup)).toEqual([{piece,hex,trucks}]);
    expect(hqSites({...setup,supply_convoys:v.supply_convoys})).toEqual([]);
    expect(hqSites({...setup,to_act:"cw"})).toEqual([]);
    expect(receivingConvoy(trucks)).toEqual(receiver);
    expect(receivingConvoy({light:0,medium:5,heavy:3})).toEqual({light:0,medium:1,heavy:0});
    expect(render(StartingStores,{props:{view:setup,active:false,hex:null,locate:()=>{},
      send:async()=>true,check:async()=>null}}).body).toContain("HQ transfers or supply");
  });

  it("offers 25 medium and five heavy only to the eligible local receiver", () => {
    expect(releases(v)).toEqual([{...offer,available:0}]);
    expect(suggestedRelease(trucks,0)).toEqual({light:0,medium:25,heavy:5});
    expect(suggestedRelease(trucks,12)).toEqual({light:0,medium:18,heavy:0});
    expect(controls(v,[])).toContain("Release HQ trucks · C4218");
    const panel=controls(v);
    expect(panel).toContain("1st CCNN Div HQ → Convoy 2 · C4218");
    expect(panel).toContain("HQ keeps 5 transport points.");
    expect(panel).toContain("Convoy 2 goes from 0 to 30.");
    expect(stack(v)).toContain("HQ trucks · 10 light · 25 medium · 10 heavy");
  });

  it("hides enemy information and suppresses missing, stale and remote release offers", () => {
    for(const other of [{...v,to_act:"cw" as const},{...v,combined:true},{...v,modules:{}}]){
      expect(attachedStock(other,piece)).toBeNull();
      expect(stack(other)).not.toContain("hq-truck-stock");
      expect(controls(other)).not.toContain("release-attached-trucks");
    }
    for(const row of [{...offer,convoy:1},{...offer,convoy:3},{...offer,hex:"C4507"},
       {...offer,trucks:{...trucks,medium:26}}]) expect(releases({...v,truck_release_options:[row]})).toEqual([]);
    expect(releases({...v,truck_release_options:undefined})).toEqual([]);
    expect(releases({...v,clock:{...v.clock,phase:"movement-combat"}})).toEqual([]);
  });
});
