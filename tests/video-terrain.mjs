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
