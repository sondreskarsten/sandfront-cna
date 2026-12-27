import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Game,LandOrders} from '../land-runtime.mjs'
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

test('5:10:08 | unbuilt railway gives no movement discount, unfinished road gives the track rate',t=>{
  const s=movement('axis')
  for(const [from,to,kind,cp,bp] of [
    ['D3606','D3607','unfinished-railroad',2,4],
    ['C0527','C0627','unfinished-road',1,2]
  ]){
    assert.deepEqual([ground(from).terrain,ground(to).terrain],['clear','clear'])
    assert.deepEqual(crossing(from,to),[kind])
    check(t,s,from,to,foot,false,cp)
    check(t,s,from,to,tank,false,cp,bp)
  }
})

test('5:14:00–5:16:45 | CV33 cumulative breakdown checks at 3, 4, 10 and 11 BP',t=>{
  const s=movement('axis')
  delete s.pieces[tank].attached_to
  for(const id of [tank,'supply:axis:1'])s.pieces[id].location={hex:'C4516'}
  const g=reopen(t,JSON.stringify(s))
  // One controlled road shuttle, no editing the running total or dice.
  // Price each step at half a BP. Only a new eligible band costs a roll.
  const leg=(n,bp,checked,toe,draws,expected)=>{
    const path=Array.from({length:n},(_,i)=>i%2?'C4516':'C4517')
    const events=issue(g,'axis',{move:{pieces:[tank],path}})
    const moved=events.filter(x=>x.moved).map(x=>x.moved.cost)
    assert.deepEqual(moved,Array(n).fill(0.5))
    assert.deepEqual(events.flatMap(x=>x['broke-down']?[x['broke-down']]:[]),expected)
    const p=view(g).pieces[tank]
    assert.deepEqual([p.breakdown_halves,p.breakdown_checked,p.toe],[2*bp,checked,toe])
    assert.deepEqual(JSON.parse(g.save()).rng,{seed:5,draws})
  }
  leg(6,3,undefined,9,2,[])
  leg(2,4,1,6,4,[{piece:tank,reading:64,weapon:'CV33',percent:33,points:3}])
  leg(12,10,1,6,4,[])
  leg(2,11,2,6,6,[{piece:tank,reading:12,weapon:'CV33',percent:0,points:0}])
  roundTrip(g)
})

test('5:13:53 | a motorcycle company and a self-propelled gun battalion travel the same 16 BP',t=>{
  const bikes='unit:it:201st-bersaglieri-mitrg-coy',guns='unit:it:v-articelere-bn'
  const sheet=data('oa/it').formations.flatMap(f=>f.units).find(x=>x.id===bikes)
  assert.ok(sheet.fills.includes('bersaglieri-motorcycle-recce-company'))
  for(const [scenario,id] of [['campaign-game',bikes],['the-last-chance',guns]]){
    const g=Game.newGame(scenario,5n)
    t.after(()=>g.free())
    LandOrders.deploy(g)
    issue(g,'axis',{'declare-initiative':{player_a:'axis'}})
    for(let i=0;i<12&&view(g).clock.segment!=='movement';i++)issue(g,view(g).to_act,'pass')
    if(view(g).pending?.['declare-zoc'])issue(g,'cw',{'declare-zoc':{exerting:[]}})
    assert.equal(view(g).clock.segment,'movement')
    // Separate deployments provide the real active pieces. Control their
    // starting locations, attachment status, supply and weather.
    const s=JSON.parse(g.save())
    delete s.pieces[id].attached_to
    s.weather='normal'
    for(const k of [id,'supply:axis:1'])s.pieces[k].location={hex:'C2020'}
    const x=reopen(t,JSON.stringify(s))
    const path=['C2021','C2020','C2021','C2020']
    const events=issue(x,'axis',{move:{pieces:[id],path}})
    const p=view(x).pieces[id]
    assert.deepEqual([p.cp_spent,p.breakdown_halves,p.toe],[8,32,id===bikes?1:4])
    const rolls=events.flatMap(e=>e['broke-down']?[e['broke-down']]:[])
    assert.deepEqual(rolls,id===bikes?[]:[{piece:guns,weapon:'Semovente 75/18 SP Gun',percent:0,reading:21,points:0}])
    assert.equal(JSON.parse(x.save()).rng.draws-s.rng.draws,id===bikes?0:2)
    roundTrip(x)
  }
})
