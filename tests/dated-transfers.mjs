// Combined phase C with the dated regiments awaiting the player's choice.
// node tests/dated-transfers.mjs [--fixtures <directory>]
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {planLand} from '../server-3d.mjs'
import {Game,LandOrders} from '../land-runtime.mjs'
import {issue,view,roundTrip} from './video-tools.mjs'
const hq='unit:de:21-pz-div-hq', brigade='unit:de:15-schutzen-bde-hq'
const foot='unit:de:104-schutzen-regt-hq', guns='unit:de:155-arty-regt-hq'
const old='unit:de:i-75-arty-bn', next='unit:de:ii-155-arty-bn'

function opening(){
  const g=Game.combinedGame('operation-crusader',7n)
  try{
    LandOrders.deploy(g)
    for(let i=0;i<70;i++){
      const v=view(g)
      if(!v.support&&v.clock.phase==='organisation'&&v.to_act==='axis')return JSON.parse(g.save())
      if(v.support)issue(g,v.to_act,{campaign:'end'})
      else if(v.clock.phase==='initiative-declaration')issue(g,v.to_act,{'declare-initiative':{player_a:'axis'}})
      else issue(g,v.to_act,'pass')
    }
    throw Error('No organisation window')
  }finally{g.free()}
}

function exercise(s){
  // The historical Crusader HQs already share C4216. For this exercise
  // restore earlier assignments while retaining the real starting loads.
  const p=s.pieces
  for(const id of [foot,guns]){
    assert.equal(p[id].parent,hq)
    assert.deepEqual(p[id].location,p[hq].location)
    delete p[id].attached_to
  }
  p[foot].parent=brigade
  p[guns].parent=null
  const donor=Game.combinedGame('rommels-arrival',7n)
  try{
    const counter=JSON.parse(donor.save()).pieces[old]
    assert.deepEqual(counter.weapons,p[next].weapons)
    p[old]={...counter,parent:hq,attached_to:hq,location:p[next].location}
  }finally{donor.free()}
  delete p[next]
  const ledger=s.sandfront.logistics.axis.units
  ledger[old]=ledger[next]
  delete ledger[next]
  assert.ok(!JSON.stringify(s).includes('"'+next+'"'))
  const g=Game.load(JSON.stringify(s))
  try{roundTrip(g);return g.save()}finally{g.free()}
}

const flag='dated_division_assignments'
const shift=piece=>({'shift-parent':{piece,to:hq}})
const attach=piece=>({attach:{piece,to:hq}})
const options=g=>(view(g).parent_shifts??[]).filter(x=>x.to===hq).map(x=>x.piece).sort()
function play(g,order){
  const before=g.save()
  assert.ok(JSON.parse(g.preview('axis',JSON.stringify(order))).ok,JSON.stringify(order))
  assert.ok(g.save()===before,'preview changed game')
  return issue(g,'axis',order)
}
function refuse(g,order){
  const before=g.save()
  for(const method of ['preview','apply']){
    const r=JSON.parse(g[method]('axis',JSON.stringify(order)))
    assert.equal(r.illegal?.case,'19.24',JSON.stringify(r.illegal))
    assert.ok(g.save()===before,'refused command changed game')
  }
}

for(const mode of ['newGame','combinedGame','combinedWithRail']){
  const g=mode==='combinedWithRail'?Game[mode]('campaign-game',7n,false):Game[mode]('campaign-game',7n)
  try{
    assert.equal(JSON.parse(g.save()).modules[flag],true)
    roundTrip(g)
  }finally{g.free()}
}

const save=exercise(opening())
// With no provider, server validation stops at configuration after loading
// and computing the legal menu. A malformed save fails earlier.
await assert.rejects(planLand(save,{}),{status:503,message:'No model configured for this commander.'})
const malformed=JSON.parse(save)
malformed.modules[flag]='yes'
await assert.rejects(planLand(JSON.stringify(malformed),{}),{status:400})
const legacy=JSON.parse(save)
delete legacy.modules[flag]
const g0=Game.load(JSON.stringify(legacy))
try{
  assert.deepEqual(options(g0),[])
  assert.equal(JSON.parse(g0.save()).modules[flag],undefined)
  roundTrip(g0)
}finally{g0.free()}

const pass=Game.load(save)
try{
  issue(pass,'axis','pass')
  assert.equal(view(pass).to_act,'cw')
  assert.deepEqual(options(pass),[])
  const state=JSON.parse(pass.save())
  assert.equal(state.pieces[foot].parent,brigade)
  assert.equal(state.pieces[guns].parent,null)
  assert.ok(state.pieces[old]&&!state.pieces[next])
  roundTrip(pass)
}finally{pass.free()}

// Hold the pieces fixed to isolate the month test (R assign_unit,
// f12ea74). These clock probes do not imply arrival before GT58/2
// during a campaign, or change the dates of the historical scenario.
for(const turn of [54,55,56,57,58,59]){
  const sample=JSON.parse(save)
  sample.clock.game_turn=turn
  const november=turn>=55&&turn<=58
  for(const id of [guns,foot]){
    const g=Game.load(JSON.stringify(sample))
    try{
      assert.deepEqual(options(g),november?[foot,guns]:[])
      play(g,attach(id))
      if(november)play(g,shift(id))
      else{
        refuse(g,shift(id))
        if(id===guns)refuse(g,{reassign:{piece:guns}})
      }
    }finally{g.free()}
  }
}

for(const first of [guns,foot]){
  const g=Game.load(save)
  try{
    assert.deepEqual(options(g),[foot,guns])
    for(const id of [foot,guns])refuse(g,shift(id))
    play(g,{detach:{piece:old}})
    play(g,attach(old))
    const before=JSON.parse(g.save())
    const load=before.sandfront.logistics.axis.units[old]
    assert.ok(load.ammo>0 && load.fuel>0)
    const second=first===foot?guns:foot
    for(const id of [first,second]){
      play(g,attach(id))
      const cp=JSON.parse(g.save()).pieces[id].cp_spent
      assert.equal(cp,2)
      const events=play(g,shift(id))
      const state=JSON.parse(g.save())
      assert.equal(state.pieces[id].cp_spent,cp)
      assert.equal(state.pieces[id].parent,hq)
      assert.equal(state.pieces[id].attached_to,hq)
      assert.deepEqual(options(g),id===first?[second]:[])
      const swaps=events.filter(e=>e.replaced).map(e=>e.replaced)
      assert.deepEqual(swaps,id===guns?[{was:old,piece:next}]:[])
      if(id===first){
        assert.equal(state.pieces[second].parent,second===foot?brigade:null)
        if(id===foot)assert.ok(state.pieces[old]&&!state.pieces[next])
      }
      if(id===guns){
        assert.equal(state.pieces[old],undefined)
        assert.equal(state.pieces[next].parent,guns)
        assert.equal(state.pieces[next].toe,before.pieces[old].toe)
        assert.equal(state.pieces[next].attached_to,hq)
        assert.equal(state.sandfront.logistics.axis.units[old],undefined)
        assert.deepEqual(state.sandfront.logistics.axis.units[next],load)
        assert.deepEqual(state.log.slice(0,before.log.length),before.log)
        assert.deepEqual([before.pieces[old].morale,state.pieces[next].morale],[2,1])
      }
      roundTrip(g)
      refuse(g,shift(id))
    }
  }finally{g.free()}
}
if(process.argv[2]==='--fixtures'){
  const dir=process.argv[3]
  mkdirSync(dir,{recursive:true})
  writeFileSync(join(dir,'transfers.json'),save)
}
console.log('Dated transfers verified in both orders, including replay IDs, supply and reload.')
