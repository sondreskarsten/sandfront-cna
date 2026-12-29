import { expect, it } from "vitest"
import { assignmentBrief, proposedRoles, withoutSite } from "./assignment-brief"
import { assignOrder } from "./sealed"
import type { Assignment, Order, SealedOptions, View } from "./types"

const game = {to_act:"cw",pieces:Object.fromEntries(["a","b","c"].map((id,i)=>
  [id,{id,side:"cw",location:{hex:i<2?"C3922":"C4012"}}]))} as unknown as View
const assign = (...assignments:Assignment[]):Order=>({"assign-forces":{assignments}})
it("counts defending pieces across their own positions, without assuming attacks",()=>{
  const order=assign(...["a","b","c"].map(piece=>({piece,close_assault:[{points:3}]})))
  const brief=assignmentBrief(game,order)
  expect(brief?.scope).toBe("3 units across 2 positions")
  expect(brief?.sites).toEqual([{hex:"C3922",count:2},{hex:"C4012",count:1}])
  expect(brief?.note).toContain("sealed")
})
it("counts split targets once per piece at each hex",()=>{
  const order=assign({piece:"a",anti_armour:[{points:1,target:"C3822"}],
    close_assault:[{points:1,target:"C3822"},{points:2,target:"C3923"}]})
  const brief=assignmentBrief(game,order)
  expect(brief?.scope).toBe("1 unit across 2 targets")
  expect(brief?.sites).toEqual([{hex:"C3822",count:1},{hex:"C3923",count:1}])
})
it("keeps the list private and skips empty and unrelated orders",()=>{
  const order=assign({piece:"a",close_assault:[{points:1}]})
  expect(assignmentBrief({...game,to_act:"axis"},order)).toBeNull()
  expect(assignmentBrief(game,assign())).toBeNull()
  expect(assignmentBrief(game,"pass")).toBeNull()
})

function options(phasing: boolean): SealedOptions {
  return {"assign-forces": {phasing, units: ["a", "b", "c"].map(piece => ({
    piece, points: 6, anti_armour: true, anti_max: 2, close_max: 6, one_assault: false,
    anti_armour_targets: ["C3822"], close_assault_targets: ["C3822", "C3923"], ammo: 6, ammo_short: false
  }))}}
}

it("copies both roles, removes every allocation for a target and sends only the edited rows", () => {
  const original = assign(
    {piece:"a", anti_armour:[{points:1,target:"C3822"}], close_assault:[{points:2,target:"C3822"},{points:3,target:"C3923"}]},
    {piece:"b", close_assault:[{points:4,target:"C3822"}]}
  )
  const roles = proposedRoles(game, original, options(true))!
  expect(assignOrder(roles, true)).toEqual(original)
  const kept = withoutSite(game, roles, "C3822")
  expect(kept).toHaveLength(1)
  kept[0].points = 2
  expect(assignOrder(kept, true)).toEqual(assign({piece:"a",close_assault:[{points:2,target:"C3923"}]}))
  expect(proposedRoles(game, original, options(true))![2].points).toBe(3)
})

it("drops a defended position by friendly location, preserving targetless assignments", () => {
  const last = {piece:"c",anti_armour:[{points:2}]}
  const order = assign({piece:"a",close_assault:[{points:2}]}, {piece:"b",close_assault:[{points:1}]}, last)
  const rows = proposedRoles(game, order, options(false))!
  expect(assignOrder(rows,false)).toEqual(order)
  expect(assignOrder(withoutSite(game, rows, "C3922"), false)).toEqual(assign(last))
})

it("rejects the entire suggestion if a row cannot be represented in the active friendly panel", () => {
  const valid = {piece:"a",close_assault:[{points:2,target:"C3822"}]}
  const hidden: View = {...game, pieces:{...game.pieces, a:{...game.pieces.a, hidden:true}}}
  expect(proposedRoles({...game, to_act:"axis"},assign(valid),options(true))).toBeNull()
  expect(proposedRoles(hidden,assign(valid),options(true))).toBeNull()
  expect(proposedRoles(game,assign(valid),options(false))).toBeNull()
  expect(proposedRoles(game,assign(valid),null)).toBeNull()
  expect(proposedRoles(game,assign(valid),{barrage:{firers:[]}})).toBeNull()
  for (const row of [
    valid,
    {piece:"missing",close_assault:[{points:1,target:"C3822"}]},
    {piece:"b",close_assault:[{points:2}]},
    {piece:"b",anti_armour:[{points:2,target:"C3923"}]},
    {piece:"b",anti_armour:[{points:3,target:"C3822"}]},
    {piece:"b",close_assault:[{points:0,target:"C3822"}]},
    {piece:"b",close_assault:[{points:2.1,target:"C3822"}]},
    {piece:"b",close_assault:[{points:5,target:"C3822"}],anti_armour:[{points:2,target:"C3822"}]}
  ]) expect(proposedRoles(game,assign(valid,row),options(true))).toBeNull()
})
