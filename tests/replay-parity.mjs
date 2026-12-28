import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {Game,LandOrders,brief,apply} from '../land-runtime.mjs'
import {choose} from '../audit/2026-12-28-replay/choices.mjs'
import {view,roundTrip} from './video-tools.mjs'

const dir=new URL('../audit/2026-12-28-replay/',import.meta.url)
const sample=JSON.parse(readFileSync(new URL('opening.json',dir)))
const rules=process.env.SANDFRONT_RULES
if(rules)test('Live R | Italian stage and independent encounter',()=>{
  const git=(...args)=>execFileSync('git',['-C',rules,...args],{encoding:'utf8'}).trim()
  assert.equal(git('rev-parse','HEAD'),'3a7317f801a2e5466500f9679fcfa5083a1d14fc')
  assert.equal(git('status','--porcelain','--','R','NAMESPACE','data','inst/history'),'')
  const raw=execFileSync(process.env.RSCRIPT||'Rscript',['--vanilla',fileURLToPath(new URL('oracle.R',dir)),rules],{encoding:'utf8'})
  assert.deepEqual(JSON.parse(raw),sample)
})

test('Exactly 41 replay entries, attributed by observed R entry or excluded scripted path',()=>{
  const rows=readFileSync(new URL('../2026-12-28-functions/changes.csv',dir),'utf8')
    .split(/\r?\n/).filter(s=>s.includes(',"replay",')).map(s=>s.split('"')[1])
  assert.equal(rows.length,41)
  assert.deepEqual([...sample.hits,...sample.additional,'fix_weather','note_override','outcome_score','played_at','search_assault','try_order'].sort(),rows.sort())
  assert.deepEqual(sample.measures,[{due:4,done:1,open:3,checkpoints:2,checkpoints_met:1}])
  assert.deepEqual(sample.encounter.map(x=>[x.action,x.status,x.result,x.index]),[
    ['barrage','done','fired',1],['assault','failed','held',1],['move','waiting',undefined,2]])
  assert.equal(sample.encounter[2].target,'C2001')
})

function start(t,slug='italian-campaign',seed=1n){
  const g=Game.newGame(slug,seed)
  t.after(()=>g.free())
  LandOrders.deploy(g)
  return g
}
const direct=(g,order)=>apply(g,{side:view(g).to_act,orders:[order]})
function movement(t,side){
  const g=start(t)
  direct(g,{'declare-initiative':{player_a:'axis'}})
  for(let n=0;n<25;n++){
    const v=view(g)
    assert.equal(v.clock.stage,1)
    if(v.clock.segment==='movement'){
      if(v.to_act===side)return g
      direct(g,'end-segment')
    }else if(v.pending?.sealed){
      const id={'gun-positions':'back',barrage:'hold','assign-forces':'commit'}[v.pending.sealed.step]
      apply(g,[id])
    }else direct(g,'pass')
  }
  assert.fail('Movement did not open')
}

const ids={
  '1st Libyan Infantry HQ':'it:1st-libyan-infantry-hq',
  '63rd Cirene Div HQ':'it:63rd-cirene-div-hq',
  'Maletti Div HQ':'it:maletti-div-hq',
  '62nd Marmarica Div HQ':'it:62nd-marmarica-div-hq',
  '1st CCNN Div HQ':'it:1st-ccnn-div-hq',
  '3rd Coldstream Guards':'cw:3-cldgds',
  '1st KRRC':'cw:1-krrc',
  '4th Ryl Horse Arty':'cw:4-rha',
  '7th Medium Artillery Regt':'cw:7-med',
  '1st RNF MG Bn':'cw:1-rnf',
  '3rd Ryl Horse Arty':'cw:3-rha'
}
function replay(g,side){
  const results=[]
  for(const x of sample.moves){
    const id='unit:'+ids[x.unit]
    if((id.startsWith('unit:it:')?'axis':'cw')!==side)continue
    if(x.result==='no order'){results.push('none');continue}
    assert.equal(x.result,'played')
    const before=g.save()
    assert.equal(JSON.parse(before).pieces[id].location.hex,x.path[0])
    assert.equal(view(g).to_act,side)
    try{
      direct(g,{move:{pieces:[id],path:x.path.slice(1)}})
    }catch(e){
      assert.ok(g.save()===before)
      results.push(e.message.split(' ')[0])
      continue
    }
    assert.equal(JSON.parse(g.save()).pieces[id].location.hex,x.path.at(-1))
    results.push('arrived')
    if(view(g).pending?.reaction)direct(g,'pass')
  }
  return results
}

