import { expect, it, vi } from "vitest"
import { arrival, assaultNotice, assaultPin, moveCaption, moveNote, stackingNotice } from "./move-note"
import type { Order, PreviewResult, View } from "./types"

const order: Order = {move:{pieces:["hq"],path:["C3721"],assault:false}}
const forecast: PreviewResult = {ok:[{moved:{from:"C3821",to:"C3721",pieces:["hq","battery","battery"]}}]}
const over = {case:"9.14", reason:"C3721 holds 7 SP, over the clear ceiling of 6"}
it("suggests checks only for the combined assault refusal without guessing which unit failed", () => {
  const move: Order = {move:{pieces:["hq"],path:["C3921"],assault:true}}
  const refusal = {case:"41.9", reason:"§41.9 or §50.12 This stack cannot initiate an assault."}
  expect(assaultNotice(move, refusal)).toContain("pinned units")
  expect(assaultNotice(move, refusal)).toContain("attached units")
  expect(assaultNotice(order, refusal)).toBe("")
  expect(assaultNotice("pass", refusal)).toBe("")
  expect(assaultNotice(move, {...refusal, reason:"§41.9 Pinned units cannot initiate combat."})).toBe("")
  for (const flag of ["hidden", "masked"]) expect(assaultNotice(move, {...refusal, [flag]:true})).toBe("")
})

it("names a pinned follower only in a disclosed assault forecast for its owner", () => {
  const move: Order = {move:{pieces:["hq"],path:["C3721"],assault:true}}
  const position = (side="cw", hidden=false) => ({
    to_act:"cw",field:{pins:["battery","other"]},pieces:{battery:{side,hidden,name:"Field battery"}}
  } as unknown as View)
  expect(assaultPin(position(), move, forecast)).toBe("Field battery is pinned and cannot initiate an assault (§41.9).")
  expect(assaultPin(position("axis"), move, forecast)).toBe("")
  expect(assaultPin(position("cw",true), move, forecast)).toBe("")
  expect(assaultPin(position(), order, forecast)).toBe("")
  expect(assaultPin(position(), move, {ok:[]})).toBe("")
  expect(assaultPin(position(), move, {hidden:"dice"})).toBe("")
  expect(assaultPin(position(), move, {hidden:"sealed"})).toBe("")
  expect(assaultPin(position(), move, {...forecast,masked:true} as PreviewResult)).toBe("")
})

function probe(end: unknown) {
  const copy = {
    apply: vi.fn(()=>JSON.stringify({ok:[]})),
    preview: vi.fn(()=>JSON.stringify(end)),
    free: vi.fn()
  }
  return {copy,fork:vi.fn(()=>copy)}
}
it("uses only the real movement, the public attachment count and the acting player's segment end",()=>{
  const {copy,fork}=probe({illegal:over})
  const result=moveNote(fork,"cw",order,forecast)
  expect(result?.note).toContain(over.reason)
  expect(result?.extra).toBe(1)
  expect(copy.apply).toHaveBeenCalledExactlyOnceWith("cw",JSON.stringify(order))
  expect(copy.preview).toHaveBeenCalledExactlyOnceWith("cw",JSON.stringify("end-segment"))
  expect(copy.free).toHaveBeenCalledOnce()
})
it("leaves the draft alone when the engine cannot forecast the end",()=>{
  const {copy,fork}=probe({hidden:"dice"})
  expect(moveNote(fork,"axis",order,forecast)).toEqual({extra:1,note:""})
  copy.preview.mockImplementationOnce(()=>{throw Error("closed")})
  expect(moveNote(fork,"axis",order,forecast)?.note).toBe("")
  expect(copy.free).toHaveBeenCalledTimes(2)
})
it("does not inspect a sealed, hidden, interrupted, unrelated or incomplete move",()=>{
  const {fork}=probe({illegal:over})
  for(const preview of [{hidden:"sealed"},{hidden:"dice"},{illegal:over},{ok:[]},
      {ok:[...forecast.ok,{"reaction-offered":{pieces:[],at:"C3721"}}]},
      {ok:[{moved:{from:"C3922",to:"C3821",pieces:["hq"]}}]}] as PreviewResult[]){
    expect(moveNote(fork,"cw",order,preview)).toBeNull()
  }
  expect(moveNote(fork,"cw","pass",forecast)).toBeNull()
  expect(fork).not.toHaveBeenCalled()
})
it("only credits an arrival for an accepted movement that actually reached the destination",()=>{
  const position={to_act:"cw",pieces:{hq:{side:"cw",location:{hex:"C3721"}}}} as unknown as View
  const moved={moved:{from:"C3821",to:"C3721",pieces:["hq","battery"]}}
  expect(arrival(order,[moved],position)).toBe("C3721")
  expect(arrival(order,[],position)).toBeNull()
  expect(arrival(order,[{moved:{...moved.moved,to:"C3820"}}],position)).toBeNull()
  expect(arrival(order,[{moved:{...moved.moved,pieces:["battery"]}}],position)).toBeNull()
  expect(arrival(order,[moved],{...position,to_act:"axis"})).toBeNull()
  expect(arrival(order,[moved],{...position,over:true} as unknown as View)).toBeNull()
  expect(arrival(order,[moved],{...position,pending:{}} as unknown as View)).toBeNull()
})
it("names the marching unit without losing cost, route or private identity",()=>{
  const position={to_act:"cw",pieces:{hq:{side:"cw",name:"First HQ",abbreviation:"1"}}} as unknown as View
  const caption="1 C3821 → C3721 4 CP"
  expect(moveCaption(position,order,caption)).toBe("First HQ C3821 → C3721 4 CP")
  expect(moveCaption(position,order,"10 to C3721")).toBe("10 to C3721")
  expect(moveCaption({...position,to_act:"axis"},order,caption)).toBe(caption)
})
it("reports only unmasked stacking restrictions",()=>{
  expect(stackingNotice({...over,case:"9.25"})).toContain("9.25")
  expect(stackingNotice({...over,case:"11.0"})).toBe("")
  const masked={...over,masked:true}
  expect(stackingNotice(masked)).toBe("")
})
