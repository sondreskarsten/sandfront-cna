// Rows come from the live scenario. The independent PR 136 example uses a
// custom Commonwealth unit. Axis Libya is the printed pool with its exact mix.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {Game,LandOrders} from '../land-runtime.mjs'
import {issue,view,roundTrip,reopen} from './video-tools.mjs'

const id='supply:axis:1'
const stock=(light,medium,heavy)=>({light,medium,heavy})
const place=(trucks,hex='C4807',pool=2)=>({'place-starting-trucks':{pool,hex,trucks}})
const transfer=(points,convoy=1,piece=id)=>({'transfer-supply-transport':{piece,convoy,points}})
const balance=g=>{
  const v=view(g),{light,medium,heavy}=v.supply_convoys.axis[0].trucks
  return [light,medium,heavy,v.pieces[id].motorised??0]
}
const example=[[5,20,12,0],[5,0,2,30],[5,30,2,0]]
function refuse(g,order,rule){
  const before=g.save(), side=view(g).to_act, text=JSON.stringify(order)
  const result=JSON.parse(g.preview(side,text))
  assert.ok(result.illegal,JSON.stringify({order,result}))
  if(rule)assert.equal(result.illegal.case,rule)
  assert.deepEqual(JSON.parse(g.apply(side,text)),result)
  assert.ok(g.save()===before,'refused order changed state')
}
function land(t,seed=53n){
  const g=Game.newGame('grazianis-offensive',seed)
  t.after(()=>g.free())
  return g
}
function begin(g){
  LandOrders.deploy(g)
  issue(g,'axis',{'declare-initiative':{player_a:'axis'}})
  assert.equal(view(g).clock.phase,'organisation')
}

test('§59.63 | named convoy, shared real setup budget, locality, reload and action menu',t=>{
  const g=land(t), initial=view(g)
  assert.deepEqual(initial.starting_truck_options[0].remaining,stock(30,100,25))
  const options=LandOrders.candidates(g)
  assert.ok(options.findIndex(x=>x.id==='stage-trucks-2')>0)
  const mixed=place(stock(5,20,12))
  issue(g,'axis',mixed)
  assert.deepEqual(view(g).starting_truck_options[0].remaining,stock(25,80,13))
  assert.equal(view(g).starting_supply_options[0].remaining,80)
  assert.deepEqual(view(g).motorisation,initial.motorisation)
  refuse(g,place(stock(0,81,0)),'60.33')
  refuse(g,place(stock(26,0,0)),'60.33')
  refuse(g,place(stock(0,0,14)),'60.33')
  refuse(g,place(stock(0,1,0),'C3922'),'60.33')
  refuse(g,place(stock(0,1,0),'C4807',3),'59.66')
  refuse(g,transfer(30))
  issue(g,'axis',place(stock(0,30,0),'C4321'))
  issue(g,'axis',{'create-starting-supply':{pool:2,hex:'C3617'}})
  assert.equal(view(g).starting_truck_options[0].remaining.medium,20)
  refuse(g,place(stock(0,21,0)),'60.33')
  roundTrip(g)
  LandOrders.deploy(g,view(g),null,'axis')
  assert.equal(view(g).supply_convoys,undefined)
  begin(g)
  const before=view(g).motorisation
  for(const cmd of [transfer(30,2),transfer(1,3),transfer(1,0),transfer(33),transfer(-1),
    transfer(30,1,'supply:cw:1')])refuse(g,cmd,'32.32')
  refuse(g,mixed,'59.2')
  const actual=[balance(g)]
  const choose=(g,name)=>LandOrders.candidates(g).find(x=>x.id===name)?.order
  const carry=choose(g,'carry-1-'+id)
  assert.deepEqual(carry,transfer(30))
  issue(g,'axis',carry)
  actual.push(balance(g))
  const restored=reopen(t,g.save())
  refuse(restored,transfer(-31),'32.32')
  const back=choose(restored,'return-1-'+id)
  assert.deepEqual(back,transfer(-30))
  issue(restored,'axis',back)
  actual.push(balance(restored))
  assert.deepEqual(actual,example)
  assert.deepEqual(view(restored).motorisation,before)
  assert.deepEqual(view(restored).supply_convoys.axis[1].trucks,stock(0,30,0))
  roundTrip(restored)
})

