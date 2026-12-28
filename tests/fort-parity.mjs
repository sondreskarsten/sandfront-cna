import assert from 'node:assert/strict'
import {test} from 'node:test'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {Game,LandOrders} from '../land-runtime.mjs'
import {issue,roundTrip} from './video-tools.mjs'

const tank='unit:cw:1-rtr',foot='unit:cw:1-6-rajrf'
const at='unit:it:1st-libyan-anti-tank-coy',gun='unit:it:1st-libyan-artillery-regt'
const base=(()=>{
  const g=Game.newGame('campaign-game',1n)
  try{LandOrders.deploy(g);return JSON.parse(g.save())}finally{g.free()}
})()
function shot({from,hex,level},kind,strong=false){
  const guns=strong?[gun,'unit:it:2nd-libyan-artillery-regt']:[gun]
  const s=structuredClone(base),anti=kind==='anti',victim=kind==='infantry'?foot:tank
  for(const p of Object.values(s.pieces))if(p.location.hex)p.location.hex=p.side==='cw'?'D3615':'B1705'
  for(const id of [...(anti?[at]:guns),victim,'supply:axis:1','supply:cw:1']){
    const p=s.pieces[id]
    p.location={hex:p.side==='cw'?hex:from}
    delete p.attached_to
  }
  s.clock={game_turn:1,stage:1,phase:'movement-combat',half:'A',segment:anti?'force-assignment':'position-determination'}
  s.pending={sealed:{step:anti?'assign-forces':'gun-positions',waiting:['axis','cw']}}
  s.player_a='axis'
  s.cycle=1
  s.modules.loss_choices=false
  s.fortifications=level==null?{}:{[hex]:level}
  s.minefields={}
  if(anti)s.combat.forward=[at]
  const g=Game.load(JSON.stringify(s))
  try{
    if(anti){
      const assign=assignments=>({'assign-forces':{assignments}})
      issue(g,'axis',assign([{piece:at,anti_armour:[{target:hex,points:2}]}]))
      const event=issue(g,'cw',assign([{piece:tank,close_assault:[{points:7}]}])).find(e=>e['anti-armour'])['anti-armour']
      assert.deepEqual([event.reading,event.points],[63,1])
      return [event.shift,event.damage]
    }
    issue(g,'axis',{'gun-positions':{forward:guns}})
    issue(g,'cw',{'gun-positions':{forward:[]}})
    const target='blind:'+hex+':'+kind+':1'
    issue(g,'axis',{barrage:{fires:guns.map(piece=>({piece,points:6,target}))}})
    const b=issue(g,'cw',{barrage:{fires:[]}}).find(e=>e.barrage).barrage
    assert.deepEqual([b.reading,b.points],[63,strong?7:4])
    assert.ok(['no-effect','pinned'].includes(b.result))
    const pinned=JSON.parse(g.save()).combat.pinned?.includes(victim)??false
    if(strong)assert.equal(b.result,'pinned')
    else assert.equal(pinned,b.result==='pinned')
    return [b.shift,Number(pinned)]
  }finally{g.free()}
}
const cases=[
  {from:'C3823',hex:'C3824',level:0},
  {from:'C3823',hex:'C3824',level:1},
  {from:'C3823',hex:'C3824',level:2},
  {from:'C4708',hex:'C4807'},
  {from:'E1729',hex:'E1829'},
  {from:'E3513',hex:'E3613'},
  {from:'E1729',hex:'E1829',level:1},
  {from:'E1729',hex:'E1829',level:0},
]
// Each row records (shift, damage) then (shift, pinned) for armour and infantry.
const oracle={
  shots:[[0,4,0,1,0,1],[-1,1,0,1,-1,1],[-2,1,0,1,-2,0],[-3,1,-2,0,-2,0],
         [-2,1,-2,0,-2,0],[-2,1,-2,0,-2,0],[-1,1,-1,1,-1,1],[0,4,0,1,0,1]],
  pins:[[-2,1],[-2,0],[-2,0],[-2,1]],
  detail:{tank:{lost:['Tank'],paid:6},foot:{lost:['Foot'],paid:6},both:{lost:['Tank','Foot'],paid:6},
    tankRound:{lost:[],paid:6},footRound:{lost:[],paid:6},ridge:{refused:'14.34'},
    reply:{lost:[],paid:6},downhill:{refused:'14.6'}}
}
const rules=process.env.SANDFRONT_RULES
if(rules)test('R 3a7317f | reproduce actual fort, fire and surrender calls',()=>{
  const git=(...args)=>execFileSync('git',['-C',rules,...args],{encoding:'utf8'}).trim()
  assert.equal(git('rev-parse','HEAD'),'3a7317f801a2e5466500f9679fcfa5083a1d14fc')
  assert.equal(git('status','--porcelain','--','R','NAMESPACE','data','inst/variants'),'')
  const script=fileURLToPath(new URL('../audit/2026-12-28-forts/probe.R',import.meta.url))
  const result=execFileSync(process.env.RSCRIPT||'Rscript',['--vanilla',script,rules],{encoding:'utf8'})
  assert.deepEqual(JSON.parse(result),oracle)
})
for(const [i,c] of cases.entries())test('§8.37 | '+c.hex+' level '+(c.level??'inherent')+' under anti-armour and two barrage classes',()=>{
  assert.deepEqual(['anti','armor','infantry'].flatMap(kind=>shot(c,kind)),oracle.shots[i])
})

