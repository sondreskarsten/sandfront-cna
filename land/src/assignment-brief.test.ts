import { expect, it } from "vitest"
import { assignmentBrief } from "./assignment-brief"
import type { Assignment, Order, View } from "./types"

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
