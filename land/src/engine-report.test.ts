import { expect, it, vi } from "vitest"
import { LocalEngine } from "./engine"

it("shares one field report with the board for exactly one position", async () => {
  let side="axis"
  const game={
    view:()=>JSON.stringify({to_act:side,over:false}),
    situation:vi.fn(()=>({side})),
    apply:vi.fn().mockReturnValueOnce('{"illegal":{}}').mockReturnValue('{"ok":[]}')
  }
  const engine:LocalEngine=Object.assign(Object.create(LocalEngine.prototype),{game})
  let read!:()=>unknown
  vi.stubGlobal("window",{sandfrontUnitView:(_:unknown,cb:()=>unknown)=>{read=cb}})
  try {
    const a=await engine.view(), old=read
    expect(read()).toBe(engine.situation(a))
    expect(read()).toEqual({side:"axis"})
    expect(game.situation).toHaveBeenCalledTimes(1)
    await engine.apply("axis","pass")
    expect(engine.situation(a)).toBe(read())
    await engine.apply("axis","pass")
    expect(old()).toBeNull()
    side="cw"
    const b=await engine.view()
    expect(old()).toBeNull()
    expect(engine.situation(b)).toEqual({side:"cw"})
    expect(game.situation).toHaveBeenCalledTimes(2)
    await engine.view()
    expect(engine.situation(b)).toBeNull()
    side="axis"
    expect(read()).toBeNull()
  } finally { vi.unstubAllGlobals() }
})
