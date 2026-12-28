// Compare R's scripted route with Sandfront's normal reachable/preview/apply.
// This test never changes a deployment or attachment in the formation case.
// Only the crowded-road case stages a controlled traffic pattern.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import {Game,LandOrders} from '../land-runtime.mjs'
import {issue,view,roundTrip} from './video-tools.mjs'

const paths=JSON.parse(readFileSync(new URL('../audit/2026-12-28-functions/update40.json',import.meta.url)))
const march=(piece,path)=>({move:{pieces:[piece],path}})
const reach=(g,id)=>JSON.parse(g.reachable('cw',JSON.stringify([id]),'move'))
const welch='unit:cw:1-wlch',child='unit:cw:18-nz'
const division='unit:cw:2-nz-hq',brigade='unit:cw:4-nz-hq',attached='unit:cw:19-nz'

function start(t,seed,mode){
  const g=mode==='land'?Game.newGame('campaign-game',seed):
    Game.combinedWithReadings('campaign-game',seed,true,{})
  t.after(()=>g.free())
  LandOrders.deploy(g)
  for(let i=0;i<55;i++){
    const v=view(g)
    if(v.support){
      if(mode==='ride' && v.support.phase==='logistics' && v.to_act==='cw'){
        const column=g.state.logistics.cw.trucks.find(k=>k.type==='medium' && !k.attached && k.hex==='E1730')
        const id='mount-'+welch+'-'+column.id
        assert.ok(v.support.commands.some(o=>o.id===id))
        issue(g,'cw',{campaign:id})
      }
      issue(g,v.to_act,{campaign:'end'})
    }else if(v.clock.phase==='initiative-declaration'){
      issue(g,'axis',{'declare-initiative':{player_a:'cw'}})
    }else if(v.pending?.['declare-zoc']){
      issue(g,'axis',{'declare-zoc':{exerting:[]}})
    }else if(v.clock.segment==='movement'){
      assert.equal(v.to_act,'cw')
      return g
    }else{
      if(mode==='split' && v.clock.phase==='organisation' && v.to_act==='cw'){
        assert.equal(v.pieces[child].attached_to,brigade)
        issue(g,'cw',{detach:{piece:child}})
      }
      issue(g,v.to_act,'pass')
    }
  }
  assert.fail('No first Commonwealth movement')
}

for(const seed of [53n,67n])test('§19.1 | an assigned battalion follows separately, seed '+seed,t=>{
  const g=start(t,seed,'split')
  assert.equal(view(g).pieces[child].parent,brigade)
  assert.equal(view(g).pieces[child].attached_to,undefined)
  assert.equal(reach(g,attached).illegal.case,'19.4x')
  const events=issue(g,'cw',march(division,['E3513','E3412']))
  const steps=events.filter(e=>e.moved)
  assert.equal(steps.length,2)
  for(const {moved} of steps){
    assert.ok([division,brigade,attached].every(id=>moved.pieces.includes(id)))
    assert.ok(!moved.pieces.includes(child))
  }
  assert.equal(view(g).pieces[child].location.hex,'E3613')
  issue(g,'cw',march(child,['E3513']))
  const after=view(g).pieces
  assert.equal(after[child].location.hex,'E3513')
  assert.equal(after[attached].location.hex,'E3412')
  assert.equal(after[child].parent,brigade)
  roundTrip(g)
})

// Two fixed approach hexes. Use real six-point, one-stacking-point
// battalions, detached so no HQ discounts their numbers. Leave the
// empty HQ, all support ledgers, weather and random stream in place.
function traffic(opening,n){
  const s=JSON.parse(opening.save())
  const roads=['E1829','E1830']
  const rows=Object.values(s.pieces)
  const fill=rows.filter(p=>p.side==='cw' && p.kind==='combat' && p.location?.hex &&
    ['m','p'].includes(p.id_code) && p.id!==welch && p.toe===6)
  for(const p of rows)if(roads.includes(p.location?.hex) && p.kind==='combat'){
    p.location={hex:'E1730'}
    delete p.attached_to
  }
  // Reserve the same five candidate battalions per hex in both cases.
  for(const [j,hex] of roads.entries())for(let i=0;i<n;i++){
    const p=fill[j*5+i]
    assert.equal(p.equivalent,'battalion')
    assert.ok(!p.off_road)
    p.location={hex}
    delete p.attached_to
  }
  if(s.modules.abstract_supply){
    // Controlled Land Game counterpart. Convert six nearby pool points
    // into the same six mounted points as the actual Combined order.
    assert.ok(s.motorisation.cw.E1829>=6)
    s.motorisation.cw.E1829-=6
    s.pieces[welch].motorised=6
  }
  assert.equal(s.pieces[welch].motorised,6)
  assert.equal(s.pieces[welch].location.hex,'E1730')
  return Game.load(JSON.stringify(s))
}

function move(g,path,cp){
  // R includes the starting hex. The native order starts at step one.
  const events=issue(g,'cw',march(welch,path.slice(1)))
  assert.deepEqual(events.flatMap(x=>x.moved?[x.moved.to]:[]),path.slice(1))
  assert.equal(view(g).pieces[welch].cp_spent,cp)
  assert.equal(view(g).pieces[welch].location.hex,path.at(-1))
  roundTrip(g)
}

test('§9.33 | the fifth point fills the road, the parallel railway still crosses the Nile',t=>{
  const opening=start(t,53n,'ride')
  const map=JSON.parse(readFileSync(new URL('../vendor/cna/data/map/hexsides.json',import.meta.url)))
  const features=key=>map.hexsides.find(h=>h.key===key).features.toSorted()
  assert.deepEqual(features('E1829|E1830'),['major-river','road'])
  assert.deepEqual(features('E1829|E1930'),['major-river','railroad','road'])
  assert.equal(opening.state.logistics.cw.trucks.find(k=>k.rider===welch).count,6)
  const roomy=traffic(opening,4)
  try { move(roomy,paths.direct,20) } finally { roomy.free() }
  const full=traffic(opening,5)
  try {
    const before=full.save()
    const blocked=JSON.stringify(march(welch,paths.direct.slice(1)))
    for(const method of ['preview','apply']){
      const why=JSON.parse(full[method]('cw',blocked)).illegal
      assert.equal(why.case,'8.4x')
      assert.match(why.reason,/major river/)
      assert.ok(before===full.save())
    }
    assert.ok(!paths.detour.some(h=>['E1829','E1830'].includes(h)))
    const detour=full.fork()
    try { move(detour,paths.detour,20) } finally { detour.free() }
    const route=reach(full,welch).ok.find(o=>o.hex===paths.detour.at(-1))
    assert.deepEqual(route.path,paths.rail.slice(1))
    assert.equal(route.cp,16)
    move(full,paths.rail,16)
  } finally { full.free() }
})

test('§32.9 | the abstract Land Game ignores the same road limit',t=>{
  const g=traffic(start(t,67n,'land'),5)
  try { move(g,paths.direct,20) } finally { g.free() }
})
