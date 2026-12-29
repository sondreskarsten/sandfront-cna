import test from 'node:test'
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {Game,LandOrders} from '../land-runtime.mjs'
import {view,issue,roundTrip} from './video-tools.mjs'

// Isolate the retreat ruling after an assault on the real map. Only the
// position and pending result are staged. All subsequent orders, stacking
// limits, movement costs and checks come from the current game.
function situation(t,number=8,origin='C4017') {
  const initial=Game.landWithSupplyFuel('grazianis-offensive',53n)
  let s
  try {
    LandOrders.deploy(initial)
    issue(initial,'axis',{'declare-initiative':{player_a:'axis'}})
    s=JSON.parse(initial.save())
  } finally {initial.free()}
  const pieces=['114th','116th','118th','119th','129th','133rd','146th','170th']
    .slice(0,number).map(n=>'unit:it:'+n+'-infantry-bn')
  for(const id of pieces) {
    assert.equal(s.pieces[id].equivalent,'battalion')
    s.pieces[id].location={hex:origin}
  }
  Object.assign(s.clock,{phase:'movement-combat',half:'A',segment:'close-assault'})
  s.pending={'forced-retreat':{side:'axis',pieces,hexes:1,from:[origin],reason:'assault-result',raw:10,read:0,overrun:false}}
  const g=Game.load(JSON.stringify(s))
  t.after(()=>g.free())
  return {g,pieces}
}

test('§9.35 | eight battalions can take two one-hex retreats instead of a fourteen-hex detour',t=>{
  const {g,pieces}=situation(t)
  const before=g.save()
  if(process.env.SANDFRONT_SPLIT_SAVE)writeFileSync(process.env.SANDFRONT_SPLIT_SAVE,before,{flag:'wx'})
  const [first,detour]=LandOrders.candidates(g)
  assert.equal(g.save(),before)
  assert.equal(detour.id,'retreat-C4807')
  assert.equal(detour.order.retreat.path.length,14)
  assert.ok(JSON.parse(g.preview('axis',JSON.stringify(detour.order))).ok)
  assert.equal(first.id,'retreat-part-C3917')
  const {path,pieces:leaving}=first.order.retreat
  assert.equal(leaving.length,4)
  assert.deepEqual(path,['C3917'])
  // C4018 is entirely empty. The chosen exits at C3917 and C4118
  // contain supply counters, giving the commander nearby refuges.
  assert.ok(!Object.values(view(g).pieces).some(p=>p.location?.hex==='C4018'))
  const empty={retreat:{path:['C4018']}}
  assert.equal(JSON.parse(g.preview('axis',JSON.stringify(empty))).illegal.case,'9.35')
  assert.ok(JSON.parse(g.preview('axis',JSON.stringify({retreat:{...empty.retreat,pieces:leaving}}))).ok)
  assert.equal(JSON.parse(g.preview('axis',JSON.stringify({retreat:{path}}))).illegal.case,'9.35')
  assert.equal(g.save(),before)
  const firstMoves=issue(g,'axis',first.order).map(e=>e.moved).filter(Boolean)
  assert.deepEqual(firstMoves,[{cost:1,from:'C4017',to:'C3917',pieces:leaving}])
  const still=view(g).pending['forced-retreat']
  assert.deepEqual(still.pieces,pieces.filter(id=>!leaving.includes(id)))
  assert.equal(still.raw,5)
  roundTrip(g)
  const copy=Game.load(g.save())
  t.after(()=>copy.free())
  const second=LandOrders.candidates(copy)[0]
  assert.deepEqual(second.order,{retreat:{path:['C4118']}})
  assert.match(first.description,/4 to C3917 .*4 can follow to C4118/)
  const last=issue(copy,'axis',second.order).map(e=>e.moved).filter(Boolean)
  assert.deepEqual(last,[{cost:1,from:'C4017',to:'C4118',pieces:still.pieces}])
  const v=view(copy)
  assert.ok(!v.pending?.['forced-retreat'])
  for(const id of pieces)assert.equal(v.pieces[id].location.hex,leaving.includes(id)?'C3917':'C4118')
})

