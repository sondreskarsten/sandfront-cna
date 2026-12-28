// Characterise historic Land setup independently from the Combined game.
// Same input rows as audit/2026-12-28-attached-trucks/check.R. No edited saves.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {join} from 'node:path'
import {Game as Campaign, LandOrders} from '../land-runtime.mjs'

const csv=await readFile(new URL('../audit/2026-12-28-attached-trucks/cases.csv',import.meta.url),'utf8')
const [header,...lines]=csv.trim().split(/\r?\n/).map(line=>line.split(','))
const rows=lines.map(values=>Object.fromEntries(header.map((key,i)=>[key,values[i]])))
assert.equal(rows.length,4)
// Optional CI-built Land package. Combined always uses its own packaged JS and WASM pair.
const pkg=process.env.SANDFRONT_TEST_LAND_PKG
let Land=Campaign
if(pkg){
  const api=await import(pathToFileURL(join(pkg,'cna_web.js')))
  await api.default({module_or_path:await readFile(join(pkg,'cna_web_bg.wasm'))})
  Land=api.Game
}
const slug='grazianis-offensive',supply='supply:axis:16'
const view=g=>JSON.parse(g.view())
const apply=(g,order,side='axis')=>JSON.parse(g.apply(side,JSON.stringify(order)))
function issue(g,order,side){
  const {ok,illegal}=apply(g,order,side)
  assert.ok(Array.isArray(ok),JSON.stringify({order,illegal}))
  return ok
}
function refuse(g,order,rule){
  const before=g.save()
  const {illegal}=apply(g,order)
  assert.equal(illegal?.case,rule)
  assert.equal(g.save(),before)
}
function organisation(g){
  LandOrders.deploy(g)
  for(let i=0;i<35;i++){
    const v=view(g)
    if(!v.support){
      assert.equal(v.clock.phase,'initiative-declaration')
      issue(g,{'declare-initiative':{player_a:'axis'}})
      return
    }
    issue(g,{campaign:'end'},v.to_act)
  }
  assert.fail('initiative missing')
}
function movement(g){
  for(let i=0;i<35;i++){
    const v=view(g)
    if(v.clock.segment==='movement'){
      assert.equal(v.to_act,'axis')
      return
    }
    issue(g,v.support?{campaign:'end'}:v.pending?.['declare-zoc']?{'declare-zoc':{exerting:[]}}:'pass',v.to_act)
  }
  assert.fail('no first Axis movement')
}
const place=hex=>({place:{piece:supply,hex}})
const attach={'attach-motorisation':{piece:supply}}
const march=({piece,step})=>({move:{pieces:[piece],path:[step]}})

for(const row of rows)test('§59.63 | Land deployment, supply and ownership at '+row.hex,t=>{
  const g=Land.newGame(slug,53n)
  t.after(()=>g.free())
  const {hex,piece,step}=row
  const pooled=Number(row.pooled)
  assert.equal(Number(row.attached),Number(row.medium)+Number(row.heavy))
  assert.equal(view(g).motorisation.axis[hex],pooled)
  if(Number(row.can_place))issue(g,place(hex))
  else refuse(g,place(hex),'59.2')
  organisation(g)
  const v=view(g)
  assert.equal(v.clock.phase,'organisation')
  assert.equal(v.pieces[piece].location.hex,hex)
  assert.equal(v.pieces[piece].motorised??0,0)
  if(Number(row.can_place)){
    assert.equal(v.pieces[supply].location.hex,hex)
    const copy=g.fork()
    try{
      if(pooled<30)refuse(copy,attach,'32.31')
      else{
        issue(copy,attach)
        assert.equal(view(copy).pieces[supply].motorised,30)
        assert.equal(view(copy).motorisation.axis[hex]??0,pooled-30)
        refuse(copy,attach,'32.31')
      }
    }finally{copy.free()}
  }
  // Move the HQ from the untouched fork. There are no trucks on the Land piece.
  movement(g)
  const before=view(g).motorisation.axis
  issue(g,march(row))
  const after=view(g)
  assert.equal(after.pieces[piece].location.hex,step)
  assert.deepEqual(after.motorisation.axis,before)
  assert.equal(after.motorisation.axis[hex],pooled)
  if(Number(row.can_place)){
    assert.equal(after.pieces[supply].location.hex,hex)
    refuse(g,attach,'32.31')
  }
  const reloaded=Land.load(g.save())
  try{assert.deepEqual(view(reloaded).motorisation.axis,before)}finally{reloaded.free()}
})

