// Actual Land orders. No board edits except the explicit malformed-save controls.
// The legacy constructor remains covered independently by attached-trucks.mjs.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import '../land-orders.js'

const alt=process.env.SANDFRONT_TEST_LAND_PKG
const pkg=alt?pathToFileURL(resolve(alt)+'/'):new URL('../land/src/pkg/',import.meta.url)
const {default:init,Game}=await import(new URL('cna_web.js',pkg))
await init({module_or_path:await readFile(new URL('cna_web_bg.wasm',pkg))})
const {LandOrders}=globalThis
const csv=await readFile(new URL('../audit/2026-12-28-attached-trucks/cases.csv',import.meta.url),'utf8')
const [columns,...cases]=csv.trim().split(/\r?\n/).map(line=>line.split(','))
const sites=cases.map(values=>Object.fromEntries(columns.map((key,i)=>[key,values[i]])))
const slug='grazianis-offensive',axis='axis',supply='supply:axis:16'
const view=g=>JSON.parse(g.view())
const state=g=>JSON.parse(g.save())
const stock=(light,medium,heavy)=>({light,medium,heavy})
const release=(piece,trucks,convoy=1)=>({'release-attached-trucks':{piece,convoy,trucks}})
const transfer=points=>({'transfer-supply-transport':{piece:supply,convoy:1,points}})
const flag=g=>view(g).modules.attached_trucks

function apply(g,order){
  const v=view(g)
  const {ok,illegal}=JSON.parse(g.apply(v.to_act,JSON.stringify(order)))
  assert.ok(ok,JSON.stringify({clock:v.clock,order,illegal}))
  return ok
}
function refused(g,order,rule){
  const before=g.save(),v=view(g)
  for(const op of ['preview','apply']){
    const result=JSON.parse(g[op](v.to_act,JSON.stringify(order)))
    assert.equal(result.illegal?.case,rule,JSON.stringify({op,order,result}))
    assert.ok(g.save()===before,'refusal changed the game')
  }
}
function reload(g){
  const saved=g.save()
  const copy=Game.load(saved)
  try{
    assert.ok(copy.save()===saved,'save changed after reload')
    assert.ok(copy.view()===g.view(),'player view changed after reload')
  }finally{copy.free()}
}
function movePhase(g){
  for(let i=0;i<26;i++){
    const v=view(g)
    if(v.clock.segment==='movement'){
      assert.equal(v.to_act,axis)
      return
    }
    apply(g,v.pending?.['declare-zoc']?{'declare-zoc':{exerting:[]}}:'pass')
  }
  assert.fail('no movement')
}
function organise(g){
  LandOrders.deploy(g)
  assert.equal(view(g).clock.phase,'initiative-declaration')
  apply(g,{'declare-initiative':{player_a:axis}})
  assert.equal(view(g).clock.phase,'organisation')
}

test('§59.63 | only new Graziani Land games allocate a row once',()=>{
  const supported=new Set([slug,'campaign-game','italian-campaign'])
  const scenarios=JSON.parse(Game.scenarios())
  assert.equal(scenarios.length,9)
  for(const {slug:name} of scenarios){
    const old=Game.newGame(name,67n)
    try{
      assert.equal(flag(old),undefined)
      assert.equal(state(old).attached_trucks,undefined)
      if(!supported.has(name)){
        assert.throws(()=>Game.landWithAttachedTrucks(name,67n),/Graziani/)
        continue
      }
      const g=Game.landWithAttachedTrucks(name,67n)
      try{
        assert.equal(flag(g),true)
        const a=state(old),b=state(g)
        assert.deepEqual(b.pieces,a.pieces)
        assert.deepEqual(b.pending_motorisation,a.pending_motorisation)
        assert.equal(view(g).attached_trucks.cw,undefined)
        for(const side of ['cw','axis']){
          const remaining=structuredClone(a.motorisation[side])
          for(const [id,attached] of Object.entries(b.attached_trucks[side])){
            const owner=b.pieces[id]
            assert.equal(owner.side,side)
            assert.equal(owner.kind,'hq')
            const hex=owner.location.hex
            assert.ok(hex)
            assert.ok((remaining[hex]??0)>=attached.medium)
            if(attached.medium)remaining[hex]-=attached.medium
            if(remaining[hex]===0)delete remaining[hex]
          }
          assert.deepEqual(b.motorisation[side],remaining)
        }
        organise(g)
        assert.equal(view(g).truck_release_options,undefined)
        reload(g)
      }finally{g.free()}
    }finally{old.free()}
  }
})

