// Node 24, combined bindings. The public trace uses only real orders.
// The isolated support cases below reuse its counters and a fixed die.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {Game,LandBatch,LandOrders} from '../land-runtime.mjs'
import {view,issue,roundTrip} from './video-tools.mjs'

const site='E1730', payer='unit:cw:1-polcv'
const blast=n=>'blow-'+site+'-'+n
const orders=(v)=>v.raids.filter(o=>o.hex===site&&o.id.startsWith('blow-')).map(o=>o.id)
const stock={ammo:11,water:13,stores:17,fuel:19}
// Fixed-roll results from audit/2026-12-28-demolition38/oracle.R.
const left=[
  {ammo:9,fuel:17,stores:15,water:11},
  {ammo:8,fuel:15,stores:13,water:10},
  {ammo:7,fuel:12,stores:11,water:8}
]
const costs={
  '1-pol':[4,8,10],'2-pol':[4,8,10],'3-pol':[4,8,10],
  'kopanski-mg':[3,6,8],'1-polcv':[15,30,45],
  '1-pol-at':[],'1-pol-arty':[],
  // A zero-TOE HQ is excluded by the existing native payer filter.
  'polish-hq':[]
}

function opening(t){
  const start=Game.combinedWithReadings('grazianis-offensive',7n,true,{F118:false,F122:false,F136:false})
  let setup
  try{setup=LandBatch.deploy(start)}finally{start.free()}
  const game=Game.load(setup.save)
  t.after(()=>game.free())
  let arrivals
  for(let n=1;n<=800;n++){
    const v=view(game)
    assert.equal(v.clock.game_turn,1)
    if(arrivals&&v.to_act==='cw'&&!v.pending&&!v.support&&v.clock.segment==='close-assault'&&
        !v.assaults_to_resolve.length)break
    const pick=LandOrders.candidates(game,v)[0]
    const result=JSON.parse(game.apply(v.to_act,JSON.stringify(pick.order)))
    assert.ok(result.ok,JSON.stringify(result.illegal))
    const landed=result.ok.find(e=>e.arrived?.pieces.includes(payer))?.arrived
    if(landed){
      assert.deepEqual([v.clock.stage,landed.at.hex],[3,site])
      arrivals=landed.pieces
    }
  }
  assert.deepEqual([...(arrivals??[])].sort(),Object.keys(costs).map(k=>'unit:cw:'+k).sort())
  const v=view(game)
  assert.deepEqual([v.to_act,v.clock.segment,v.assaults_to_resolve],['cw','close-assault',[]])
  assert.deepEqual(orders(v),[1,2,3].map(blast))
  return {game,stack:arrivals.map(id=>v.pieces[id])}
}

function campaign(game,stack){
  const saved=game.save(), records=JSON.parse(saved).sandfront.logistics.cw.units
  // Phase D has added the counters. They have yet to move or reach their
  // first support window, so this also exercises unmodified older saves.
  for(const p of stack)assert.equal(records[p.id],undefined)
  const waiting=game.fork()
  let normal
  try{
    issue(waiting,'cw','pass')
    issue(waiting,'cw','pass')
    assert.equal(view(waiting).support.phase,'convoy')
    normal=JSON.parse(waiting.save()).sandfront.logistics.cw.units
    for(const p of stack)assert.ok(normal[p.id])
  }finally{waiting.free()}
  for(const n of [1,2,3]){
    const q=Game.load(saved)
    try{
      const order={raid:blast(n)}
      assert.equal(JSON.parse(q.preview('cw',JSON.stringify(order))).hidden,'dice')
      assert.ok(q.save()===saved,'Preview registered a counter or rolled dice')
      issue(q,'cw',order)
      assert.equal(view(q).pieces[payer].cp_spent,15*n)
      const paid=q.save()
      const units=JSON.parse(paid).sandfront.logistics.cw.units
      assert.deepEqual(units[payer],{...normal[payer],cp:15*n})
      delete units[payer]
      assert.deepEqual(units,records)
      assert.deepEqual(orders(view(q)),[])
      assert.ok(JSON.parse(q.apply('cw',JSON.stringify(order))).illegal)
      assert.ok(q.save()===paid,'Repeat attempt spent CP or changed supplies')
      roundTrip(q)
      issue(q,'cw','pass')
      issue(q,'cw','pass')
      const later=JSON.parse(q.save()).sandfront.logistics.cw.units
      for(const p of stack)assert.deepEqual(later[p.id],p.id===payer?{...normal[p.id],cp:15*n}:normal[p.id])
    }finally{q.free()}
  }
  assert.ok(game.save()===saved)
}