test('§59.63 | Combined trucks follow the formation or report why they stayed',t=>{
  const game=Campaign.combinedWithReadings(slug,53n,true,{})
  t.after(()=>game.free())
  organisation(game)
  movement(game)
  for(const row of rows){
    const g=game.fork()
    try{
      const {piece,hex,step}=row
      const v=view(g)
      assert.equal(v.motorisation,undefined)
      assert.equal(v.starting_truck_options,undefined)
      const stock=g.state.logistics.axis.trucks
      const source=stock.filter(k=>k.hex===hex && k.attached).map(k=>({...k}))
      assert.ok(source.length)
      for(const type of ['light','medium','heavy']){
        assert.equal(source.filter(k=>k.type===type).reduce((n,k)=>n+k.count,0),Number(row[type]))
      }
      for(const k of source){
        assert.ok(k.attached===piece || v.pieces[k.attached].attached_to===piece)
      }
      const events=issue(g,march(row))
      assert.equal(view(g).pieces[piece].location.hex,step)
      for(const before of source){
        const matching=g.state.logistics.axis.trucks.filter(k=>k.id===before.id)
        assert.equal(matching.length,1)
        const [truck]=matching
        assert.equal(truck.count,before.count)
        assert.equal(truck.type,before.type)
        if(truck.attached){
          assert.equal(truck.attached,before.attached)
          assert.equal(truck.hex,step)
        }else{
          assert.equal(truck.hex,hex)
          assert.ok(events.some(e=>e.campaign?.includes(truck.id+' left behind')))
        }
      }
    }finally{g.free()}
  }
})

test('§32.32 | named and pooled points are distinct, with phase checks',t=>{
  const g=Land.newGame(slug,67n)
  t.after(()=>g.free())
  if(!view(g).starting_truck_options){
    assert.ok(!pkg,'expected the opt-in named convoy API in the supplied package')
    return t.skip('packaged Land build predates named convoys')
  }
  const hex='C4218'
  const select={pool:2,hex,trucks:{light:1,medium:0,heavy:5}}
  const order={'place-starting-trucks':select}
  const transfer={'transfer-supply-transport':{piece:supply,convoy:1,points:5}}
  issue(g,place(hex))
  issue(g,order)
  refuse(g,transfer,'59.2')
  organisation(g)
  const check=(pooled,carried,heavy)=>{
    const v=view(g)
    assert.equal(v.motorisation.axis[hex]??0,pooled)
    assert.equal(v.pieces[supply].motorised??0,carried)
    assert.deepEqual(v.supply_convoys.axis[0].trucks,{light:1,medium:0,heavy})
    assert.equal(pooled+carried+heavy,30)
  }
  check(25,0,5)
  issue(g,transfer)
  check(25,5,0)
  refuse(g,transfer,'32.32')
  // Detaching a partial allocation to the pool keeps this control independent
  // of the later one-order top-up. No stock may remain in both places.
  issue(g,{'detach-motorisation':{piece:supply}})
  check(30,0,0)
  issue(g,attach)
  check(0,30,0)
  const copy=Land.load(g.save())
  try{
    assert.equal(view(copy).pieces[supply].motorised,30)
    assert.equal(view(copy).motorisation.axis[hex]??0,0)
    assert.equal(view(copy).supply_convoys.axis[0].trucks.heavy,0)
  }finally{copy.free()}
  movement(g)
  refuse(g,{'transfer-supply-transport':{piece:supply,convoy:1,points:-30}},'32.32')
  check(0,30,0)
})
