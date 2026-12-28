// From the repository root: node audit/2026-12-28-loss34/check.mjs <rules checkout> [Rscript]
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {Game,LandOrders} from '../../land-runtime.mjs'

const [rules,rscript='Rscript']=process.argv.slice(2)
const policy=process.argv.includes('--policy')
  ? (await import('../../land/src/local-command.ts')).suggestedLosses
  : null
if(process.argv.includes('--policy'))assert.equal(typeof policy,'function')
assert.ok(rules,'Supply the sandfront-rules checkout')
const R=JSON.parse(execFileSync(rscript,['--vanilla','audit/2026-12-28-loss34/losses.R',rules],
  {encoding:'utf8',stdio:['ignore','pipe','pipe']}))
const field=JSON.parse(readFileSync('theatre3d/test-field-battle.json'))
const view=g=>JSON.parse(g.view())
const answer=(g,order,side=view(g).to_act)=>JSON.parse(g.apply(side,JSON.stringify(order)))
function issue(g,order){
  const result=answer(g,order)
  assert.ok(result.ok,JSON.stringify({order,illegal:result.illegal}))
  return result.ok
}
function refused(g,order,side){
  const before=g.save()
  assert.ok(answer(g,order,side).illegal)
  assert.ok(before===g.save(),'Rejected order changed the game')
}
function using(snapshot,fn){
  const g=Game.load(snapshot)
  try {return fn(g)} finally {g.free()}
}
function start(seed,until){
  const g=Game.combinedGame('grazianis-offensive',seed)
  try {
    LandOrders.deploy(g)
    for(const order of field.slice(0,until))issue(g,order)
    return g.save()
  }finally{g.free()}
}
const set=(piece,...weapons)=>({'set-loss-order':{piece,weapons}})
const take=losses=>({'take-losses':{losses}})
const fresh=v=>[v.fresh_prisoners,v.fresh_wrecks,v.fresh_tanks]
  .some(m=>Object.keys(m?.[v.to_act]??{}).length>0)

// Read the owner's actual question. Replay every individual answer after a
// save and reload and compare events, next side, dice and held-order state.
function question(g){
  const v=view(g),ask=v.pending?.losses?.ask
  assert.deepEqual(Object.keys(v.pending),['losses'])
  assert.ok(!v.support && !v.over && ask?.options.length && ask.usual.length)
  assert.equal(ask.side,v.to_act)
  assert.ok(ask.usual.reduce((n,o)=>n+o.points*o.rate,0)>=ask.needed)
  const used={}
  for(const t of ask.usual){
    const entry=ask.options.find(o=>o.piece===t.piece && o.weapon===t.weapon && o.rate===t.rate)
    assert.ok(entry && t.points>0 && t.points<=entry.points)
    used[t.piece]=(used[t.piece]??0)+t.points
    assert.ok(used[t.piece]<=ask.limits[t.piece])
  }
  if(policy)assert.deepEqual(policy(v),fresh(v)?null:ask.usual)
  return ask
}
function reply(g,order){
  const before=g.save(),events=issue(g,order)
  using(before,h=>{
    assert.ok(h.save()===before)
    assert.deepEqual(issue(h,order),events)
    assert.ok(h.save()===g.save(),'Non-reproducible loss answer')
  })
  return events
}
const medium='75/27 Gun',heavy='100/17 Howitzer'
const guns='unit:it:2nd-libyan-artillery-regt'
const amounts=g=>view(g).pieces[guns].weapons.map(w=>w.points)
const cw=['unit:cw:1-krrc','unit:cw:3-cldgds','unit:cw:4-rha','unit:cw:7-med']
const rha='18/25-pounders'
const toe=g=>cw.map(id=>view(g).pieces[id].toe)
const finalRolls=g=>JSON.parse(g.save()).rng

// A single Axis attack asks two consecutive Axis questions, then switches
// side three times. Only the Commonwealth has fresh prisoner placements.
const ready=start(4n,42)
function fight(snapshot,orders,explicit=false){
  return using(snapshot,g=>{
    for(const order of orders)issue(g,order)
    issue(g,field[42])
    const picks=[],events=[]
    for(const side of ['axis','axis','cw','axis','cw']){
      const q=question(g)
      assert.equal(q.side,side)
      assert.equal(fresh(view(g)),side==='cw')
      picks.push(q.usual)
      events.push(reply(g,explicit?take(q.usual):'pass'))
    }
    assert.equal(view(g).pending?.losses,undefined)
    assert.ok(events.at(-1).some(e=>e.assault))
    return {picks,events,points:amounts(g),rng:finalRolls(g)}
  })
}
const prioritise=set(guns,medium,heavy)
const plain=fight(ready,[])
const priority=fight(ready,[prioritise])
assert.deepEqual(priority,fight(ready,[prioritise],true))
assert.deepEqual(plain,fight(ready,[prioritise,set(guns)]))
assert.deepEqual(priority.rng,plain.rng)
assert.equal(priority.picks[3][0].weapon,medium)
assert.equal(plain.picks[3][0].weapon,heavy)
assert.deepEqual(priority.points,R.mixed)
assert.deepEqual(plain.points,R.reverse)
using(ready,g=>{
  refused(g,set(guns,medium,medium))
  refused(g,set(guns,'unknown'))
  refused(g,set(cw[2],rha))
  issue(g,prioritise)
  assert.deepEqual(view(g).pieces[guns].loss_order,[medium,heavy])
  issue(g,field[42])
  refused(g,set(guns))
  refused(g,'pass','cw')
  refused(g,take([]))
})
// Controlled compatibility check. An older save without rated priority
// still stores the list, while its rated absorption uses raw rates.
const legacy=JSON.parse(ready)
legacy.modules.absorb_by_loss_order=false
assert.deepEqual(plain.points,fight(JSON.stringify(legacy),[prioritise]).points)
console.log('Seed 4: five loss questions, ownership transitions, private placements, mixed battery, replay, legacy switch OK')

