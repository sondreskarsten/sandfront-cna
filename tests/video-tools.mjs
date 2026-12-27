import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Game,LandOrders} from '../land-runtime.mjs'

export function campaign(t, scenario='campaign-game', seed=7n) {
  const g=Game.combinedGame(scenario, seed)
  t.after(()=>g.free())
  LandOrders.deploy(g)
  return g
}

export function reopen(t, saved) {
  const g=Game.load(saved)
  t.after(()=>g.free())
  return g
}

export const fixture=name=>readFileSync(new URL('../examples/'+name,import.meta.url),'utf8')
export const view=g=>JSON.parse(g.view())

export function issue(g,side,order) {
  const v=view(g)
  assert.equal(v.to_act,side)
  const result=JSON.parse(g.apply(side,JSON.stringify(order)))
  assert.ok(result.ok, JSON.stringify({side,phase:v.support?.phase||v.clock.phase,order,error:result.illegal}))
  return result.ok
}

export function roundTrip(g) {
  const saved=g.save(),copy=Game.load(saved)
  try {
    assert.ok(copy.save()===saved,'saved state changed on reload')
    assert.ok(copy.view()===g.view(),'commander view changed on reload')
  } finally {
    copy.free()
  }
}

export function movement(side){
  const g=Game.newGame('campaign-game',5n)
  try{
    LandOrders.deploy(g)
    issue(g,'axis',{'declare-initiative':{player_a:side}})
    for(let i=0;i<10;i++){
      const v=view(g)
      if(v.clock.segment==='movement'){
        assert.equal(v.to_act,side)
        return JSON.parse(g.save())
      }
      issue(g,v.to_act,'pass')
    }
    assert.fail('The first movement segment never started')
  }finally{g.free()}
}
