// 3:18:51–3:21:50. End the archived game through the same final patrol
// order as the browser. No points are injected into a victory report.
import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture, issue, reopen, roundTrip, view} from './video-tools.mjs'

const final=()=>fixture('campaign-game-7-last-order.json')
function finish(t,raw){
  const g=reopen(t,raw)
  const before=view(g)
  assert.equal(before.over,null)
  assert.deepEqual([before.clock.game_turn,before.clock.stage,before.clock.phase],[111,3,'patrol'])
  issue(g,'axis','pass')
  const result=view(g).over
  assert.ok(result?.points)
  roundTrip(g)
  return result
}

test('3:20:06 | sole occupation, an unsupplied garrison and the 75 points for Benghazi',t=>{
  const report=finish(t,final())
  const town=name=>report.scored.find(r=>r.objective===name)
  assert.deepEqual([town('benghazi').holder,town('benghazi').points],['axis',75])
  assert.deepEqual([town('tobruk').holder,town('tobruk').points],['axis',0])
  assert.ok(town('tobruk').unsupplied.length>0)
  // Leave the same four defenders in place. There is no ammunition
  // truck here. Without the dump, personal loads do not cover three shots.
  const cut=JSON.parse(final())
  const axis=cut.sandfront.logistics.axis
  assert.equal(axis.trucks.filter(q=>q.hex==='A4827').length,0)
  axis.dumps.A4827.ammo=0
  const isolated=finish(t,JSON.stringify(cut))
  const port=isolated.scored.find(r=>r.objective==='benghazi')
  assert.equal(port.holder,'axis')
  assert.equal(port.points,0)
  assert.ok(port.unsupplied.length>0)
  assert.deepEqual(isolated.points,{axis:report.points.axis-75,cw:report.points.cw})
})

test('3:20:28 | campaign and short campaign unused equipment and replacement exemptions',t=>{
  const p=globalThis.SandProduction
  for(const [scenario,group,turn,expected] of [
    ['campaign-game',1,1,[2493,958]],['short-campaign-game',2,26,[2401,878]]
  ]){
    const c={scenario,group,turn,stage:1,phase:'production',side:'axis',view:{pieces:{},replacement_room:{}}}
    c.convoys=globalThis.SandConvoys.create(c)
    c.production=p.create(c)
    assert.deepEqual(['axis','cw'].map(side=>p.score({...c,side})),expected)
  }
  const g=reopen(t,final())
  const credits=()=>['axis','cw'].map(side=>p.score(g.ctx({side})))
  assert.deepEqual(credits(),[2247,870])
  // Keep the production ledger fixed and take away all trucks and aircraft
  // in a disposable copy. Neither belongs in the unused equipment count.
  const copy=JSON.parse(final()).sandfront
  const ctx=g.ctx({side:'cw'})
  for(const side of ['axis','cw']){
    copy.logistics[side].trucks=[]
    copy.air[side].squadrons=[]
  }
  assert.deepEqual(['axis','cw'].map(side=>p.score({...ctx,...copy,side})),credits())
  assert.equal(p.product('cwInf').total,0)
})

test('3:21:50 | the campaign awards the highest level above 2.5 to one',t=>{
  const report=finish(t,final())
  assert.deepEqual(report.points,{axis:2247+75,cw:870})
  assert.ok(report.points.axis*2>report.points.cw*5)
  assert.equal(report.axis,'strategic')
  assert.equal(report.cw,null)
  assert.equal(report.automatic??null,null)
  for(const side of ['axis','cw']){
    const rows=report.scored.filter(r=>r.holder===side)
    assert.equal(rows.reduce((sum,r)=>sum+r.points,0),report.points[side])
    assert.equal(rows.filter(r=>r.objective.includes('64.74')).length,1)
  }
})

test('3:20:06 | one supplied tank battalion holds Sollum at the four campaign minima',t=>{
  const id='unit:it:ixl-tank-bn'
  const original=JSON.parse(final())
  const army=original.sandfront.logistics.axis
  assert.deepEqual(original.pieces[id].weapons,[{weapon:'CV33',points:9}])
  assert.equal(original.pieces[id].location.hex,'C4021')
  // Eliminate uncertainty about carried stock without moving either
  // defender. The artillery needs 48 stores so only the tanks can qualify.
  const guns='unit:it:2nd-libyan-artillery-regt'
  assert.equal(original.pieces[guns].toe,12)
  assert.equal(army.units[guns].stores,0)
  const minimum={stores:9*4,ammo:9*2*3,fuel:9*(20/5),water:9*3}
  const empty={stores:0,ammo:0,fuel:0,water:0}
  for(const truck of army.trucks.filter(t=>t.hex==='C4021'))assert.deepEqual(truck.cargo,empty)
  const check=(dump,load={})=>{
    army.dumps.C4021=dump
    Object.assign(army.units[id],empty,load)
    const report=finish(t,JSON.stringify(original))
    const place=report.scored.find(r=>r.objective==='sollum')
    assert.equal(place.holder,'axis')
    return {place,score:report.points}
  }
  const full=check(minimum)
  assert.equal(full.place.points,25)
  for(const kind of Object.keys(minimum)){
    const short={...minimum,[kind]:minimum[kind]-1}
    const miss=check(short)
    assert.equal(miss.place.points,0,kind)
    assert.deepEqual(miss.place.unsupplied.sort(),[id,guns].sort(),kind)
    assert.deepEqual(miss.score,{...full.score,axis:full.score.axis-25},kind)
  }
  // The 16 fuel already in the tank battalion in the archive counts.
  assert.deepEqual(check({...minimum,fuel:20},{fuel:16}),full)
})
