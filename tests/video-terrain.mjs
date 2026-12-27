import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {movement,issue,reopen,roundTrip,view} from './video-tools.mjs'

const foot='unit:it:ix-libyan-bn',tank='unit:it:xxil-tank-bn'
const data=f=>JSON.parse(readFileSync(new URL('../vendor/cna/data/'+f+'.json',import.meta.url)))
const edges=data('map/hexsides').hexsides,terrain=data('map/hexes').hexes
const ground=h=>terrain.find(x=>x.id===h)
const crossing=(a,b)=>edges.find(e=>e.key===[a,b].sort().join('|'))?.features??[]

// These are independent controlled Land Game positions. Use a real
// supply unit at the origin so an empty fuel source cannot mask the rule.
function check(t,base,from,to,id,wet,result,bp){
  const s=structuredClone(base)
  s.pieces['supply:axis:1'].location={hex:from}
  s.pieces[id].location={hex:from}
  delete s.pieces[id].attached_to
  s.weather=wet?{rainstorm:{sheets:[from[0]]}}:'normal'
  const g=reopen(t,JSON.stringify(s))
  const order={move:{pieces:[id],path:[to]}}
  if(typeof result==='string'){
    const before=g.save()
    assert.equal(JSON.parse(g.apply('axis',JSON.stringify(order))).illegal.case,result)
    assert.equal(g.save(),before)
  }else{
    const e=issue(g,'axis',order).find(x=>x.moved).moved
    assert.deepEqual([e.from,e.to,e.cost],[from,to,result])
    const p=view(g).pieces[id]
    assert.equal(p.location.hex,to)
    if(id===tank)assert.equal(p.breakdown_halves,2*bp)
  }
  roundTrip(g)
}

test('4:55:28 | wadi footnote 10 is a weather rule, crossing prices vary with the route',t=>{
  const s=movement('axis')
  const chart=data('tables/terrain-effects')
  const wadi=chart.rows.find(r=>r.terrain==='wadi')
  assert.deepEqual([wadi.kind,wadi.cp,wadi.breakdown,wadi.footnotes],['hexside',{non_mot:1,mot:4},8,[10]])
  assert.match(chart.footnotes['10'],/rainstorm.*road.*\+2 CP/)
  for(const [from,to,features,infantry,motor,bp] of [
    ['C0822','C0821',['wadi'],3,6,12],
    ['C0722','C0821',['wadi','track'],1.5,3,6],
    ['B5130','B5229',['wadi','road'],1,0.5,0.5]
  ]){
    assert.deepEqual([ground(from).terrain,ground(to).terrain],['clear','clear'])
    assert.deepEqual(crossing(from,to),features)
    check(t,s,from,to,foot,false,infantry)
    check(t,s,from,to,tank,false,motor,bp)
    for(const id of [foot,tank])check(t,s,from,to,id,true,features.includes('road')?3:'29.5x',0.5)
  }
})

test('4:55:28 | distinguish the named Wadi Natrun village, nearby salt marsh and slope',t=>{
  const s=movement('axis')
  const v=data('map/places').places.find(p=>p.id==='wadi-natrun')
  assert.deepEqual([v.hex,v.kind,ground(v.hex).terrain],['E2418','village','clear'])
  assert.equal(ground('E2417').terrain,'salt-marsh')
  assert.deepEqual(crossing(v.hex,'E2417'),['slope'])
  assert.deepEqual(crossing('E2416','E2417'),[])
  for(const wet of [false,true]){
    check(t,s,'E2419',v.hex,foot,wet,2)
    check(t,s,'E2419',v.hex,tank,wet,2,4)
    check(t,s,'E2416','E2417',foot,wet,3)
    check(t,s,v.hex,'E2417',foot,wet,4)
    check(t,s,v.hex,'E2417',tank,wet,'8.4x')
  }
})

test('4:56:59–4:59:14 | only the battalion within two hexes can move again',t=>{
  const s=movement('axis'),enemy='unit:cw:1-krrc'
  for(const id of [foot,enemy])delete s.pieces[id].attached_to
  s.pieces[foot].location={hex:'C2020'}
  for(const hex of ['C2023','C2024']){
    s.pieces[enemy].location={hex}
    const g=reopen(t,JSON.stringify(s))
    const step=to=>({move:{pieces:[foot],path:[to]}})
    assert.equal(issue(g,'axis',step('C2021')).find(x=>x.moved).moved.cost,2)
    issue(g,'axis','end-segment')
    assert.equal(view(g).continuing.includes(foot),hex==='C2023')
    const both=order=>{for(const side of ['axis','cw'])issue(g,side,order)}
    both({'gun-positions':{forward:[]}})
    both({barrage:{fires:[]}})
    issue(g,'cw','pass')
    both({'assign-forces':{assignments:[]}})
    assert.equal(view(g).clock.segment,'reserve-release')
    issue(g,'axis','end-segment')
    assert.equal(view(g).clock.segment,'movement')
    if(hex==='C2023'){
      issue(g,'axis',step('C2020'))
      assert.equal(view(g).pieces[foot].cp_spent,4)
    }else{
      const before=g.save()
      assert.equal(JSON.parse(g.apply('axis',JSON.stringify(step('C2020')))).illegal.case,'8.2x')
      assert.equal(g.save(),before)
    }
    roundTrip(g)
  }
})

test('4:57:21 and 6:09:12 | IX on foot hits its voluntary cap, XXI(L) continues at a cost',t=>{
  const s=movement('axis'),supply='supply:axis:1'
  const march=n=>Array.from({length:n},(_,i)=>i%2?'C2020':'C2021')
  function start(id){
    const current=structuredClone(s)
    delete current.pieces[id].attached_to
    current.pieces[id].location={hex:'C2020'}
    current.pieces[supply].location={hex:'C2020'}
    return reopen(t,JSON.stringify(current))
  }
  const ix=start(foot)
  assert.equal(view(ix).pieces[foot].cpa,'10')
  const e=issue(ix,'axis',{move:{pieces:[foot],path:march(7)}})
  assert.deepEqual(e.flatMap(x=>x.disorganised?[x.disorganised]:[]),[
    {piece:foot,dp:2,level:-2},{piece:foot,dp:2,level:-4}
  ])
  const p=view(ix).pieces[foot]
  assert.deepEqual([p.cp_spent,p.cohesion],[14,{level:-4,dp_tally:4}])
  const before=ix.save()
  const extra={move:{pieces:[foot],path:['C2020']}}
  const denial=JSON.parse(ix.apply('axis',JSON.stringify(extra))).illegal
  assert.equal(denial.case,'8.1x')
  assert.match(denial.reason,/past 15/)
  assert.equal(ix.save(),before)
  roundTrip(ix)

  // Separate Land Game copy. This mode abstracts fuel. The tank pays DP
  // from its pace of 25, while the foot unit's 150% limit does not apply.
  const motor=start(tank)
  const events=issue(motor,'axis',{move:{pieces:[tank],path:march(23)}})
  const q=view(motor).pieces[tank]
  assert.deepEqual([q.cpa,q.pace,q.cp_spent,q.breakdown_halves],['30','25',46,184])
  assert.deepEqual(q.cohesion,{dp_tally:21,level:-21})
  assert.deepEqual(events.find(x=>x['fuel-spent'])['fuel-spent'],{from:supply,piece:tank,fuel:4})
  assert.deepEqual(events.find(x=>x['broke-down'])['broke-down'],
    {piece:tank,reading:64,percent:75,points:7,weapon:'CV33'})
  assert.equal(q.toe,2)
  roundTrip(motor)
})
