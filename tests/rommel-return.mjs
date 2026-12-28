// The default returns Rommel automatically. R d7b9bb4, sequence.R,
// F136 B permits an advance instruction to a fixed on-map Axis unit hex.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdirSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {Game, LandOrders, LandBatch} from '../land-runtime.mjs'
import {issue, reopen, roundTrip, view} from './video-tools.mjs'
import {readField} from '../theatre3d/field-state.js'
import {unitStates} from '../theatre3d/unit-state.js'

const slug='operation-crusader', leader='unit:de:rommel'
const order=piece=>({'rommel-returns-to':{piece}})
const refusal=(g,piece)=>{
  const before=g.save(), request=JSON.stringify(order(piece))
  for (const method of ['preview','apply']){
    const result=JSON.parse(g[method]('axis',request))
    assert.equal(result.illegal?.case,'31.0',JSON.stringify(result))
    assert.ok(g.save()===before,method+' changed a refused nomination')
  }
}
function fixture(name,save){
  const dir=process.env.ROMMEL_SAVES
  if(!dir)return
  mkdirSync(dir,{recursive:true})
  writeFileSync(join(dir,name+'.json'),save)
}

function opening(t,readings){
  const g=Game.combinedWithReadings(slug,5n,true,readings)
  t.after(()=>g.free())
  LandOrders.deploy(g)
  let v=view(g)
  for(let i=0;i<35&&(v.support||v.to_act!=='axis');i++){
    issue(g,v.to_act,v.support?{campaign:'end'}:{'declare-initiative':{player_a:'axis'}})
    v=view(g)
  }
  assert.equal(v.to_act,'axis')
  assert.equal(v.clock.phase,'organisation')
  assert.ok(!v.pending&&!v.support)
  return g
}

// Use the controlled last patrol and dice from video-raiders.mjs. The
// actual phase transition performs the recall, return and initiative rolls.
function lastPatrol(t,save,turn,draws){
  const s=JSON.parse(save)
  s.player_a='cw'
  Object.assign(s.clock,{phase:'patrol',half:'B',segment:null,game_turn:turn})
  s.rng={seed:9,draws}
  const g=reopen(t,JSON.stringify(s))
  const events=issue(g,'axis','pass')
  const dice=events.filter(e=>e['die-rolled']?.purpose==="Rommel's recall").map(e=>e['die-rolled'].value)
  assert.deepEqual(dice,draws?[6,6]:[4,6])
  const after=view(g)
  assert.equal(after.clock.game_turn,turn+1)
  assert.equal(!!after.rommel_recalled,!!draws)
  assert.equal(after.rommel_return_hex,undefined)
  assert.equal(JSON.parse(g.save()).rommel_return_hex,undefined)
  roundTrip(g)
  return {after,events}
}

test('F136 A and missing reading use the same automatic return',t=>{
  const initial=Game.combinedWithReadings(slug,5n,true,{})
  const explicit=Game.combinedWithReadings(slug,5n,true,{F136:false})
  try{
    assert.ok(initial.save()===explicit.save())
    assert.equal(JSON.parse(initial.save()).rule_reference.rulings.F136,'A')
  }finally{initial.free();explicit.free()}
  const g=opening(t,{})
  const s=JSON.parse(g.save())
  s.rommel_recalled=true
  const away=reopen(t,JSON.stringify(s))
  assert.equal(view(away).rommel_return_options,undefined)
  refusal(away,'unit:de:104-schutzen-regt-hq')
  const {after}=lastPatrol(t,away.save(),58,0)
  assert.deepEqual(after.pieces[leader].location,s.pieces[leader].location)
  for(const invalid of [null,[],{F136:2},{F136:'true'},{'R-072':false},{F9999:true}]){
    assert.throws(()=>Game.combinedWithReadings(slug,5n,true,invalid))
  }
})