const L=globalThis.SandLogistics, A=globalThis.SandRaids
function context(stack,early=false){
  const pieces=Object.fromEntries(stack.map(p=>[p.id,p]))
  const c={side:'cw',turn:1,stage:3,group:1,scenario:'grazianis-offensive',phase:'logistics',
    view:{pieces:early?pieces:{},weather:'normal',zoc:{}},effects:[],raids:{},air:{axis:{},cw:{}},rolls:0}
  c.roll=()=>{c.rolls++;return 4}
  c.effect=e=>c.effects.push(e)
  c.emit=()=>{}
  c.logistics=L.create(c)
  for(const side of ['cw','axis'])Object.assign(c.logistics[side],{dumps:{},trucks:[],dummies:[]})
  L.deposit(c,site,stock)
  L.begin(c)
  c.phase='movement-combat'
  c.view={...c.view,pieces,to_act:'cw',player_a:'cw',pending:null,
    clock:{phase:c.phase,game_turn:1,stage:3,segment:'close-assault',half:'A'}}
  return c
}

function isolated(stack){
  for(const p of stack){
    const bills=costs[p.id.slice('unit:cw:'.length)]
    for(const n of [1,2,3]){
      const c=context([p])
      assert.deepEqual(A.options(c).filter(o=>o.hex===site).map(o=>o.id),bills.map((_,i)=>blast(i+1)))
      assert.equal(c.logistics.cw.units[p.id],undefined)
      if(!bills.length){
        assert.throws(()=>A.act(c,blast(n)),/Unavailable raid/)
        assert.equal(c.rolls,0)
        assert.equal(c.logistics.cw.units[p.id],undefined)
      }else{
        A.act(c,blast(n))
        assert.equal(c.rolls,1)
        assert.deepEqual(c.effects,[{kind:'cp',piece:p.id,amount:bills[n-1]}])
        assert.equal(c.logistics.cw.units[p.id].cp,bills[n-1])
      }
    }
  }
}

function compare(stack,early){
  for(const n of [1,2,3]){
    const c=context(stack,early),army=c.logistics.cw
    // Preserve a prior personal load, including an empty tank.
    if(early)Object.assign(army.units[payer],{ammo:2,fuel:0})
    A.act(c,blast(n))
    assert.deepEqual(c.effects,[{kind:'cp',piece:payer,amount:15*n}])
    assert.deepEqual(army.dumps[site],left[n-1])
    if(early)assert.deepEqual([army.units[payer].ammo,army.units[payer].fuel],[2,0])
    assert.equal(c.rolls,1)
    assert.throws(()=>A.act(c,blast(n)),/Unavailable raid/)
    assert.equal(c.rolls,1)
  }
}

test('§54.14 first action after reinforcement landing',async t=>{
  const {game,stack}=opening(t)
  await t.test('Previously registered payers retain their own stocks',()=>compare(stack,true))
  await t.test('Three public E1730 orders, reload and ordinary convoy registration',()=>campaign(game,stack))
  await t.test('Every member of the arriving brigade in isolation',()=>isolated(stack))
  await t.test('Unregistered arrivals pay the same CP and roll as existing units',()=>compare(stack,false))
})
