import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,LandOrders} from '../land-runtime.mjs'
import {issue,reopen,roundTrip,view} from './video-tools.mjs'

const bn='unit:cw:1-6-rajrf',foe='unit:it:viii-libyan-bn',from='C3824',target='C3823'
const assign=assignments=>({'assign-forces':{assignments}})
const attack=assign([{piece:bn,close_assault:[{points:6,target}]}])
const assault={assault:{target}}
const stock=ammo=>({ammo,stores:0,fuel:0,water:0})
const baseline=(()=>{
  const g=Game.combinedGame('campaign-game',5n)
  try{LandOrders.deploy(g);return JSON.parse(g.save())}finally{g.free()}
})()
function scenario(defence=0){
  const s=structuredClone(baseline)
  for(const p of Object.values(s.pieces))if(p.location.hex)p.location.hex=p.side==='cw'?'D3615':'B1705'
  for(const [id,h] of [[bn,from],[foe,target]]){
    s.pieces[id].location={hex:h}
    delete s.pieces[id].attached_to
  }
  s.clock={game_turn:1,stage:1,phase:'movement-combat',half:'A',segment:'force-assignment'}
  s.player_a='cw'
  s.cycle=1
  s.pending={sealed:{step:'assign-forces',waiting:['cw','axis']}}
  s.modules.loss_choices=false
  s.sandfront.queue=[]
  const {axis,cw}=s.sandfront.logistics
  axis.units[foe].ammo=defence
  delete axis.dumps[target]
  axis.trucks=[]
  cw.trucks=[cw.trucks.find(t=>!t.attached)]
  Object.assign(cw.trucks[0],{hex:from,attached:bn,cargo:stock(2)})
  cw.dumps[from]=stock(2)
  cw.units[bn].ammo=2
  return s
}
function balance(g){
  const {cw}=JSON.parse(g.save()).sandfront.logistics
  return [cw.units[bn].ammo,cw.dumps[from].ammo,cw.trucks[0]?.cargo.ammo]
}
function seal(t,s){
  const g=reopen(t,JSON.stringify(s))
  const e=issue(g,'cw',attack)
  assert.ok(!e.some(x=>x.campaign?.includes('ammunition')))
  assert.deepEqual(balance(g),[0,0,0])
  roundTrip(g)
  return reopen(t,g.save())
}
function reveal(g,defence=0){
  const e=issue(g,'axis',assign(defence?[{piece:foe,close_assault:[{points:defence}]}]:[]))
  assert.ok(e.some(x=>x.campaign?.includes('6 ammunition for combat')))
  assert.equal(view(g).clock.segment,'close-assault')
  roundTrip(g)
}
test('§15.15 | dry surrender returns sealed ammunition to each original holding',t=>{
  const g=seal(t,scenario())
  reveal(g)
  const events=issue(g,'cw',assault)
  assert.ok(events.some(x=>x.surrendered?.pieces.includes(foe)))
  assert.ok(!events.some(x=>x.assault||x['die-rolled']))
  assert.deepEqual(balance(g),[2,2,2])
  roundTrip(g)
})

test('§15.15 | any fighting defence spends the attack, a declined attack gets no credit',t=>{
  for(const defence of [2,5]){
    const g=seal(t,scenario(defence))
    reveal(g,defence)
    const e=issue(g,'cw',assault)
    assert.ok(e.some(x=>x.assault))
    assert.deepEqual(balance(g),[0,0,0])
    roundTrip(g)
  }
  const g=reopen(t,JSON.stringify(scenario()))
  issue(g,'cw',assign([]))
  issue(g,'axis',assign([]))
  assert.deepEqual(balance(g),[2,2,2])
  assert.equal(g.state.logistics.cw.assaultBills,undefined)
})

test('§15.15 | old paid assignments have no inferred credit, an absent truck is not recreated',t=>{
  const g=seal(t,scenario())
  const old=JSON.parse(g.save())
  delete old.sandfront.logistics.cw.assaultBills
  const legacy=reopen(t,JSON.stringify(old))
  reveal(legacy)
  issue(legacy,'cw',assault)
  assert.deepEqual(balance(legacy),[0,0,0])
  const damaged=JSON.parse(g.save())
  damaged.sandfront.logistics.cw.trucks=[]
  const lost=reopen(t,JSON.stringify(damaged))
  reveal(lost)
  issue(lost,'cw',assault)
  assert.deepEqual(balance(lost),[2,2,undefined])
  roundTrip(lost)
})

test('§15.15 | a refilled lot cannot exceed the amount it held before assignment',t=>{
  const s=JSON.parse(seal(t,scenario()).save())
  s.sandfront.logistics.cw.dumps[from].ammo=2
  const g=reopen(t,JSON.stringify(s))
  reveal(g)
  issue(g,'cw',assault)
  assert.deepEqual(balance(g),[2,2,2])
  roundTrip(g)
})

