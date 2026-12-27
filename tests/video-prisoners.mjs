import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {reviewCamps} from '../audit/video-examples/guard-review.mjs'
import {view,issue,reopen,roundTrip,movement} from './video-tools.mjs'

const donor='unit:cw:1-krrc'
const origin='E2020'
const guards=points=>({'detail-guards':{piece:donor,points}})
const march=(points,path=['E2021'])=>({'march-prisoners':{points,from:origin,path}})
const order=(g,o)=>JSON.parse(g.apply(view(g).to_act,JSON.stringify(o)))
function camp(n){
  const s=movement('cw')
  s.clock.phase='truck-convoy'
  delete s.clock.segment
  s.pieces[donor].location={hex:origin}
  s.prisoners={cw:{[origin]:n}}
  return s
}

test('6:24:01–6:24:43 | one stationary guard and the corrected 1 per 5 moving',t=>{
  const base=camp(40)
  const hold=reopen(t,JSON.stringify(base))
  issue(hold,'cw',guards(1))
  const p=view(hold).pieces
  const guard=Object.values(p).find(x=>x.guard===donor)
  assert.deepEqual([p[donor].toe,guard.toe,guard.cpa,guard.location.hex],[5,1,'10',origin])
  issue(hold,'cw','pass')
  assert.equal(view(hold).prisoners.cw[origin],40)
  roundTrip(hold)

  base.prisoners.cw[origin]=6
  const g=reopen(t,JSON.stringify(base))
  issue(g,'cw',guards(1))
  assert.equal(order(g,march(6)).illegal.case,'28.17')
  const path=['E2021','E2022','E2023','E2024','E2025']
  const far=order(g,march(5,path)).illegal
  assert.equal(far.case,'28.13')
  assert.match(far.reason,/9 CP.*8/)
  const step=issue(g,'cw',march(5,path.slice(0,4))).find(e=>e['prisoners-marched'])['prisoners-marched']
  assert.deepEqual([step.cp,step.points],[7,5])
  assert.equal(view(g).guards.cw.E2024,1)
  const escape=issue(g,'cw','pass').find(e=>e['prisoners-escaped'])['prisoners-escaped']
  assert.deepEqual(escape,{escapees:1,hex:origin,rejoined:0,side:'axis'})
  assert.deepEqual(view(g).prisoners.cw,{E2024:5})
  assert.deepEqual(view(g).escapees.axis,{E2020:1})
  roundTrip(g)
})

test('6:24:01 | exactly 40 in the destination, with a separate 41 rejection',t=>{
  const s=camp(6)
  s.prisoners.cw.E2021=35
  const g=reopen(t,JSON.stringify(s))
  issue(g,'cw',guards(2))
  assert.equal(order(g,march(6)).illegal.case,'28.14')
  issue(g,'cw',march(5))
  assert.deepEqual(view(g).prisoners.cw,{E2020:1,E2021:40})
  roundTrip(g)
})

test('6:24:43–6:25:07 | immediate return, movement and 10 percent dry attrition',t=>{
  const s=camp(40)
  const near=structuredClone(s)
  near.pieces['unit:it:ix-libyan-bn'].location={hex:'E2021'}
  const g=reopen(t,JSON.stringify(near))
  issue(g,'cw','pass')
  assert.equal(JSON.parse(g.save()).escaped.axis,40)
  // Independent positions in the same controlled stage. Let the engine
  // open convoy movement and walk each group when reserves are declined.
  s.clock.phase='movement-combat'
  s.clock.segment='reserve-release'
  s.escapees={cw:{B2208:40,C3026:11,D2519:19}}
  const walk=reopen(t,JSON.stringify(s))
  const steps=issue(walk,'cw','pass').map(e=>e['escapees-walked']).filter(Boolean)
  assert.deepEqual(steps.map(x=>[x.from,x.to,x.points,x.lost,x.rejoined]),[
    ['B2208','B2112',36,4,false],
    ['C3026','C3020',11,0,true],
    ['D2519','D2820',17,2,false]
  ])
  assert.equal(view(walk).clock.phase,'truck-convoy')
  assert.equal(JSON.parse(walk.save()).escaped.cw,11)
  roundTrip(walk)
})

test('6:23:42 | captives eat first each stage and two guards draw four stores per turn',()=>{
  const mapPart=k=>JSON.parse(readFileSync(new URL('../vendor/cna/data/map/'+k+'.json',import.meta.url)))[k]
  const map={hexes:mapPart('hexes'),edges:mapPart('hexsides'),places:mapPart('places')}
  const L=globalThis.SandLogistics
  for(const stock of [13,5]){
    const events=[]
    const view={pieces:{},weather:'normal',zoc:{},prisoners:{axis:{C3918:11}},guards:{axis:{C3918:2}}}
    const c={scenario:'grazianis-offensive',turn:1,stage:1,group:1,phase:'stores',side:'axis',map,view,
      emit:s=>events.push(s),effect:()=>{},roll:()=>2}
    c.logistics=L.create(c)
    for(const side of ['axis','cw'])Object.assign(c.logistics[side],{trucks:[],dumps:{}})
    const d=L.deposit(c,'C3919',{stores:stock})
    const settle=()=>{L.begin(c);L.finish(c)}
    settle()
    assert.equal(d.stores,Math.max(0,stock-7))
    assert.deepEqual(events.filter(e=>e.includes('short by')),stock===5?['C3918 · guards short by 2 stores.']:[])
    if(stock===5)continue
    c.phase='logistics'
    settle()
    assert.equal(d.stores,6,'stage one already fed both groups')
    for(const stage of [2,3]){
      c.stage=stage
      settle()
      assert.equal(d.stores,3*(3-stage),'one store per started five, guards already fed')
    }
  }
})

test('6:25:17 | flag an isolated dry camp after escape, without judging intent',t=>{
  const s=camp(12)
  s.prisoners.cw.E2024=12 // village
  const g=reopen(t,JSON.stringify(s))
  const events=issue(g,'cw','pass')
  const escaped=events.map(e=>e['prisoners-escaped']).filter(Boolean)
  assert.deepEqual(escaped.map(e=>[e.hex,e.escapees]),[['E2020',12],['E2024',12]])
  const risk=[{hex:origin,captor:'cw',held:12,escaping:12}]
  assert.deepEqual(reviewCamps(s,events),risk)
  // A supply pipe must belong to the prisoners' side, not their captors.
  const withPipe=side=>({...s,sandfront:{logistics:{[side]:{pipe:{[origin]:true}}}}})
  assert.deepEqual(reviewCamps(withPipe('axis'),events),[])
  assert.deepEqual(reviewCamps(withPipe('cw'),events),risk)
  const guarded=reopen(t,JSON.stringify(s))
  issue(guarded,'cw',guards(1))
  assert.deepEqual(reviewCamps(JSON.parse(guarded.save()),issue(guarded,'cw','pass')),[])
  const near=structuredClone(s)
  near.pieces['unit:it:ix-libyan-bn'].location={hex:'E2021'}
  const rescued=reopen(t,JSON.stringify(near))
  assert.deepEqual(reviewCamps(near,issue(rescued,'cw','pass')),[])
})
