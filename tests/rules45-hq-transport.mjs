// Compare the printed Graziani opening. Only the remaining placements
// use the ordinary staff after the player has staged one receiving truck.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {Game,LandOrders,apply} from '../land-runtime.mjs'
import {issue,view,roundTrip,reopen} from './video-tools.mjs'

const slug='grazianis-offensive',piece='unit:it:1st-ccnn-div-hq',hex='C4218',supply='supply:axis:16'
const trucks=(light,medium,heavy)=>({light,medium,heavy})
const staged={'place-starting-trucks':{pool:2,hex,trucks:trucks(1,0,0)}}
const release=(n=5)=>({'release-attached-trucks':{piece,convoy:1,trucks:trucks(0,25,n)}})
const assign={'transfer-supply-transport':{piece:supply,convoy:1,points:30}}
const menu=(g,id)=>LandOrders.candidates(g).find(e=>e.id===id)?.order
const vector=stock=>[stock.light,stock.medium,stock.heavy]

function refuse(g,order){
  const before=g.save(),side=view(g).to_act,text=JSON.stringify(order)
  const result=JSON.parse(g.preview(side,text))
  assert.ok(result.illegal,JSON.stringify(order))
  assert.deepEqual(JSON.parse(g.apply(side,text)),result)
  assert.ok(before===g.save())
}

function prepare(t){
  const g=Game.landWithAttachedTrucks(slug,53n)
  t.after(()=>g.free())
  const start=view(g)
  assert.equal(start.modules.attached_trucks,true)
  assert.deepEqual(start.attached_trucks.axis[piece],trucks(10,25,10))
  assert.equal(start.motorisation?.axis?.[hex]??0,0)
  assert.deepEqual(menu(g,'receive-'+piece),staged)
  issue(g,'axis',staged)
  assert.equal(view(g).starting_truck_options[0].remaining.light,29)
  issue(g,'axis',{place:{piece:supply,hex}})
  refuse(g,release())
  LandOrders.deploy(g,view(g),null,'axis')
  assert.equal(view(g).attached_trucks?.axis,undefined)
  assert.equal(view(g).supply_convoys?.axis,undefined)
  assert.equal(view(g).truck_release_options?.length??0,0)
  LandOrders.deploy(g)
  issue(g,'axis',{'declare-initiative':{player_a:'axis'}})
  assert.equal(view(g).clock.phase,'organisation')
  refuse(g,assign)
  refuse(g,release(11))
  assert.deepEqual(menu(g,'release-trucks-1-'+piece),release())
  issue(g,'axis',release())
  const v=view(g)
  assert.deepEqual(v.attached_trucks.axis[piece],trucks(10,0,5))
  assert.deepEqual(v.supply_convoys.axis[0].trucks,trucks(1,25,5))
  assert.equal(v.pieces[supply].motorised??0,0)
  refuse(g,release())
  const copy=reopen(t,g.save())
  assert.deepEqual(menu(copy,'carry-1-'+supply),assign)
  issue(copy,'axis',assign)
  assert.equal(view(copy).pieces[supply].motorised,30)
  assert.deepEqual(view(copy).supply_convoys.axis[0].trucks,trucks(1,0,0))
  roundTrip(copy)
  return copy
}

function advance(g,phase){
  for(let i=0;i<22;i++){
    const v=view(g)
    assert.equal(v.clock.stage,1)
    if(v.clock.phase===phase)return
    if(v.pending?.sealed){
      const reply={'gun-positions':'back',barrage:'hold','assign-forces':'withhold'}[v.pending.sealed.step]
      apply(g,[reply])
    }else issue(g,v.to_act,v.clock.segment==='movement'?'end-segment':'pass')
  }
  assert.fail('Did not reach '+phase)
}

test('HQ transport | movement carries only unreleased stock, the convoy and supply stay',t=>{
  const g=prepare(t)
  advance(g,'movement-combat')
  assert.equal(view(g).truck_release_options?.length??0,0)
  issue(g,'axis',{move:{pieces:[piece],path:['C4118'],assault:false}})
  const v=view(g)
  assert.equal(v.pieces[piece].location.hex,'C4118')
  assert.deepEqual(v.attached_trucks.axis[piece],trucks(10,0,5))
  assert.equal(v.pieces[supply].location.hex,hex)
  assert.equal(v.supply_convoys.axis[0].hex,hex)
  roundTrip(g)
})

