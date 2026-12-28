import { describe, expect, it, vi } from "vitest";
import type { Piece, Reach, View } from "./types";
import { fieldLeads, fieldNavigator } from "./mobile-formations";

const unit = (id: string, hex: string, other: Partial<Piece> = {}) =>
  ({id, location: {hex}, side: "axis", kind: "combat", ...other}) as Piece;

function army() {
  const pieces = [
    unit("hq","C2103",{kind:"hq"}),
    unit("local","C2103",{attached_to:"hq"}),
    unit("apart","C2102",{attached_to:"hq"}),
    unit("moved","C2101"),
    unit("enemy","C2104",{side:"cw"}),
    unit("camp","C2101",{kind:"hq"}),
    unit("supply","C2104",{kind:"supply-unit"}),
    unit("tank","C2111"),
  ];
  return {
    pieces:Object.fromEntries(pieces.map(p=>[p.id,p])),
    clock:{phase:"movement-combat",segment:"movement"},
    to_act:"axis",moved:["moved"],continuing:[],cycle:0,
  } as unknown as View;
}

const route = (hex:string) => ({hex,path:[hex]}) as Reach;
const yes = () => true;

describe("next mobile unit", () => {
  it("groups local children and allows the separated battalion", () => {
    const view = army();
    expect(fieldLeads(view).map(p=>p.id)).toEqual(["hq","apart","tank","camp","moved"]);
    expect(fieldLeads({...view,cycle:1,continuing:["apart"]})[0].id).toBe("apart");
    for (const inactive of [{pending:{}},{support:{}},{over:{}},{to_act:null},{clock:{phase:"organisation"}}])
      expect(fieldLeads({...view,...inactive} as View)).toEqual([]);
  });
  it("cycles only through routes the engine accepts, without sending an order", async () => {
    const reachable = vi.fn(async (_side:string,ids:string[]) => ({
      ok:["hq","tank"].includes(ids[0])?[route("C2202"),route("C2203")]:[]
    }));
    const preview = vi.fn().mockResolvedValueOnce({illegal:{}}).mockResolvedValue({ok:[]});
    const find = fieldNavigator({reachable,preview},army());
    expect((await find([],yes))?.id).toBe("hq");
    expect(preview).toHaveBeenLastCalledWith("axis",{move:{pieces:["hq"],path:["C2203"]}});
    expect((await find(["hq"],yes))?.id).toBe("tank");
    expect((await find(["tank"],yes))?.id).toBe("hq");
    expect(reachable).toHaveBeenCalledTimes(5);
    expect(preview).toHaveBeenCalledTimes(3);
  });
  it("checks an independent HQ and a repeat march before wrapping", async ()=>{
    const reachable = vi.fn(async ()=>({ok:[route("C2202")]}));
    const preview = vi.fn().mockResolvedValue({ok:[]});
    const find = fieldNavigator({reachable,preview},army());
    expect((await find(["tank"],yes))?.id).toBe("camp");
    expect((await find(["camp"],yes))?.id).toBe("moved");
  });
  it("stops the moment the position is replaced", async () => {
    let active=true;
    const reachable=vi.fn(async ()=>{active=false;return {ok:[route("C2202")]};});
    const preview=vi.fn();
    const find=fieldNavigator({reachable,preview},army());
    expect(await find([],()=>active)).toBeNull();
    expect(reachable).toHaveBeenCalledOnce();
    expect(preview).not.toHaveBeenCalled();
  });
  it("never infers approval from a hidden result or the selected unit",async ()=>{
    const reachable=vi.fn(async ()=>({ok:[route("C2202")]}));
    const preview=vi.fn().mockResolvedValue({hidden:"dice"});
    expect(await fieldNavigator({reachable,preview},army())(["hq"],yes)).toBeNull();
    expect(preview).toHaveBeenCalledTimes(4);
  });
});