// A legal one-weapon priority at CW order 18 changes the allocation across
// formations. The next order after the allocation is a real retreat choice.
const opening=start(23n,18)
function defenderAllocation(g){
  const raw=toe(g)
  for(const t of question(g).usual)raw[cw.indexOf(t.piece)]-=t.points
  return raw
}
function defence(orders){
  return using(opening,g=>{
    for(const order of orders)issue(g,order)
    for(const order of field.slice(18,43))issue(g,order)
    assert.deepEqual(view(g).fresh_prisoners.cw,{C3020:1,C3320:1})
    return g.save()
  })
}
const noList=defence([]),rhaFirst=defence([set(cw[2],rha)])
const forced=using(noList,g=>{
  assert.deepEqual(question(g).usual,[{piece:cw[0],points:3,rate:2}])
  assert.deepEqual(defenderAllocation(g),R.raw)
  const events=reply(g,'pass')
  assert.ok(events[0]['losses-due'])
  const q=question(g)
  assert.equal(q.needed,3)
  assert.equal(q.usual[0].piece,cw[3])
  const before=g.save()
  reply(g,'pass')
  assert.deepEqual(toe(g),[3,6,6,5])
  assert.ok(view(g).pending['forced-retreat'])
  using(before,h=>{
    const alt=q.options.find(o=>o.piece===cw[2])
    reply(h,take([{...alt,points:1}]))
    assert.deepEqual(toe(h),R.follow)
    assert.deepEqual(finalRolls(h),finalRolls(g))
  })
  return g.save()
})
using(rhaFirst,g=>{
  const q=question(g)
  assert.deepEqual(defenderAllocation(g),R.chosen)
  assert.deepEqual(q.usual,[{piece:cw[2],weapon:rha,rate:1,points:6}])
  reply(g,'pass')
  assert.deepEqual(toe(g),R.priority)
  assert.ok(view(g).pending['forced-retreat'])
  assert.ok(fresh(view(g)))
})
using(forced,g=>{
  if(policy)assert.equal(policy(view(g)),null)
  const moved=issue(g,field[45])
  assert.ok(moved.some(e=>e.moved?.to==='C3926'))
  assert.ok(!view(g).pending?.losses)
})
using(forced,g=>{
  // Here pass means stand. Only the next pass allocates damage.
  assert.ok(issue(g,'pass')[0]['losses-due'])
  assert.equal(question(g).needed,3)
  assert.ok(fresh(view(g)))
  assert.ok(JSON.parse(g.save()).pending.losses.held.pending['forced-retreat'])
  reply(g,'pass')
  assert.equal(view(g).to_act,'axis')
  assert.ok(!view(g).pending?.losses)
})
console.log('Seed 23: named unit, distinct R and native gun fallbacks, preserved retreat, stand and subsequent loss choice OK')

// No placement is open. A successful preview may conceal the dice after
// validating the exact order. A rejected allocation still returns an error.
using(start(6n,43),g=>{
  for(const damage of [4,2]){
    const q=question(g),v=view(g),before=g.save()
    assert.equal(q.side,'cw')
    assert.equal(q.needed,damage)
    assert.ok(!fresh(v))
    const preview=o=>JSON.parse(g.preview('cw',JSON.stringify(o)))
    assert.equal(preview(take([])).illegal.case,'15.83')
    const checked=preview(take(q.usual))
    assert.deepEqual(checked,preview('pass'))
    if(damage===4)assert.ok(checked.ok[0]['losses-due'])
    else assert.equal(checked.hidden,'dice')
    assert.ok(before===g.save())
    reply(g,'pass')
    if(policy){
      assert.equal(policy({...v,support:{phase:'training'}}),null)
      assert.equal(policy({...v,to_act:'axis'}),null)
      for(const key of ['fresh_prisoners','fresh_wrecks','fresh_tanks'])
        assert.equal(policy({...v,[key]:{cw:{C3922:1}}}),null)
      for(const change of [{options:[]},{usual:[]},{needed:999}]){
        const pending={losses:{ask:{...q,...change}}}
        assert.equal(policy({...v,pending}),null)
      }
    }
  }
  assert.equal(view(g).to_act,'axis')
  assert.ok(!view(g).pending)
  if(policy)assert.equal(policy(view(g)),null)
})
console.log('Seed 6: two eligible CW decisions, validated hidden dice, handover OK')