test('Italian Campaign | four Axis arrivals still leave a blocked end to movement',t=>{
  const g=movement(t,'axis')
  const probe=g.fork()
  try{
    const events=direct(probe,{move:{pieces:['unit:it:1st-libyan-infantry-hq'],path:['C4021']}})
    assert.ok(events.some(e=>e['move-interrupted']))
  }finally{probe.free()}
  assert.deepEqual(replay(g,'axis'),['none','arrived','arrived','arrived','arrived'])
  const before=g.save()
  assert.throws(()=>direct(g,'end-segment'),/§9\.14 C3919 holds 11 SP, over the clear ceiling of 6/)
  assert.ok(g.save()===before)
  roundTrip(g)
})

test('Independent CW movement after Axis holds | fuel and CPA refusals are atomic',t=>{
  const g=movement(t,'cw')
  assert.deepEqual(replay(g,'cw'),['arrived','arrived','§32.22','§32.22','§8.1x','none'])
  direct(g,'end-segment')
  assert.equal(view(g).clock.segment,'position-determination')
  roundTrip(g)
})

test('Model choices | side, stale, invented and mixed replies rejected, replay survives reload',t=>{
  const g=start(t)
  const {side,ply}=brief(g)
  const reply={side,ply,id:'first-axis'}
  const before=g.save()
  assert.throws(()=>choose(g,{...reply,side:'cw'}),/Wrong side/)
  assert.throws(()=>choose(g,{...reply,id:'force-win'}),/Unavailable/)
  assert.throws(()=>choose(g,{...reply,orders:['pass']}),/Expected/)
  assert.throws(()=>apply(g,{side,ply,ids:['first-axis','pass','pass']}),/other side/)
  assert.ok(before===g.save())
  choose(g,reply)
  const after=g.save()
  assert.throws(()=>choose(g,reply),/Stale/)
  assert.ok(after===g.save())
  const copy=Game.load(before)
  try{
    choose(copy,reply)
    assert.ok(copy.save()===after)
    for(const id of ['pass','pass']){
      const {ply,side}=brief(g)
      const next={ply,side,id}
      assert.deepEqual(choose(copy,next),choose(g,next))
      assert.ok(copy.save()===g.save())
    }
  }finally{copy.free()}
})

test('Desktop model run | interruptible route pauses at C3921 for a CW decision',t=>{
  const g=start(t)
  const replies=readFileSync(new URL('decisions.jsonl',dir),'utf8').trim().split(/\r?\n/).map(x=>JSON.parse(x))
  for(const r of replies.slice(0,-1))choose(g,r)
  assert.match(brief(g).legal[replies.at(-1).id],/1 Libyan C4020 → C3821 .*interruptible/)
  const events=choose(g,replies.at(-1))
  assert.ok(events.some(e=>e['reaction-offered']))
  assert.equal(JSON.parse(g.save()).pieces['unit:it:1st-libyan-infantry-hq'].location.hex,'C3921')
  const {side,ply,pending}=brief(g)
  assert.deepEqual({side,ply,pending},{side:'cw',ply:62,pending:'reaction'})
  roundTrip(g)
})

