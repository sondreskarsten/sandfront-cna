import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,LandOrders} from '../land-runtime.mjs'
import {campaign, fixture, issue, reopen, roundTrip, view} from './video-tools.mjs'

test('09:31, 1:18:00, 1:23:27 | campaign grants initiative before air assignment and separates Malta aircraft', t=>{
  const g=Game.combinedGame('campaign-game',7n)
  t.after(()=>g.free())
  const events=[]
  LandOrders.deploy(g,undefined,(_side,_order,ev)=>events.push(...ev))
  const start=view(g)
  assert.deepEqual(events.flatMap(e=>e['initiative-determined']?[e['initiative-determined']]:[]),
    [{holder:'axis',rolled:false}], '§64.4 uses the opening grant')
  assert.ok(!events.some(e=>e['die-rolled']?.purpose==='initiative'))
  assert.equal(start.initiative,'axis')
  assert.equal(start.player_a,null)
  // F206 A retains the original truck-convoy timing. F206 B adds the
  // Axis window after scheduling and before resolving convoy lanes.
  const truck=Game.combinedWithRail('campaign-game',7n,false)
  t.after(()=>truck.free())
  LandOrders.deploy(truck)
  const queue=game=>game.state.queue.map(x=>x.side+'.'+x.phase)
  const scheduling=['axis.air-plan','cw.air-plan','axis.strategic-air','cw.strategic-air',
    'axis.convoys','cw.convoys']
  const resolution=['axis.lanes','cw.lanes','axis.stores','cw.stores']
  assert.equal(JSON.parse(truck.save()).rule_reference.rulings.F206,'A')
  assert.deepEqual(queue(truck),[...scheduling,...resolution])
  assert.equal(JSON.parse(g.save()).rule_reference.rulings.F206,'B')
  assert.deepEqual(queue(g),[...scheduling,'axis.axis-rail',...resolution])
  const inventory=(side)=>{
    const units=g.state.air[side].squadrons
    const malta=units.filter(x=>/^M\d/.test(x.base))
    const sum=(rows,key)=>rows.reduce((total,x)=>total+x[key],0)
    const onHand=sum(units,'qty'),island=sum(malta,'qty')
    assert.ok(units.every(x=>x.ready>=0 && x.ready<=x.qty))
    return {squadrons:units.length,onHand,mainland:onHand-island,island,ready:sum(units,'ready')}
  }
  assert.deepEqual(inventory('axis'),{squadrons:36,onHand:394,mainland:394,island:0,ready:127})
  assert.deepEqual(inventory('cw'),{squadrons:19,onHand:174,mainland:143,island:31,ready:130})
  // Luqa (M0704) holds all four opening Malta groups.
  assert.deepEqual(g.state.air.cw.squadrons.filter(q=>q.base==='M0704').map(q=>q.qty),[15,12,3,1])
  assert.equal(globalThis.SimData.aircraft.aircraft.filter(x=>x.nation==='Commonwealth').length,45)
  assert.equal(start.scenario,'campaign-game')
  assert.equal(start.clock.game_turn,1)
  assert.equal(start.clock.stage,1)
  for (const side of ['axis','cw']) {
    assert.equal(view(g).support.phase,'air-plan')
    issue(g,side,{campaign:'end'})
    roundTrip(g)
  }
  // The production windows follow the arrivals (5.2, 20.63).
  assert.equal(view(g).support.phase,'convoys')
  assert.equal(view(g).to_act,'axis')
})

test('09:40–09:56 | §64.2 campaign ends on the last decision of turn 111 stage 3', t=>{
  const g=reopen(t,fixture('campaign-game-7-last-order.json'))
  const v=view(g)
  assert.equal(v.scenario,'campaign-game')
  assert.equal(v.clock.game_turn,111)
  assert.equal(v.clock.stage,3)
  assert.equal(v.clock.phase,'patrol')
  assert.ok(!v.over)
  issue(g,'axis','pass')
  assert.ok(view(g).over)
  assert.ok(!view(g).to_act)
  roundTrip(g)
})

test('13:40, 55:59–57:26 | the 1 KRRC counter belongs to 7 Spt/7 and has a separate logistics record', t=>{
  const g=campaign(t)
  issue(g,'axis',{campaign:'end'})
  const v=view(g)
  assert.equal(v.to_act,'cw')
  const locations=[
    ['unit:it:1st-libyan-infantry-hq','C4020'],
    ['unit:it:2nd-libyan-infantry-hq','C3920'],
    ['unit:cw:3-rha','C3721'],['unit:cw:11-hus','C3020'],['unit:cw:1-krrc','C3922']
  ]
  for(const [id,at] of locations) assert.equal(v.pieces[id].location.hex,at,id)
  assert.deepEqual(v.pieces['unit:cw:3-rha'].weapons,[{points:6,weapon:'2-pounders'}])
  const rifles=v.pieces['unit:cw:1-krrc']
  assert.equal(rifles.abbreviation,'1 KRRC')
  assert.equal(rifles.equivalent,'battalion')
  assert.equal(rifles.carriable,'infantry')
  assert.equal(rifles.toe,6)
  const support=v.pieces[rifles.parent]
  assert.equal(support.abbreviation,'7 Spt')
  assert.equal(v.pieces[support.parent].abbreviation,'7')

  const hex='C3922'
  assert.equal(rifles.location.hex,hex)
  const occupants=Object.values(v.pieces).filter(p=>p.location?.hex===hex).map(p=>p.id).sort()
  assert.deepEqual(occupants,['unit:cw:1-krrc','unit:cw:3-cldgds','unit:cw:4-rha','unit:cw:7-med'])
  assert.deepEqual(v.pieces['unit:cw:4-rha'].weapons,[{points:6,weapon:'18/25-pounders'}])
  const l=g.state.logistics.cw
  assert.equal(l.units[rifles.id].ammo,6)
  assert.equal(l.units[rifles.id].stores,0)
  assert.equal(l.dumps[hex].stores,500)
  const firstLine=l.trucks.filter(tr=>tr.hex===hex && tr.attached===rifles.id)
  assert.deepEqual(firstLine.map(tr=>[tr.type,tr.count]).sort(),[['heavy',5],['medium',15]])
  roundTrip(g)
})

test('0:47–2:37 | the illustrative weekend schedule uses 250 six-hour sessions',()=>{
  // A planning example only. No real-time restriction applies to play.
  const first=Date.UTC(2026,0,3)
  for(const days of [[3,3],[6,0]]){
    const sessions=Math.ceil(1500/(days[0]+days[1]))
    assert.equal(sessions,250)
    const last=new Date(first+(sessions-1)*7*86400000)
    assert.equal(last.toISOString().slice(0,10),'2030-10-12')
  }
})