test('§32.32 | no light points, partial transport stops at Tobruk, 30 moves with the escort',t=>{
  const g=land(t)
  issue(g,'axis',place(stock(30,0,0)))
  issue(g,'axis',place(stock(0,0,25)))
  issue(g,'axis',place(stock(0,30,0)))
  begin(g)
  refuse(g,transfer(1),'32.32')
  issue(g,'axis',transfer(25,2))
  issue(g,'axis',transfer(4,3))
  const full=reopen(t,g.save())
  issue(full,'axis',transfer(1,3))
  for(const trial of [g,full]){
    for(let n=0;n<6&&view(trial).clock.segment!=='movement';n++){
      issue(trial,view(trial).to_act,'pass')
    }
    const v=view(trial)
    assert.equal(v.clock.segment,'movement')
    const order={move:{pieces:[id,'unit:it:5th-artiglieri-regt'],path:['C4806'],assault:false}}
    assert.equal(v.pieces[id].motorised,trial===g?29:30)
    if(trial===g)refuse(trial,order,'32.31')
    else issue(trial,'axis',order)
    assert.equal(view(trial).pieces[id].location.hex,trial===g?'C4807':'C4806')
    assert.deepEqual(view(trial).supply_convoys.axis[0].trucks,stock(30,0,0))
    assert.equal(view(trial).supply_convoys.axis[2].hex,'C4807')
    roundTrip(trial)
  }
})

test('Commonwealth | side-local IDs, concealed stocks, mixed convoy at Cairo',t=>{
  const g=land(t,67n)
  issue(g,'axis',place(stock(0,30,0)))
  LandOrders.deploy(g,view(g),null,'axis')
  issue(g,'cw',place(stock(0,20,10),'E1730',1))
  begin(g)
  assert.deepEqual(Object.keys(view(g).supply_convoys),['axis'])
  issue(g,'axis','pass')
  assert.deepEqual(Object.keys(view(g).supply_convoys),['cw'])
  issue(g,'cw',transfer(30,1,'supply:cw:13'))
  assert.deepEqual(view(g).supply_convoys.cw[0].trucks,stock(0,0,0))
  issue(g,'cw',transfer(-30,1,'supply:cw:13'))
  assert.deepEqual(view(g).supply_convoys.cw[0].trucks,stock(0,30,0))
  roundTrip(g)
})

test('Automatic setup keeps the choice optional, Combined and separate quotas remain separate',t=>{
  const g=land(t,67n)
  begin(g)
  assert.equal(JSON.parse(g.save()).supply_convoys,undefined)
  for(const other of [Game.combinedGame('grazianis-offensive',53n),Game.newGame('rommels-arrival',67n)]){
    t.after(()=>other.free())
    assert.equal(view(other).starting_truck_options,undefined)
    refuse(other,place(stock(0,20,10)),'59.66')
  }
})

const rules=process.env.SANDFRONT_RULES_40
if(rules)test('Supplied R #136 | original 5/20/12 case, light, medium and heavy controls',()=>{
  const src=String.raw`
    source("audit/2026-12-26-functions/load.R")
    r <- load_rules(commandArgs(TRUE)[1])
    with(r,{
      stopifnot(all(vapply(c("supply unit","dummy","depot"),motorization_needed,0)==c(30,6,50)))
      game <- function(x) game_new(example_map(),strict=FALSE) |>
        add_supply_unit("C2002","commonwealth",name="S1") |>
        add_custom_unit("Lorries","Commonwealth","C2002",category="truck",trucks=x)
      spend <- function(g,n) motorize_supply_unit(g,"S1","Lorries",n)
      refused <- function(g,n) tryCatch({spend(g,n);FALSE},rule_violation=function(e)TRUE)
      a <- game(c(5,20,12))
      stopifnot(refused(a,33), refused(game(c(30,0,0)),1))
      for(x in list(c(0,30,0),c(0,0,30))) stopifnot(supply_units(spend(game(x),30))$motorization==30)
      b <- spend(a,30)
      for(g in list(a,b,spend(b,-30))) cat(g$units$light,g$units$medium,g$units$heavy,supply_units(g)$motorization,"\n")
    })
  `
  const result=execFileSync(process.env.RSCRIPT||'Rscript',['--vanilla','-',rules],{
    cwd:fileURLToPath(new URL('..',import.meta.url)),input:src,encoding:'utf8'})
  assert.deepEqual(result.trim().split(/\r?\n/).map(s=>s.trim().split(/\s+/).map(Number)),example)
})
