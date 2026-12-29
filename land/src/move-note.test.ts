import { expect, it, vi } from "vitest"
import { moveNote, stackingNotice } from "./move-note"
import type { Order, PreviewResult } from "./types"

const order: Order = {move:{pieces:["hq"],path:["C3721"],assault:false}}
const forecast: PreviewResult = {ok:[{moved:{from:"C3821",to:"C3721",pieces:["hq","battery","battery"]}}]}
const over = {case:"9.14", reason:"C3721 holds 7 SP, over the clear ceiling of 6"}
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
it("reports only unmasked stacking restrictions",()=>{
  expect(stackingNotice({...over,case:"9.25"})).toContain("9.25")
  expect(stackingNotice({...over,case:"11.0"})).toBe("")
  const masked={...over,masked:true}
  expect(stackingNotice(masked)).toBe("")
})