test('HQ transport | opt-in constructor preserves the ordinary automatic opening',t=>{
  const g=Game.newGame(slug,67n)
  t.after(()=>g.free())
  assert.equal(view(g).motorisation.axis[hex],25)
  assert.equal(view(g).attached_trucks,undefined)
  assert.equal(menu(g,'receive-'+piece),undefined)
  LandOrders.deploy(g)
  assert.equal(view(g).supply_convoys,undefined)
  roundTrip(g)
  for(const other of ['rommels-arrival','short-campaign-game']){
    assert.throws(()=>Game.landWithAttachedTrucks(other,67n).free())
  }
})

const expected={hq:[10,0,5],convoy:[1,0,0],held:30,ammunition:40,fuel:49,hex:'C4217'}
test('HQ transport | §8.97 release, §32.32 assignment and §32.24 truck convoy movement',t=>{
  const g=prepare(t)
  advance(g,'truck-convoy')
  assert.deepEqual(view(g).pieces[supply].load,{ammo:40,fuel:50})
  issue(g,'axis',{move:{pieces:[supply],path:['C4217'],assault:false,fuel_from:supply}})
  const v=view(g), p=v.pieces[supply]
  // The initial HQ engine carried the load untouched. Compare all other
  // fields with R there and require §32.24 on games using the new charge.
  const opening=v.modules.supply_move_fuel ? expected : {...expected,fuel:50}
  assert.deepEqual({hq:vector(v.attached_trucks.axis[piece]),convoy:vector(v.supply_convoys.axis[0].trucks),
    held:p.motorised,ammunition:p.load.ammo,fuel:p.load.fuel,hex:p.location.hex},opening)
  roundTrip(g)
})

const rules=process.env.SANDFRONT_RULES_40
if(rules)test('Live R | same HQ, same truck classes and same one-hex move',()=>{
  const input=String.raw`
source("audit/2026-12-26-functions/load.R")
r <- load_rules(commandArgs(TRUE)[1])
with(r,{
g <- scenario_game("Graziani's Offensive",printed_map(),logistics=FALSE,air=FALSE,strict=FALSE)
g <- place_setup_trucks(g,"axis","trucks: anywhere in Libya","C4218",c(1,0,0))
g <- place_setup_supply_unit(g,"axis","Dump 1","C4218")
hq <- unit_of(g,"1st CCNN Div HQ")$unit_id
convoy <- max(g$units$unit_id)
supply <- g$supplies$holder[g$supplies$hex=="C4218" & g$supplies$kind=="supply unit"][1]
step <- function(x,key) {
  s <- sequence_of_play(FALSE,FALSE)
  x$clock$step <- which(s$key==key & s$stage==1)[1]
  x$clock$stage <- 1
  x$clock$player_a <- "axis"
  x$options$strict <- TRUE
  x
}
g <- step(g,"reorganization")
h <- split_trucks(g,hq,convoy,c(0,-25,-5))
ready <- motorize_supply_unit(h,supply,convoy,30)
p <- step(ready,"truck convoy")

y <- move_supply_unit(p,supply,"C4217")
mine <- y$supplies[y$supplies$holder %in% supply,]
cat(trucks_of(y,hq),trucks_of(y,convoy),get_mark(y,supply,"motorization"),mine$ammunition,mine$fuel,mine$hex)
})
`
  const result=execFileSync(process.env.RSCRIPT||'Rscript',['--vanilla','-',rules],{
    cwd:fileURLToPath(new URL('..',import.meta.url)),input,encoding:'utf8'})
  const values=result.trim().split(/\s+/),hex=values.pop()
  const nums=values.map(Number)
  assert.deepEqual({hq:nums.slice(0,3),convoy:nums.slice(3,6),held:nums[6],ammunition:nums[7],fuel:nums[8],hex},expected)
})