const convert=(pool,hex)=>({'create-starting-supply':{pool,hex}})
const rnf='unit:cw:1-rnf'
const supply='supply:cw:16'
const guns=['2nd-bn-1-arty-rgppmnto','3rd-bn-1-arty-rgppmnto','4th-bn-1-arty-rgppmnto',
  'xxi-corps-artillery-regt','xxvi-corps-artillery-regt']

function aligned(t,{supplyUnit=false,mount=false,starting=null,allPools=false}={}){
  const g=Game.newGame('italian-campaign',1n)
  t.after(()=>g.free())
  for(const [i,k] of guns.entries())
    direct(g,{place:{piece:'unit:it:'+k,hex:sample.setup.gunners[i]}})
  if(allPools){
    const [,fort,maletti]=sample.setup.loads
    for(const row of [fort,maletti]){
      for(let i=0;i<row.supply_units;i++)direct(g,convert(2,row.hex))
    }
    assert.equal(view(g).starting_pool_left.axis[2],10)
  }
  if(starting||supplyUnit)LandOrders.deploy(g,view(g),null,'axis')
  if(starting){
    assert.equal(view(g).to_act,'cw')
    const load=(piece,ammo=0,fuel=0)=>direct(g,{'load-starting-points':{piece,ammo,fuel}})
    const before=g.save()
    assert.throws(()=>load(rnf,1,3),/§32\.54 .*historically motorised/)
    assert.ok(g.save()===before)
    for(const k of ['1-fr-mtr-marine','1-krrc','2-rflbde'])load('unit:cw:'+k)
    const ready=g.save()
    assert.throws(()=>load(rnf,1,4),/§32\.54 .*needs 6 .*has 5/)
    assert.ok(g.save()===ready)
    load(rnf,starting.ammo,starting.fuel)
    assert.throws(()=>load(rnf,1,3),/§59\.66/)
    assert.deepEqual(view(g).starting_loads[rnf],starting)
    assert.equal(view(g).motorisation.cw.C3721,undefined)
    roundTrip(g)
  }
  if(supplyUnit){
    const [base]=sample.setup.initial,[pool]=sample.setup.pool
    const before=g.save(), state=JSON.parse(before)
    assert.ok(!state.pieces[supply])
    const option=view(g).starting_supply_options.find(o=>o.pool===3)
    assert.deepEqual([option.initial,option.remaining,option.cost,option.capacity],
      [pool.medium,pool.medium,base.motorization,1])
    const order=convert(3,base.hex)
    const forecast=JSON.parse(g.preview('cw',JSON.stringify(order)))
    assert.ok(g.save()===before)
    assert.deepEqual(direct(g,order),forecast.ok)
    const next=JSON.parse(g.save()), truck=next.pieces[supply]
    assert.equal(truck.location.hex,base.hex)
    assert.deepEqual(truck.load,{ammo:base.ammunition,fuel:base.fuel})
    assert.equal(truck.cp_spent,0)
    assert.equal(truck.motorised,base.motorization)
    assert.equal(next.starting_pool_left.cw[3],pool.remaining)
    assert.equal(next.starting_pool_left.cw[3]+truck.motorised,pool.medium)
    assert.deepEqual(next.motorisation,state.motorisation)
    assert.deepEqual(next.rng,state.rng)
    assert.deepEqual(next.clock,state.clock)
    const used=view(g).starting_supply_options.find(o=>o.pool===3)
    assert.deepEqual([used.remaining,used.capacity,used.example],[10,0,null])
    const saved=g.save()
    assert.throws(()=>direct(g,order),/§59\.66 .*10 medium points/)
    assert.ok(g.save()===saved)
    roundTrip(g)
  }
  if(allPools){
    const cairo=sample.setup.loads[3]
    direct(g,convert(1,cairo.hex))
    assert.deepEqual(view(g).starting_pool_left,{cw:{1:10,3:10}})
  }
  LandOrders.deploy(g)
  if(starting||supplyUnit){
    assert.equal(view(g).to_act,'axis')
    assert.equal(view(g).starting_loads,undefined)
    assert.deepEqual(view(g).starting_pool_left,allPools?{axis:{2:10}}:undefined)
    assert.equal(view(g).starting_supply_options,undefined)
  }
  direct(g,{'declare-initiative':{player_a:'axis'}})
  direct(g,'pass')
  if(starting){
    const before=g.save()
    assert.throws(()=>direct(g,{'detach-motorisation':{piece:rnf}}),/§59\.66/)
    assert.throws(()=>direct(g,{'load-starting-points':{piece:rnf,ammo:0,fuel:1}}),/§59\.2/)
    assert.ok(g.save()===before)
  }
  if(mount){
    const attach=piece=>direct(g,{'attach-motorisation':{piece:'unit:cw:'+piece}})
    assert.throws(()=>attach('1-rnf'),/§32\.54 .*historically motorised/)
    for(const k of ['1-fr-mtr-marine','1-krrc','2-rflbde','1-rnf'])attach(k)
  }
  for(let i=0;i<3;i++)direct(g,'pass')
  assert.equal(view(g).clock.segment,'movement')
  return g
}

