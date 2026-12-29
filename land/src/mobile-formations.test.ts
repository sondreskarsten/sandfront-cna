import { describe, expect, it, vi } from "vitest";
import type { Piece, Reach, View } from "./types";
import { fieldLeads, fieldNavigator, movementOpening, interruptedMarch, returnDestination } from "./mobile-formations";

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
  it("recalls a destination only for its own paused stack and a fresh legal route", () => {
    const v = {...army(), paused:{pieces:["hq","local"],start:"C2102"}};
    const goal = {side:"axis" as const,pieces:["hq"],destination:"C2104"};
    const routes = [route(goal.destination)];
    expect(returnDestination(v,goal,["hq"],routes)).toBe("C2104");
    expect(returnDestination(v,{...goal,pieces:["hq","local"]},["hq"],routes)).toBe("C2104");
    expect(returnDestination(v,goal,["hq"],[])).toBeNull();
    expect(returnDestination(v,goal,["hq","camp"],routes)).toBeNull();
    expect(returnDestination(v,{...goal,pieces:["camp"]},["hq"],routes)).toBeNull();
    expect(returnDestination(v,{...goal,side:"cw"},["hq"],routes)).toBeNull();
    expect(returnDestination({...v,to_act:"cw"},goal,["hq"],routes)).toBeNull();
    expect(returnDestination(v,{...goal,destination:"C2103"},["hq"],[route("C2103")])).toBeNull();
    expect(returnDestination(army(),goal,["hq"],routes)).toBeNull();
  });
  it("returns only the interrupted formation, without picking up bystanders", () => {
    const v = { ...army(), paused: {pieces:["hq","local"],start:"C2102"} };
    expect(interruptedMarch(v)).toEqual({hex:"C2103",leads:["hq"]});
    expect(fieldLeads(v)).toEqual([]);
    const both = {...v, pieces:{...v.pieces,camp:unit("camp","C2103",{kind:"hq"})},
      paused:{...v.paused,pieces:["hq","camp","local"]}};
    expect(interruptedMarch(both)).toEqual({hex:"C2103",leads:["hq","camp"]});
    for (const pieces of [[], ["missing"], ["enemy"], ["hq","apart"]])
      expect(interruptedMarch({...v, paused:{...v.paused,pieces}})).toBeNull();
    expect(interruptedMarch({...v,to_act:"cw"})).toBeNull();
    expect(interruptedMarch({...v,pending:{"declare-zoc":{side:"cw",hexes:[],at_start:false}}})).toBeNull();
  });
  it("recognises a new movement phase or cycle, never a march in progress", () => {
    const next = { ...army(), moved: [] };
    const reserve = { ...next, clock: { ...next.clock, segment: "reserve-release" as const } };
    expect(movementOpening(reserve, next)).toBe(true);
    expect(movementOpening(reserve, { ...next, cycle: 1 })).toBe(true);
    expect(movementOpening(next, next)).toBe(false);
    for (const block of [{ pending: {} }, { support: {} }, { over: {} }, { to_act: null }, { moved: ["hq"] }])
      expect(movementOpening(reserve, { ...next, ...block } as View)).toBe(false);
  });
  it("waits for opening control declarations and leaves mid-move interruptions alone", () => {
    const next = { ...army(), moved: [] };
    for (const at_start of [true, false]) {
      const pending = { "declare-zoc": { side: "cw" as const, hexes: ["C2103"], at_start } };
      expect(movementOpening({ ...next, pending }, next)).toBe(at_start);
    }
  });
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
