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

const rnf='unit:cw:1-rnf'
const supply='supply:cw:16'
const guns=['2nd-bn-1-arty-rgppmnto','3rd-bn-1-arty-rgppmnto','4th-bn-1-arty-rgppmnto',
  'xxi-corps-artillery-regt','xxvi-corps-artillery-regt']

function aligned(t,{supplyUnit=false,mount=false}={}){
  let g=Game.newGame('italian-campaign',1n)
  const original=g
  t.after(()=>original.free())
  for(const [i,k] of guns.entries())
    direct(g,{place:{piece:'unit:it:'+k,hex:sample.setup.gunners[i]}})
  LandOrders.deploy(g)
  if(supplyUnit){
    // Isolate R's extra starting supply at Halfaya. This is custom setup
    // before initiative. No movement, result, clock or die is altered.
    const state=JSON.parse(g.save())
    const [base]=sample.setup.local
    assert.deepEqual(sample.setup.loads[0],{hex:base.hex,supply_units:1})
    assert.ok(!state.pieces[supply])
    const full=state.pieces['supply:cw:6']
    assert.deepEqual(full.load,{ammo:40,fuel:60})
    state.pieces[supply]={...full,id:supply,location:{hex:base.hex},motorised:base.motorization}
    const custom=Game.load(JSON.stringify(state))
    t.after(()=>custom.free())
    g=custom
  }
  direct(g,{'declare-initiative':{player_a:'axis'}})
  direct(g,'pass')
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