test('F136 B alone offers private fixed destinations, preserves staff action and rejoins before another roll',t=>{
  const start=opening(t,{F136:true})
  const s=JSON.parse(start.save())
  assert.equal(s.rule_reference.rulings.F136,'B')
  const chosen='unit:de:104-schutzen-regt-hq'
  const dest=s.pieces[chosen].location.hex
  assert.equal(dest,'C4216')
  refusal(start,chosen)
  const recall=lastPatrol(t,start.save(),57,872)
  assert.ok(recall.events.includes('rommel-recalled'))
  assert.equal(readField(recall.after).ids.has(leader),false)
  assert.equal(unitStates(recall.after).has(leader),false)

  // Exercise the Axis organisation window with the same recall flag.
  s.rommel_recalled=true
  const away=reopen(t,JSON.stringify(s))
  const before=view(away)
  const left=s.pieces[leader].location.hex
  const fallback=lastPatrol(t,away.save(),58,0)
  assert.equal(fallback.after.pieces[leader].location.hex,left)
  assert.ok(before.rommel_return_options.includes(chosen))
  assert.ok(!before.rommel_return_options.includes(leader))
  const target=LandOrders.brief(away,before)
  const plain=LandOrders.brief(away,{...before,rommel_return_options:undefined})
  assert.equal(target.recommended,plain.recommended)
  assert.equal(target.rommelReturn,left)
  assert.ok(target.legal['rommel-'+dest])
  const destinations=new Set(before.rommel_return_options.map(id=>before.pieces[id].location.hex))
  destinations.delete(left)
  assert.deepEqual(new Set(Object.keys(target.legal).filter(id=>id.startsWith('rommel-')).map(id=>id.slice(7))),destinations)
  refusal(away,leader)
  refusal(away,Object.values(s.pieces).find(p=>p.side==='cw'&&p.location.hex).id)
  refusal(away,'unit:de:nobody')

  const initial=away.save()
  fixture('away',initial)
  const plan=LandBatch.validate(away,{ids:['rommel-'+dest]})
  assert.deepEqual(plan[0].order,order(chosen))
  const receipt=[{'rommel-return-named':{hex:dest}}]
  assert.deepEqual(JSON.parse(away.preview('axis',JSON.stringify(order(chosen)))).ok,receipt)
  assert.ok(initial===away.save())
  assert.deepEqual(issue(away,'axis',order(chosen)),receipt)
  const named=away.save()
  fixture('named',named)
  assert.equal(view(away).rommel_return_hex,dest)
  assert.equal(LandOrders.brief(away).legal['rommel-'+dest],undefined)
  const unchanged=JSON.parse(named)
  assert.equal(unchanged.rommel_return_hex,dest)
  delete unchanged.rommel_return_hex
  assert.deepEqual(unchanged.log.pop(),{player:'axis',order:order(chosen)})
  assert.deepEqual(unchanged,JSON.parse(initial))
  roundTrip(away)

  const other=before.rommel_return_options.find(id=>before.pieces[id].location.hex!==dest)
  issue(away,'axis',order(other))
  assert.equal(view(away).rommel_return_hex,before.pieces[other].location.hex)
  refusal(away,leader)
  const moved=JSON.parse(named)
  moved.pieces[chosen].location={hex:left}
  for(const [turn,draws] of [[57,872],[58,0]]){
    const {after,events}=lastPatrol(t,JSON.stringify(moved),turn,draws)
    const returned=events.findIndex(e=>e['rommel-returned']?.hex===dest)
    assert.ok(returned>=0 && returned<events.findIndex(e=>e['die-rolled']?.purpose==="Rommel's recall"))
    assert.equal(after.pieces[leader].location.hex,dest)
    assert.equal(unitStates(after).get(leader)?.hex,draws?undefined:dest)
    assert.equal(readField(after).ids.has(leader),!draws)
  }
  moved.rommel_return_hex='C9999'
  assert.throws(()=>Game.load(JSON.stringify(moved)))
})
