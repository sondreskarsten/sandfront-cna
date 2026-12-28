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
