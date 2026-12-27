import assert from 'node:assert/strict'
import {test} from 'node:test'
import {LandOrders} from '../land-runtime.mjs'
import {campaign,issue,reopen,roundTrip,view} from './video-tools.mjs'

function stop(g,side,hex,phase) {
  const campaign='stop.field.'+hex
  const offered=()=>view(g).support?.commands.some(c=>c.id===campaign&&c.hex===hex)??false
  assert.equal(view(g).support.phase,phase)
  assert.ok(offered())
  const events=issue(g,side,{campaign})
  assert.deepEqual(events.flatMap(e=>e['construction-lost']??[]),[{side,item:'fortification',hex}])
  assert.equal(view(g).projects?.[hex],undefined)
  assert.equal(offered(),false)
  roundTrip(g)
  const saved=g.save()
  const stale=JSON.parse(g.apply(side,JSON.stringify({campaign})))
  assert.equal(stale.illegal?.case,'48.0')
  assert.ok(saved===g.save(),'repeating the cancelled order changed the game')
  issue(g,side,{campaign:'end'})
  assert.equal(view(g).projects?.[hex],undefined)
  roundTrip(g)
}

test('Combined | Commonwealth works can cancel a staged field project and keep playing',t=>{
  // Controlled regression for the reported works queue. No claim of builder eligibility.
  const saved=JSON.parse(campaign(t).save())
  saved.clock.phase='organisation'
  saved.projects={C3922:{side:'cw',item:'fortification',builders:['unit:cw:4-rha'],stages:1}}
  saved.sandfront.queue=[{phase:'works',side:'cw',turn:1,stage:1,started:true,lastSide:true}]
  const g=reopen(t,JSON.stringify(saved))
  assert.deepEqual(view(g).projects.C3922,saved.projects.C3922)
  stop(g,'cw','C3922','works')
})

function advance(g,ready) {
  for(let n=0;n<80;n++){
    const v=view(g)
    if(ready(v))return v
    if(v.support)issue(g,v.to_act,{campaign:'end'})
    else if(!JSON.parse(g.apply(v.to_act,'"pass"')).ok){
      const orders=LandOrders.candidates(g,v)
      const pick=orders.find(c=>['back','hold','decline','end','pass'].includes(c.id))??orders[0]
      assert.ok(pick,JSON.stringify(v.clock))
      issue(g,v.to_act,pick.order)
    }
  }
  assert.fail('Did not reach the requested campaign window')
}

test('Combined | Graziani abandons a paid fortification immediately or after a stage without a refund',t=>{
  const g=campaign(t,'grazianis-offensive',7n)
  const hex='C4218',builders=['unit:it:201st-engineer-bn','unit:it:114th-infantry-bn']
  const balance=game=>['stores','ammo','water'].map(k=>globalThis.SandLogistics.available(game.ctx({side:'axis'}),hex,k,builders))
  const start=advance(g,v=>v.clock.phase==='organisation'&&!v.support)
  assert.deepEqual([start.clock.game_turn,start.clock.stage,start.weather],[1,1,'hot'])
  const [stores,ammo,water]=balance(g)
  const build={item:'fortification',hex,builders}
  const events=issue(g,'axis',{build})
  assert.deepEqual(events.find(e=>e['construction-begun'])['construction-begun'],{...build,side:'axis'})
  assert.deepEqual(balance(g),[stores-30,ammo,water-10])
  for(const [phase,stages] of [['air',0],['works',1]]){
    const v=advance(g,v=>v.to_act==='axis'&&v.support?.phase===phase)
    assert.deepEqual([v.clock.game_turn,v.clock.stage],[1,stages+1])
    assert.deepEqual(v.projects[hex],{side:'axis',item:'fortification',builders,stages})
    // Fork at each real window so the original project can keep progressing.
    const branch=reopen(t,g.save())
    const paid=balance(branch)
    stop(branch,'axis',hex,phase)
    assert.deepEqual(balance(branch),paid)
  }
})
