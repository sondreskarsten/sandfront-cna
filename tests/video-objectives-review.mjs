import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Game,LandOrders} from '../land-runtime.mjs'
import {fixture,issue,reopen,roundTrip,view} from './video-tools.mjs'

const scenario=slug=>JSON.parse(readFileSync(new URL('../vendor/cna/data/scenarios/'+slug+'.json',import.meta.url)))
const stage=(turn,number)=>3*(turn-1)+number
const stageOf=clock=>stage(clock.game_turn,clock.stage)
const objective=p=>p.place??p.hexes.join(' ')

// Decline optional activity, end movement and take the first commander
// suggestion when a decision is required. Every accepted order goes through
// the engine. This is a clock and scoring test, not a strategy comparison.
function landEnding(t,slug,stages){
  const g=Game.newGame(slug,7n)
  t.after(()=>g.free())
  LandOrders.deploy(g)
  const {start,end}=scenario(slug)
  const first=stage(start.game_turn,start.opstage)
  const last=stage(end.game_turn,end.opstage)
  assert.equal(last-first+1,stages)
  assert.equal(stageOf(view(g).clock),first)
  const declarations=[]
  for(let n=0;n<stages*60;n++){
    const v=view(g)
    const apply=order=>JSON.parse(g.apply(v.to_act,JSON.stringify(order)))
    const order=v.clock.phase==='initiative-declaration'?{'declare-initiative':{player_a:'axis'}}
      :v.clock.segment==='movement'?'end-segment':'pass'
    let result=apply(order)
    if(result.illegal){
      const [choice]=LandOrders.candidates(g,v)
      assert.ok(choice,JSON.stringify(v.clock))
      result=apply(choice.order)
    }
    assert.ok(result.ok,JSON.stringify(result.illegal))
    if(result.ok.some(e=>e['initiative-declared']))declarations.push(stageOf(v.clock))
    const final=result.ok.find(e=>e['game-over'])
    if(final){
      assert.deepEqual(declarations,Array.from({length:stages},(_,i)=>first+i))
      const done=view(g)
      assert.equal(stageOf(done.clock),last+1)
      assert.equal(done.to_act,null)
      assert.deepEqual(done.over,final['game-over'].report)
      assert.equal(JSON.parse(g.save()).modules.abstract_supply,true)
      roundTrip(g)
      t.diagnostic(`${g.logSize()} orders including deployment, ${n+1} after deployment`)
      return done.over
    }
  }
  assert.fail('No scheduled ending for '+slug)
}

const extended={skip:process.env.SANDFRONT_OBJECTIVES!=='1'&&'Set SANDFRONT_OBJECTIVES=1 for full land runs'}
test('0:29:21 | Rommel’s Arrival checks all five victory levels over 37 stages',extended,t=>{
  const report=landEnding(t,'rommels-arrival',37)
  assert.deepEqual(report.unchecked,[])
  assert.deepEqual([report.axis,report.cw],[null,'tactical'])
  assert.deepEqual(report.checked.map(c=>[c.side,c.level]),scenario('rommels-arrival').victory.levels
    .flatMap(l=>l.all_of.map(()=>[l.side,l.level])))
  assert.deepEqual(report.checked.filter(c=>c.met).map(c=>[c.side,c.level,c.objective]),[
    ['cw','tactical','tobruk'],['cw','strategic','tobruk'],['cw','strategic','benghazi']
  ])
  assert.ok(report.checked.some(c=>c.side==='cw'&&c.objective==='bardia'&&!c.met))
})

for(const [slug,stages,axis,cw,awards] of [
  ['operation-crusader',23,0,5,['tobruk','giarabub']],
  ['the-long-retreat',27,1,0,['mersa-matruh']],
  ['italian-campaign',60,90,0,['tobruk','derna','giarabub','benghazi']]
]){
  test(`0:29:21 | ${slug} settles all places after ${stages} stages`,extended,t=>{
    const report=landEnding(t,slug,stages)
    const {points,margins,notes}=scenario(slug).victory
    assert.deepEqual(report.unchecked,notes)
    assert.deepEqual(report.scored.map(s=>s.objective),points.map(objective))
    assert.deepEqual(report.scored.filter(s=>s.points).map(s=>s.objective),awards)
    const winner=axis>cw?'axis':'cw'
    for(const s of report.scored.filter(s=>s.points)){
      assert.equal(s.holder,winner)
      assert.equal(s.points,points.find(p=>objective(p)===s.objective)[winner])
    }
    assert.equal(report.scored.reduce((n,s)=>n+s.points,0),axis+cw)
    assert.deepEqual(report.points,{axis,cw})
    const level=margins.find(m=>m.min<=Math.abs(axis-cw)).level
    assert.equal(level,'tactical')
    assert.equal(report[winner],level)
    assert.equal(report[winner==='axis'?'cw':'axis'],null)
  })
}


