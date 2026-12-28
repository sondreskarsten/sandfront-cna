import {Game,LandOrders} from '../../land-runtime.mjs'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'

// Run from the repository root. No snapshots, orders or histories are written.
const [rules,rscript='Rscript',mode]=process.argv.slice(2)
assert.ok(rules,'Supply the sandfront-rules checkout')
const {versions,result:R}=JSON.parse(execFileSync(rscript,['--vanilla',
  'audit/2026-12-28-fallback35/fallback.R',rules],{encoding:'utf8',stdio:['ignore','pipe','pipe']}))
console.log('R profiles',versions,'allocation',R)
const read=g=>JSON.parse(g.view())
const field=JSON.parse(readFileSync('theatre3d/test-field-battle.json'))
const rha='unit:cw:4-rha',med='unit:cw:7-med'
function submit(g,v,o){
 const r=JSON.parse(g.apply(v.to_act,JSON.stringify(o)));if(!r.ok)throw Error(JSON.stringify(r.illegal));return r.ok
}
function start(){
 const g=Game.combinedGame('grazianis-offensive',23n)
 try{
 LandOrders.deploy(g)
 for(const o of field.slice(0,44))submit(g,read(g),o)
 return g.save()
 }finally{g.free()}
}
const snapshot=start()

const infantry=['unit:cw:1-krrc','unit:cw:3-cldgds']
function survivors(g){
 const v=read(g)
 return [...infantry,rha,med].map(id=>v.pieces[id].toe)
}
const dice=events=>events.flatMap(e=>e['die-rolled']??[])
const rng=g=>JSON.parse(g.save()).rng
const same=(g,h)=>assert.deepEqual(rng(g),rng(h))
const copyCheck=g=>{
 const s=g.save(),h=Game.load(s)
 try{assert.ok(h.save()===s,'Unstable save')}finally{h.free()}
}
function settle(g,first){
 const v=read(g),q=v.pending.losses.ask
 assert.equal(q.needed,R.needed)
 assert.deepEqual(q.options.map(o=>[o.piece,o.rate]),[[rha,5],[med,7]])
 assert.equal(q.usual[0].piece,med)
 const point={...q.options[first?0:1],points:1}
 const order=first?{'take-losses':{losses:[point]}}:'pass'
 const events=submit(g,v,order)
 const fight=events.find(e=>e.assault).assault
 const prisoners=events.find(e=>e['prisoners-taken'])['prisoners-taken']
 const captureDie=dice(events).find(d=>d.purpose==='prisoners from cw').value
 assert.equal(captureDie,3)
 assert.deepEqual([fight.target,fight.column,fight.attacker.reading,fight.defender.reading],
  ['C3922','+9',53,31])
 assert.deepEqual([fight.defender_raw,fight.defender.raw_lost,fight.defender.toe_lost],
  [R.strength,R.raw,4])
 const matching=first?R.first:R.reversed
 assert.deepEqual(survivors(g),matching.toe)
 assert.ok(fight.defender.captured)
 assert.ok(!events.some(e=>e['equipment-captured']))
 const required=Math.ceil((R.raw+point.rate)*R.pct/100)
 assert.deepEqual(prisoners,{hex:'C3921',side:'axis',points:Math.ceil(required/2)})
 assert.equal(prisoners.points,first?2:3)
 assert.equal(matching.prisoners,1)
 console.log(first?'4 RHA first':'7 Medium first',
  {remaining:matching.toe,captureQuota:required,prisoners:prisoners.points})
 assert.ok(read(g).pending['forced-retreat'])
 // The same actual retreat stays legal on both branches.
 submit(g,read(g),field[45])
 for(const id of [rha,med])assert.equal(read(g).pieces[id].location.hex,'C3926')
 copyCheck(g)
 return {fight,rolls:dice(events)}
}
const target='unit:it:157th-infantry-regt-hq'
function continueBattle(g,h){
 let escaped=false,changedOrder=false
 for(let after=1;after<=180;after++){
  const v=read(g),w=read(h)
  assert.deepEqual(v.clock,w.clock)
  assert.equal(v.to_act,w.to_act)
  assert.ok(!v.over && !w.over)
  const x=LandOrders.candidates(g,v)[0],y=LandOrders.candidates(h,w)[0]
  if(!changedOrder && JSON.stringify(x.order)!==JSON.stringify(y.order)){
   assert.deepEqual([x.order.move.pieces,y.order.move.pieces],[[rha],[med]])
   console.log('First different orders',after,x.order.move.pieces,y.order.move.pieces)
   changedOrder=true
  }
  const a=submit(g,v,x.order),b=submit(h,w,y.order)
  assert.deepEqual(dice(a),dice(b))
  const escapes=events=>events.find(e=>e['prisoners-escaped']?.hex==='C3921')?.['prisoners-escaped']
  if(escapes(a)){
   assert.deepEqual([escapes(a).rejoined,escapes(b).rejoined],[3,2])
   console.log('Prisoners rejoining at C3921',after,escapes(a),escapes(b))
   escaped=true
  }
  const fire=events=>events.find(e=>e.barrage?.target===target && e.barrage.firers.includes(rha))?.barrage
  if(!fire(a) && !fire(b))continue
  assert.ok(escaped && changedOrder)
  assert.deepEqual([v.clock.game_turn,v.clock.stage],[1,2])
  assert.deepEqual([fire(a).reading,fire(b).reading],[52,52])
  assert.deepEqual([fire(a).points,fire(b).points],[5,4])
  assert.deepEqual([fire(a).result,fire(b).result],[{lose:1},'no-effect'])
  assert.deepEqual([v.pieces[target].toe,w.pieces[target].toe],[1,1])
  assert.deepEqual([read(g).pieces[target].toe,read(h).pieces[target].toe],[0,1])
  same(g,h)
  copyCheck(g)
  copyCheck(h)
  console.log('First 4 RHA barrage against 157th HQ',after,fire(a),fire(b))
  return
 }
 assert.fail('No 4 RHA fire against 157th HQ in the observation window')
}
const native=Game.load(snapshot),row=Game.load(snapshot)
try{
 assert.deepEqual(settle(native,false),settle(row,true))
 same(native,row)
 if(mode!=='--allocation')continueBattle(native,row)
}finally{native.free();row.free()}