test('§25.24 | equal shifts at levels two and three, pins ignored only at level three',()=>{
  const cities=[cases[3],cases[4],cases[5],{...cases[4],level:2}]
  assert.deepEqual(cities.map(c=>shot(c,'infantry',true)),oracle.pins)
})

const detailed=(()=>{
  const g=Game.combinedGame('campaign-game',1n)
  try{ LandOrders.deploy(g);return JSON.parse(g.save()) }finally{g.free()}
})()
function battle(ids,rounds,from='C3823',hex='C3824',ret=false){
  const s=structuredClone(detailed)
  for(const p of Object.values(s.pieces))if(p.location.hex)p.location.hex=p.side==='cw'?'D3615':'B1705'
  for(const id of [at,...ids]){
    const p=s.pieces[id]
    p.location={hex:p.side==='cw'?hex:from}
    delete p.attached_to
  }
  s.clock={game_turn:1,stage:1,phase:'movement-combat',half:'A',segment:'force-assignment'}
  s.pending={sealed:{step:'assign-forces',waiting:['axis','cw']}}
  s.player_a='axis'
  s.cycle=1
  s.modules.loss_choices=false
  s.fortifications={}
  s.minefields={}
  s.combat.forward=[at]
  s.sandfront.queue=[]
  const {cw,axis}=s.sandfront.logistics
  delete cw.dumps[hex]
  delete axis.dumps[from]
  axis.trucks=[]
  cw.trucks=[]
  for(const id of ids)cw.units[id].ammo=rounds[id]??0
  axis.units[at].ammo=10
  if(ret){s.player_a='cw';s.pending.sealed.waiting=['cw','axis']}
  return Game.load(JSON.stringify(s))
}
const commit=assignments=>({'assign-forces':{assignments}})
const attack=target=>commit([{piece:at,anti_armour:[{target,points:2}]}])
const ammunition=g=>[g.state.logistics.axis.units[at].ammo,g.state.logistics.cw.units[tank].ammo]

test('§50.12 | record both readings of who surrenders to anti-armour fire',()=>{
  for(const [key,ids,rounds,native] of [
    ['tank',[tank],{},['Tank']],
    ['foot',[foot],{},[]],
    ['both',[tank,foot],{},['Tank']],
    ['tankRound',[tank,foot],{[tank]:1},[]],
    ['footRound',[tank,foot],{[foot]:1},['Tank']],
  ]){
    const g=battle(ids,rounds)
    try{
      const {paid,lost}=oracle.detail[key]
      issue(g,'axis',attack('C3824'))
      assert.equal(ammunition(g)[0],10-paid)
      roundTrip(g)
      const events=issue(g,'cw',commit([]))
      assert.ok(events.some(e=>e['anti-armour']))
      const taken=events.flatMap(e=>e.surrendered?.pieces??[]).map(id=>({[tank]:'Tank',[foot]:'Foot'})[id])
      assert.deepEqual(taken,native,key)
      if(['foot','both','footRound'].includes(key))assert.notDeepEqual(taken,lost,key)
      else assert.deepEqual(taken,lost,key)
      assert.equal(ammunition(g)[0],10-paid)
      if(rounds[foot])assert.equal(g.state.logistics.cw.units[foot].ammo,1)
      roundTrip(g)
    }finally{g.free()}
  }
})

test('§14.34 | a roadless ridge blocks fire and leaves the full save untouched',()=>{
  const g=battle([tank,foot],{},'C4213','C4313')
  try{
    const before=g.save()
    const failed=JSON.parse(g.apply('axis',JSON.stringify(attack('C4313'))))
    assert.equal(failed.illegal.case,oracle.detail.ridge.refused)
    assert.ok(before===g.save())
    roundTrip(g)
  }finally{g.free()}
})

test('§14.6 | return fire costs ammunition only if the assault is exposed',()=>{
  for(const [from,hex,kind] of [['C3823','C3824','reply'],['C4121','C4020','downhill']]){
    const ref=oracle.detail[kind]
    // Seven assault points cost 14. One personal round remains for the R comparison.
    const g=battle([tank],{[tank]:15},from,hex,true)
    try{
      issue(g,'cw',commit([{piece:tank,close_assault:[{target:from,points:7}]}]))
      assert.deepEqual(ammunition(g),[10,1])
      roundTrip(g)
      const events=issue(g,'axis',commit([{piece:at,anti_armour:[{points:2}]}]))
      assert.equal(events.some(e=>!!e['anti-armour']),!ref.refused)
      assert.ok(!events.some(e=>e.surrendered))
      assert.deepEqual(ammunition(g),[10-(ref.paid??0),1])
      roundTrip(g)
    }finally{g.free()}
  }
})