test('§15.15 | no early disclosure, insufficient attack ammunition or fabricated payment',t=>{
  const wet=seal(t,scenario(5)),dry=seal(t,scenario())
  const log=g=>JSON.parse(g.save()).sandfront.logistics.cw
  assert.deepEqual(log(wet),log(dry))
  const poor=scenario()
  poor.sandfront.logistics.cw.units[bn].ammo=1
  const g=reopen(t,JSON.stringify(poor)),before=g.save()
  assert.ok(JSON.parse(g.apply('cw',JSON.stringify(attack))).illegal)
  assert.equal(g.save()===before,true)
  for(const alter of [
    b=>b.paid[0][1]++,
    b=>{b.targets={C3825:6}},
    b=>{b.targets[target]++;b.paid[0][1]++},
    b=>{b.paid=[['unit',6]]},
    b=>{b.paid=[['dump',6]]},
    b=>{b.paid=[['unit',2],['unit',2],['unit',2]]},
    b=>{b.hex=target},
    b=>{b.draws.unit[0]=0},
    b=>{b.draws.dump[2]++},
    b=>{b.draws.T9999=[2,2,0]},
  ]){
    const forged=JSON.parse(dry.save())
    alter(forged.sandfront.logistics.cw.assaultBills[bn])
    assert.throws(()=>Game.load(JSON.stringify(forged)),/assault ammunition|Assault payment/)
  }
})

test('§15.15 | split assault releases only the cancelled destination, once across reload',t=>{
  const other='C3724',s=scenario(),at='unit:it:1st-libyan-anti-tank-coy'
  s.pieces[at].location={hex:other}
  delete s.pieces[at].attached_to
  s.sandfront.logistics.axis.units[at].ammo=0
  const g=reopen(t,JSON.stringify(s))
  issue(g,'cw',assign([{piece:bn,close_assault:[{points:3,target},{points:3,target:other}]}]))
  assert.deepEqual(balance(g),[0,0,0])
  reveal(g)
  issue(g,'cw',assault)
  assert.equal(balance(g).reduce((a,b)=>a+b),3)
  const again=reopen(t,g.save()),before=again.save()
  assert.ok(JSON.parse(again.apply('cw',JSON.stringify(assault))).illegal)
  assert.equal(again.save()===before,true)
  issue(again,'cw',{assault:{target:other}})
  assert.deepEqual(balance(again),[2,2,2])
  assert.equal(again.state.logistics.cw.assaultBills,undefined)
  roundTrip(again)
})

// Isolate the detailed ledger pricing of a shooter in both roles. No
// assumption about anti-armour target selection or dice in this control.
test('§50.2 | cancelling close assault preserves the same shooter’s anti-armour charge',()=>{
  const L=globalThis.SandLogistics
  function soldier(id,side,h){
    return {id,name:'ordinary infantry',kind:'combat',nation:side==='cw'?'cw':'it',side,unit_type:'Infantry',
      location:{hex:h},cp_spent:0,cpa:'10',toe:5,equivalent:'battalion',weapons:[]}
  }
  const c={side:'cw',turn:1,stage:1,group:1,scenario:'campaign-game',phase:'movement-combat',
    view:{pieces:{gun:soldier('gun','cw',from),foe:soldier('foe','axis',target)},
      weather:'normal',zoc:{},player_a:'cw',clock:{half:'A',segment:'force-assignment'}},
    roll:()=>2,effect:()=>{},emit:()=>{}}
  c.logistics=L.create(c)
  for(const side of ['axis','cw'])Object.assign(c.logistics[side],{trucks:[],dumps:{},dummies:[]})
  c.logistics.cw.units.gun.ammo=10
  c.logistics.axis.units.foe.ammo=0
  const order=assign([{piece:'gun',anti_armour:[{points:1,target}],close_assault:[{points:3,target}]}])
  const settle=(o,e)=>L.call(c,'land.settle',[o,e,[]],c.view)
  settle(order,[])
  assert.equal(c.logistics.cw.units.gun.ammo,4)
  c.view.clock.segment='close-assault'
  settle(assault,[{surrendered:{pieces:['foe']}}])
  assert.equal(c.logistics.cw.units.gun.ammo,7)
})

test('§15.15 | two shooters return their shares to a common dump across a sealed reload',t=>{
  const s=scenario(),second='unit:cw:1-rfslr',cw=s.sandfront.logistics.cw
  s.pieces[second].location={hex:from}
  delete s.pieces[second].attached_to
  cw.trucks=[]
  cw.units[bn].ammo=cw.units[second].ammo=0
  cw.dumps[from].ammo=12
  const g=reopen(t,JSON.stringify(s))
  issue(g,'cw',assign([bn,second].map(piece=>({piece,close_assault:[{points:6,target}]}))))
  assert.equal(balance(g)[1],0)
  const again=reopen(t,g.save())
  issue(again,'axis',assign([]))
  issue(again,'cw',assault)
  assert.equal(balance(again)[1],12)
  roundTrip(again)
})