// Two archived runs share the GT109.1 cursor and outcome. Their later
// order counts differ. The supplied saved game is the resumed ending.
test('0:29:21 | combined campaign traces span 333 stages and the archived last order reproduces the resumed ending',t=>{
  const g=reopen(t,fixture('campaign-game-7-last-order.json'))
  const v=view(g)
  assert.equal(v.scenario,'campaign-game')
  assert.equal(v.over,null)
  assert.deepEqual([v.clock.game_turn,v.clock.stage,v.clock.phase],[111,3,'patrol'])
  issue(g,'axis','pass')
  const raw=g.save()
  assert.ok(raw===fixture('campaign-game-7.json'),'last order changed the archived final save')
  const {clock,log,sandfront,over}=JSON.parse(raw)
  assert.deepEqual([clock.game_turn,clock.stage],[112,1])
  assert.equal(log.filter(r=>r.order['declare-initiative']).length,333)
  assert.deepEqual([log.length,sandfront.actions.length],[9579,8907])
  const traces={}
  for(const [name,start,end] of [['first',1,18411],['finish',325,18486]]){
    const rows=fixture(name+'-run.jsonl').trim().split(/\r?\n/).map(JSON.parse)
    traces[name]=rows
    const stages=rows.map(r=>stage(r.turn,r.stage))
    assert.equal(stages[0],start)
    rows.forEach((row,i)=>{
      assert.equal(row.slug,v.scenario)
      assert.equal(row.seed,'7')
      assert.equal(row.ply,rows[0].ply+row.steps)
      if(i){
        assert.ok(row.ply>rows[i-1].ply)
        assert.ok([0,1].includes(stages[i]-stages[i-1]))
      }
    })
    assert.equal(stages.at(-1),334)
    assert.equal(rows.at(-1).ply,end)
    assert.deepEqual(rows.at(-1).result,over)
  }
  assert.equal(traces.first.find(r=>r.turn===109).ply,traces.finish[0].ply)
  assert.equal(log.length+sandfront.actions.length,traces.finish.at(-1).ply)
  const {points,ratios,notes}=scenario(v.scenario).victory
  assert.deepEqual(over.unchecked,notes.filter(n=>/64\.7[456]/.test(n)))
  const places=over.scored.slice(0,points.length)
  assert.deepEqual(places.map(s=>s.objective),points.map(objective))
  assert.deepEqual(places.filter(s=>s.points).map(s=>[s.objective,s.holder,s.points]),[['benghazi','axis',75]])
  assert.deepEqual(over.scored.slice(points.length).map(s=>[s.objective,s.holder,s.points]),[
    ['Unused production (§64.74)','axis',2247],['Unused production (§64.74)','cw',870]
  ])
  assert.deepEqual(over.points,{axis:2322,cw:870})
  assert.equal(over.withdrawal_halves??0,0)
  assert.equal(over.axis,ratios.find(r=>over.points.axis>r.over*over.points.cw).level)
  assert.equal(over.axis,'strategic')
  assert.equal(over.cw,null)
})


// The land edition has no combined production ledger. Check every place,
// the ratio, and the absence of any early automatic ending separately.
for(const slug of ['desert-fox-campaign','short-campaign-game']){
  test(`0:29:21 | ${slug} scores land objectives after 256 stages`,extended,t=>{
    const report=landEnding(t,slug,256)
    const {points,ratios,notes}=scenario(slug).victory
    assert.deepEqual(report.unchecked,notes.filter(n=>/64\.7[456]/.test(n)))
    assert.equal(report.automatic??null,null)
    assert.equal(report.withdrawal_halves??0,0)
    assert.deepEqual(report.scored.map(s=>s.objective),points.map(objective))
    const totals={axis:0,cw:0}
    for(const [i,s] of report.scored.entries()){
      if(!s.points)continue
      assert.equal(s.points,points[i][s.holder])
      totals[s.holder]+=s.points
    }
    assert.deepEqual(report.points,totals)
    assert.deepEqual(report.scored.filter(s=>s.points).map(s=>s.objective),['tobruk','benghazi'])
    assert.deepEqual(totals,{axis:0,cw:200})
    assert.equal(report.cw,ratios.find(r=>totals.cw>r.over*totals.axis).level)
    assert.equal(report.cw,'strategic')
    assert.equal(report.axis,null)
  })
}
