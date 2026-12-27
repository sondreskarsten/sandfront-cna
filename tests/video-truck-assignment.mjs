import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {test} from 'node:test'
import {optionLabel} from '../theatre3d/supply-orders.js'
import {campaign,issue,reopen,roundTrip,view} from './video-tools.mjs'

const first='unit:it:141st-infantry-regt-hq'
const second='unit:it:142nd-infantry-regt-hq'
const park=g=>g.state.logistics.axis.trucks.find(t=>t.id==='T30')
const menu=g=>view(g).support.commands
const choose=(g,id)=>issue(g,'axis',{campaign:id})
const denied=(g,id)=>{
  const saved=g.save()
  const r=JSON.parse(g.apply('axis',JSON.stringify({campaign:id})))
  assert.equal(r.illegal?.case,'48.0')
  assert.ok(g.save()===saved)
}

function firstDistribution(t){
  const g=campaign(t,'grazianis-offensive',9n)
  for(let i=0;i<16;i++){
    const v=view(g)
    if(v.support?.phase==='logistics'&&v.to_act==='axis')return g
    issue(g,v.to_act,v.support?{campaign:'end'}:{'declare-initiative':{player_a:'axis'}})
  }
  assert.fail('Missing Axis distribution')
}

test('2:58:00 | the old T30 choice assigns ten light trucks to the 141st',t=>{
  const g=firstDistribution(t)
  const prior=menu(g).map(x=>x.id).filter(id=>/^attach-T\d+$/.test(id))
  assert.deepEqual(prior,Array.from({length:15},(_,i)=>'attach-T'+(i+29)))
  const old=menu(g).find(x=>x.id==='attach-T30')
  assert.deepEqual([old.hex,old.detail],['C4707','Assign to 141st Infantry Regt HQ · T30'])
  choose(g,old.id)
  assert.deepEqual([park(g).attached,park(g).count,park(g).fuel],[first,10,76])
  denied(g,'detach-T30')
  roundTrip(g)
})

test('2:58:00 | choose the 142nd instead and retain that assignment after loading',t=>{
  const g=firstDistribution(t)
  const candidates=Object.values(view(g).pieces).filter(p=>p.side==='axis'&&p.location?.hex==='C4707'&&
    (p.kind==='combat'||p.kind==='hq'))
  assert.equal(candidates.length,13)
  const offers=menu(g).filter(x=>x.id==='attach-T30'||x.id.startsWith('attach-T30-'))
  assert.equal(offers[0].id,'attach-T30')
  if(process.env.SANDFRONT_TRUCK_SAVE)writeFileSync(process.env.SANDFRONT_TRUCK_SAVE,g.save())
  assert.equal(optionLabel(offers[0],'C4707'),'T30 → 141st Infantry Regt HQ')
  assert.equal(new Set(offers.map(x=>optionLabel(x,'C4707'))).size,13)
  assert.equal(optionLabel({...offers[0],id:'attach-T31'},'C4707'),null)
  assert.deepEqual(offers.map(x=>x.id).sort(),
    candidates.map(p=>p.id===first?'attach-T30':'attach-T30-'+p.id).sort())
  const id='attach-T30-'+second
  const alternative=offers.find(x=>x.id===id)
  assert.equal(optionLabel(alternative,null),'C4707 · T30 → 142nd Infantry Regt HQ')
  assert.deepEqual([alternative.hex,alternative.detail],['C4707','Assign to 142nd Infantry Regt HQ · T30'])
  denied(g,'attach-T30-unit:it:ii-libyan-coastal-defense-bn')
  denied(g,'attach-T30-unit:cw:1-rtr')
  const original=structuredClone(park(g))
  choose(g,id)
  assert.deepEqual(park(g),{...original,attached:second})
  const loaded=reopen(t,g.save())
  assert.deepEqual(park(loaded),{...original,attached:second})
  assert.ok(!menu(loaded).some(x=>x.id==='detach-T30'||x.id.startsWith('attach-T30')))
  denied(loaded,'detach-T30')
  denied(loaded,'attach-T30')
  roundTrip(loaded)
})