for(const row of sites)test('§8.97 | attached transport follows '+row.hq,t=>{
  const g=Game.landWithAttachedTrucks(slug,53n)
  t.after(()=>g.free())
  const {piece,hex,step}=row
  const original=stock(+row.light,+row.medium,+row.heavy)
  const draw=stock(0,Math.min(30,+row.medium),Math.max(0,30-row.medium))
  const order=release(piece,draw)
  const place={place:{piece:supply,hex}}
  const eligible=Number(row.can_place)
  assert.deepEqual(view(g).attached_trucks.axis[piece],original)
  assert.equal(view(g).motorisation.axis[hex],undefined)
  if(eligible){
    apply(g,place)
    apply(g,{'place-starting-trucks':{pool:2,hex,trucks:stock(1,0,0)}})
    refused(g,order,'59.2')
  }else refused(g,place,'59.2')
  organise(g)
  const before=view(g).motorisation.axis
  const march={move:{pieces:[piece],path:[step]}}
  const other=g.fork()
  try{
    movePhase(other)
    apply(other,march)
    const moved=view(other)
    assert.equal(moved.pieces[piece].location.hex,step)
    assert.deepEqual(moved.attached_trucks.axis[piece],original)
    assert.deepEqual(moved.motorisation.axis,before)
    assert.equal(moved.truck_release_options,undefined)
    refused(other,order,'8.97')
    reload(other)
  }finally{other.free()}
  if(!eligible)return
  assert.deepEqual(view(g).truck_release_options,[{piece,hex,convoy:1,trucks:original}])
  refused(g,{'attach-motorisation':{piece:supply}},'32.31')
  refused(g,transfer(1),'32.32')
  refused(g,release(piece,draw,0),'8.97')
  refused(g,release(piece,stock(0,0,0)),'8.95')
  refused(g,release(piece,stock(0,original.medium+1,0)),'8.95')
  refused(g,release('unit:cw:4-in-hq',draw),'8.97')
  const senior=stock(original.light,original.medium-draw.medium,original.heavy-draw.heavy)
  const saved=g.save()
  assert.deepEqual(JSON.parse(g.preview(axis,JSON.stringify(order))),{ok:[]})
  assert.ok(saved===g.save(),'preview mutated the ledgers')
  apply(g,order)
  assert.deepEqual(view(g).attached_trucks.axis[piece],senior)
  assert.deepEqual(view(g).supply_convoys.axis[0].trucks,{...draw,light:1})
  refused(g,order,'8.95')
  apply(g,transfer(30))
  assert.equal(view(g).pieces[supply].motorised,30)
  assert.deepEqual(view(g).supply_convoys.axis[0].trucks,stock(1,0,0))
  refused(g,transfer(1),'32.32')
  reload(g)
  if(hex==='C4218'){
    for(const forge of [
      s=>{s.pieces[piece].side='cw'},
      s=>{s.pieces[piece].location.hex=step},
      s=>{s.pieces[supply].load.ammo--},
      s=>{s.starting_loads={[piece]:{ammo:1,fuel:0}}},
      s=>{s.motorisation.axis[hex]=25},
      s=>{s.attached_trucks.axis[piece]=original},
      s=>{s.pieces[supply].motorised=60},
      s=>{s.supply_convoys.axis[0].trucks.heavy=1},
    ]){
      const s=state(g)
      forge(s)
      assert.throws(()=>Game.load(JSON.stringify(s)),/transport or owner/)
    }
  }
  const returned=g.fork()
  try{
    apply(returned,transfer(-30))
    const v=view(returned)
    assert.deepEqual(v.supply_convoys.axis[0].trucks,stock(1,30,0))
    assert.deepEqual(v.attached_trucks.axis[piece],senior)
    reload(returned)
  }finally{returned.free()}
  movePhase(g)
  apply(g,march)
  const moved=view(g)
  assert.deepEqual(moved.attached_trucks.axis[piece],senior)
  assert.equal(moved.pieces[piece].location.hex,step)
  assert.equal(moved.pieces[supply].location.hex,hex)
  assert.equal(moved.supply_convoys.axis[0].hex,hex)
  assert.equal(moved.pieces[supply].motorised,30)
  assert.deepEqual(moved.motorisation.axis,before)
  reload(g)
  if(hex==='C4218')replay(g,slug)
})

function replay(g,scenario){
  const other=Game.landWithAttachedTrucks(scenario,53n)
  try{
    for(const {player,order} of state(g).log){
      const result=JSON.parse(other.apply(player,JSON.stringify(order)))
      assert.ok(result.ok,JSON.stringify({player,order,result}))
    }
    assert.ok(other.save()===g.save(),'order replay changed the position')
  }finally{other.free()}
}