function hold(g){
  direct(g,'end-segment')
  // Both seats hold fire. Committing forces can eliminate a scripted mover.
  const ids=['back','back','hold','hold','withhold','withhold']
  for(let n=0;n<24;n++){
    const v=view(g)
    if(v.clock.stage===2||v.clock.segment==='movement'){assert.equal(ids.length,0);return}
    if(v.pending?.sealed){apply(g,[ids.shift()]);continue}
    direct(g,'pass')
  }
  assert.fail('No next movement or stage')
}

test('Legal R artillery placements clear §9.14 without changing the CW supply result',t=>{
  const g=aligned(t)
  assert.deepEqual(sample.setup.sp,[1,5])
  assert.deepEqual(replay(g,'axis'),['none','arrived','arrived','arrived','arrived'])
  hold(g)
  assert.equal(view(g).to_act,'cw')
  assert.deepEqual(replay(g,'cw'),['arrived','arrived','§32.22','§32.22','§8.1x','none'])
})

test('R Halfaya supply and native motorisation isolate missing §59.66 carried fuel',t=>{
  const g=aligned(t,{supplyUnit:true,mount:true})
  assert.deepEqual(replay(g,'axis'),['none','arrived','arrived','arrived','arrived'])
  hold(g)
  assert.deepEqual(sample.setup.rnf,[20,0,3])
  assert.equal(sample.setup.remaining,2)
  assert.deepEqual(JSON.parse(g.fuelSources('cw',JSON.stringify([rnf]))),[])
  assert.deepEqual(replay(g,'cw'),['arrived','arrived','arrived','arrived','§32.22','none'])
  assert.equal(JSON.parse(g.save()).pieces[supply].load.fuel,sample.setup.local[0].fuel)
  hold(g)
  assert.equal(view(g).clock.stage,2)
  roundTrip(g)
})


test('§59.66 | one carried fuel spent on the RNF route with no external source',t=>{
  // Both cases reserve the same five points. Vary only what the two spare
  // points carry, with no changes to movement, setup positions or dice.
  const {ammo,fuel,points,spare}=sample.setup.capacity
  assert.deepEqual([points,spare,ammo,fuel],[5,2,1,3])
  for(const starting of [{ammo:spare,fuel:0},{ammo,fuel}]){
    const g=aligned(t,{supplyUnit:true,starting})
    assert.deepEqual(replay(g,'axis'),['none','arrived','arrived','arrived','arrived'])
    hold(g)
    assert.deepEqual(JSON.parse(g.fuelSources('cw',JSON.stringify([rnf]))),[])
    assert.deepEqual(replay(g,'cw'),['arrived','arrived','arrived','arrived',starting.fuel?'arrived':'§32.22','none'])
    const state=JSON.parse(g.save())
    assert.equal(state.pieces[rnf].location.hex,starting.fuel?'C3927':'C3721')
    assert.deepEqual(state.starting_loads[rnf],{ammo:starting.ammo,fuel:starting.fuel?sample.setup.remaining:0})
    assert.equal(state.pieces[supply].load.fuel,sample.setup.local[0].fuel)
    hold(g)
    assert.equal(view(g).clock.stage,2)
    roundTrip(g)
  }
})