test('§9.35 | the second half also prefers a safe adjacent exit to a distant city',t=>{
  const {g,pieces}=situation(t,8,'C4508')
  const [split,whole]=LandOrders.candidates(g)
  assert.ok(split.id.startsWith('retreat-part-'))
  assert.equal(whole.order.retreat.path.length,4)
  assert.equal(split.order.retreat.path.length,1)
  issue(g,'axis',split.order)
  const [second]=LandOrders.candidates(g)
  assert.equal(second.order.retreat.path.length,1)
  assert.ok(split.description.endsWith('to '+second.order.retreat.path[0]))
  issue(g,'axis',second.order)
  const now=view(g)
  assert.ok(!now.pending?.['forced-retreat'])
  const ends=new Set(pieces.map(id=>now.pieces[id].location.hex))
  assert.equal(ends.size,2)
  assert.ok(!ends.has('C4508'))
})

test('§9.35 | a lone battalion keeps its original refuge preference',t=>{
  const {g}=situation(t,1,'C4508')
  const [whole]=LandOrders.candidates(g)
  assert.equal(whole.id,'retreat-C4807')
  assert.equal(whole.order.retreat.path.length,4)
  assert.ok(JSON.parse(g.preview('axis',JSON.stringify(whole.order))).ok)
})

test('§9.35 | a first exit alone is insufficient when the second group loses its route',t=>{
  const {g}=situation(t)
  const saved=g.save()
  let copies=0, released=0
  // Use the real first order and suppress only the later group's answer.
  // This isolates the guard against pushing the first four out prematurely.
  const noSecond={
    view:()=>g.view(),
    reachable:(...args)=>g.reachable(...args),
    preview:(...args)=>g.preview(...args),
    fork(){
      const q=g.fork()
      copies++
      return {
        apply:(...args)=>q.apply(...args),
        view:()=>q.view(),
        reachable(){
          assert.equal(view(q).pending['forced-retreat'].pieces.length,4)
          return JSON.stringify({ok:[]})
        },
        free(){released++;q.free()}
      }
    }
  }
  const offers=LandOrders.candidates(noSecond)
  assert.ok(copies>0 && copies<=3)
  assert.equal(released,copies)
  assert.equal(offers[0].id,'retreat-C4807')
  assert.ok(offers.every(o=>!o.id.startsWith('retreat-part-')))
  assert.equal(g.save(),saved)
})

test('§9.35 | a direct whole-stack retreat stays intact',t=>{
  const {g,pieces}=situation(t,4)
  const orders=LandOrders.candidates(g)
  assert.ok(!orders.some(c=>c.id.startsWith('retreat-part-')))
  assert.ok(orders.some(c=>c.order.retreat?.path.length===1))
  const result=issue(g,'axis',orders.find(c=>c.order.retreat?.path.length===1).order)
  assert.deepEqual(result.find(e=>e.moved).moved.pieces,pieces)
  assert.ok(!view(g).pending?.['forced-retreat'])
})

test('§32.21 | attached assault battalions pay once each, including three under the same parent',t=>{
  const g=Game.landWithSupplyFuel('grazianis-offensive',53n)
  t.after(()=>g.free())
  LandOrders.deploy(g)
  issue(g,'axis',{'declare-initiative':{player_a:'axis'}})
  for(let i=1;i<=28;i++){
    const v=view(g)
    const {order}=LandOrders.candidates(g,v)[0]
    const events=issue(g,v.to_act,order)
    if(i!==28)continue
    assert.deepEqual(order,{assault:{target:'C3922'}})
    const payments=events.map(e=>e['ammunition-spent']).filter(Boolean)
    assert.equal(payments.length,23)
    assert.equal(new Set(payments.map(p=>p.piece)).size,23)
    const family=payments.filter(pay=>v.pieces[pay.piece].attached_to==='unit:it:157th-infantry-regt-hq')
    assert.deepEqual(family.map(x=>x.ammo),[2,2,2])
    assert.deepEqual(family.map(x=>x.piece),['i','ii','iii'].map(n=>'unit:it:'+n+'-157-infantry-bn'))
    const after=view(g)
    for(const from of new Set(payments.map(x=>x.from))){
      const total=payments.filter(x=>x.from===from).reduce((n,p)=>n+p.ammo,0)
      assert.equal(v.pieces[from].load.ammo-after.pieces[from].load.ammo,total)
    }
  }
})