test('§59.66 | Axis supplies cost real points and remain private',t=>{
  const piece='unit:it:i-libyan-mtr-bn'
  const order={'load-starting-points':{piece,ammo:1,fuel:3}}
  const combined=Game.combinedGame('italian-campaign',1n)
  t.after(()=>combined.free())
  const untouched=combined.save()
  const denied=JSON.parse(combined.preview('axis',JSON.stringify(order)))
  assert.equal(denied.illegal.case,'59.66')
  assert.deepEqual(JSON.parse(combined.apply('axis',JSON.stringify(order))),denied)
  assert.ok(combined.save()===untouched)
  const g=Game.newGame('italian-campaign',1n)
  t.after(()=>g.free())
  const before=g.save()
  assert.throws(()=>direct(g,{'load-starting-points':{piece:rnf,ammo:0,fuel:3}}),/§59\.66/)
  assert.throws(()=>direct(g,{'load-starting-points':{piece,ammo:4294967295,fuel:3}}),/§59\.66/)
  assert.ok(before===g.save())
  const forecast=JSON.parse(g.preview('axis',JSON.stringify(order)))
  assert.ok(before===g.save())
  assert.deepEqual(direct(g,order),forecast.ok)
  const own=view(g)
  assert.deepEqual(own.starting_loads[piece],{ammo:1,fuel:3})
  assert.equal(own.motorisation.axis.C3617,23)
  assert.equal(own.pieces[piece].motorised,7)
  LandOrders.deploy(g,own,null,'axis')
  assert.equal(view(g).to_act,'cw')
  assert.equal(view(g).starting_loads,undefined)
  const enemy=brief(g)
  assert.equal(enemy.side,'cw')
  assert.ok(!JSON.stringify(enemy).includes('starting_loads'))
  const after=g.save()
  assert.throws(()=>apply(g,{side:'axis',ply:enemy.ply,orders:[order]}),/Wrong commander/)
  assert.equal(JSON.parse(g.preview('cw',JSON.stringify(order))).illegal.case,'59.66')
  assert.ok(after===g.save())
  roundTrip(g)
})
test('§59.66 | the same RNF march needs no custom supply setup or edited save',t=>{
  const g=aligned(t,{starting:{ammo:1,fuel:3}})
  assert.equal(JSON.parse(g.save()).pieces[supply],undefined)
  hold(g)
  assert.equal(view(g).to_act,'cw')
  const route=sample.moves.find(x=>ids[x.unit]==='cw:1-rnf')
  const order={move:{pieces:[rnf],path:route.path.slice(1)}}
  const before=g.save()
  const forecast=JSON.parse(g.preview('cw',JSON.stringify(order)))
  assert.ok(g.save()===before)
  const events=direct(g,order)
  if(forecast.hidden)assert.equal(forecast.hidden,'dice')
  else assert.deepEqual(forecast.ok,events)
  assert.deepEqual(events.filter(e=>e['fuel-spent']),[{'fuel-spent':{from:rnf,piece:rnf,fuel:1}}])
  assert.equal(JSON.parse(g.save()).pieces[rnf].location.hex,'C3927')
  assert.deepEqual(JSON.parse(g.save()).starting_loads[rnf],{ammo:1,fuel:2})
  roundTrip(g)
})

test('§59.44 and §59.66 | placement, separate stocks, opposing seat and unrelated setups',t=>{
  const g=Game.newGame('italian-campaign',1n)
  t.after(()=>g.free())
  const [axis]=view(g).starting_supply_options
  assert.deepEqual([axis.pool,axis.initial,axis.cost,axis.capacity,axis.area],[2,100,30,3,'Libya'])
  assert.ok(JSON.parse(g.preview('axis',JSON.stringify(convert(axis.pool,axis.example)))).ok)
  const reject=(game,order,rule)=>{
    const before=game.save(),{to_act}=view(game)
    const result=JSON.parse(game.preview(to_act,JSON.stringify(order)))
    assert.equal(result.illegal?.case,rule,JSON.stringify({order,result}))
    assert.deepEqual(JSON.parse(game.apply(to_act,JSON.stringify(order))),result)
    assert.ok(before===game.save())
  }
  reject(g,convert(2,'C3922'),'60.33')
  reject(g,convert(1,'C3617'),'59.66')
  const initial=JSON.parse(g.save())
  for(const [hex,left] of [['C4020',70],['C4020',40],['C3617',10]]){
    direct(g,convert(2,hex))
    assert.equal(view(g).starting_pool_left.axis[2],left)
  }
  reject(g,convert(2,'C3617'),'59.66')
  const paid=JSON.parse(g.save())
  assert.deepEqual(initial.motorisation,paid.motorisation)
  assert.equal(Object.keys(paid.pieces).length,Object.keys(initial.pieces).length+3)
  assert.equal(['23','24','25'].reduce((n,k)=>n+paid.pieces['supply:axis:'+k].motorised,0),90)
  LandOrders.deploy(g,view(g),null,'axis')
  const cw=view(g)
  assert.equal(cw.to_act,'cw')
  assert.equal(cw.starting_pool_left,undefined)
  assert.deepEqual(cw.starting_supply_options.map(o=>[o.pool,o.initial]),[[1,40],[3,40]])
  for(const o of cw.starting_supply_options){
    assert.ok(o.example)
    assert.ok(JSON.parse(g.preview('cw',JSON.stringify(convert(o.pool,o.example)))).ok)
  }
  reject(g,convert(0,'C3922'),'59.66')
  reject(g,convert(4,'C3922'),'59.66')
  reject(g,convert(1,'C3922'),'60.43')
  reject(g,convert(2,'E3613'),'59.66')
  reject(g,convert(3,'C4022'),'60.43')
  reject(g,convert(3,'C9999'),'60.43')
  reject(g,convert(3,'C4020'),'8.13')
  reject(g,convert(3,'C3824'),'59.44')
  reject(g,convert(3,'D3714'),'32.1x')
  direct(g,convert(1,'E1829'))
  direct(g,convert(3,'C3922'))
  assert.deepEqual(view(g).starting_pool_left,{cw:{1:10,3:10}})
  LandOrders.deploy(g)
  reject(g,convert(2,'C4020'),'59.2')
  roundTrip(g)
  for(const other of [Game.combinedGame('italian-campaign',1n),Game.newGame('operation-crusader',1n)]){
    t.after(()=>other.free())
    assert.equal(view(other).starting_supply_options,undefined)
    reject(other,convert(2,'C4020'),'59.66')
  }
})


test('Italian opening | all four R truck allocations, nine routes and the stage boundary via orders',t=>{
  const {ammo,fuel}=sample.setup.capacity
  const g=aligned(t,{supplyUnit:true,starting:{ammo,fuel},allPools:true})
  const before=JSON.parse(g.save())
  assert.deepEqual(before.starting_pool_left,{axis:{2:10},cw:{1:10,3:10}})
  assert.deepEqual(replay(g,'axis'),['none','arrived','arrived','arrived','arrived'])
  hold(g)
  assert.deepEqual(replay(g,'cw'),['arrived','arrived','arrived','arrived','arrived','none'])
  hold(g)
  assert.equal(view(g).clock.stage,2)
  assert.equal(JSON.parse(g.save()).starting_loads[rnf].fuel,2)
  roundTrip(g)
})
