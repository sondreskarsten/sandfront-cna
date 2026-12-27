import {test} from 'node:test'
import assert from 'node:assert/strict'
import {LandOrders} from '../land-runtime.mjs'
import {campaign,issue,view,reopen,roundTrip} from './video-tools.mjs'

const harbour='C4807',valiant='ship:cw:valiant',coaster='A'

function until(g,fn){
  for(let i=0;i<55;i++){
    const v=view(g),side=v.to_act
    if(fn(v))return v
    if(v.support)issue(g,side,{campaign:'end'})
    else if(!JSON.parse(g.apply(side,'"pass"')).ok){
      const options=LandOrders.candidates(g,v)
      const next=options.find(c=>['back','hold','decline','end','pass'].includes(c.id))??options[0]
      issue(g,side,next.order)
    }
  }
  assert.fail('No requested window')
}

test('1:36:03 | Axis cargo sails by lane while named Commonwealth warships enter separately',t=>{
  const g=campaign(t,'grazianis-offensive',7n)
  until(g,v=>v.support?.phase==='convoys')
  issue(g,'axis',{campaign:'dispatch-1-front'})
  until(g,v=>v.support?.phase==='logistics')
  assert.deepEqual(g.state.convoys.sailing,[
    {lane:6,stage:1,cargo:{ammo:85,stores:170,fuel:1360}},
    {lane:3,stage:1,cargo:{ammo:312,stores:625,fuel:5016}},
    {lane:2,stage:1,cargo:{ammo:852,stores:1705,fuel:13656}}
  ])
  const v=until(g,v=>!v.support&&v.clock.segment==='movement')
  assert.deepEqual(g.state.convoys.sailing,[])
  assert.equal(g.state.convoys.lastUnloaded.length,3)
  const ships=Object.values(v.pieces).filter(p=>p.kind==='ship')
  assert.equal(ships.length,11)
  assert.ok(ships.every(p=>p.side==='cw'))
  assert.deepEqual(ships.map(p=>p.id).sort(),Object.keys(v.fleet).sort())
  assert.deepEqual(v.fleet[valiant],{guns:6,aa:12})
  // Coasters are neither overseas cargo orders nor pieces in the war fleet.
  assert.deepEqual(g.state.convoys.ships.map(s=>s.id),['A','B','C','D'])
  roundTrip(g)
})

function refused(g,order,rule){
  const before=g.save()
  const result=JSON.parse(g.apply('cw',JSON.stringify(order)))
  assert.equal(result.illegal?.case,rule)
  assert.ok(g.save()===before)
  return result.illegal.reason
}

test('3:28:20 | no air, ship or artillery order can select a coaster alongside real targets',t=>{
  const opening=campaign(t,'grazianis-offensive',7n)
  until(opening,v=>!v.support&&v.clock.phase==='organisation')
  const s=JSON.parse(opening.save())
  // Controlled GT2 naval window. Bring loaded coaster A to Tobruk. No claim
  // that it sailed all the way from Tripoli in the opening stage.
  s.clock.game_turn=2
  const cargo={id:coaster,hex:harbour,kind:'ammo',amount:250,cp:50}
  assert.equal(s.sandfront.convoys.ships[0].id,coaster)
  s.sandfront.convoys.ships[0]=cargo
  const g=reopen(t,JSON.stringify(s))
  until(g,v=>!v.support&&v.clock.phase==='cw-fleet')
  issue(g,'cw',{station:{ship:valiant,hex:harbour}})
  until(g,v=>v.support?.phase==='air'&&v.to_act==='axis')
  // Axis aircrews can see a fleet mission against Valiant. Commonwealth
  // aircraft in range can attack Tobruk but never get a fleet target.
  const enemy=reopen(t,g.save())
  const sector={campaign:'sector.'+harbour}
  issue(enemy,'axis',sector)
  issue(enemy,'axis',{campaign:'A16.torpedo.day.'+harbour})
  const flight=enemy.state.air.axis.orders.at(-1)
  assert.deepEqual([flight.mission,flight.h,flight.count],['torpedo',harbour,9])
  until(g,v=>v.support?.phase==='air'&&v.to_act==='cw')
  const cw=reopen(t,g.save())
  issue(cw,'cw',sector)
  assert.ok(!view(cw).support.commands.some(c=>/\.(fleet|torpedo)\./.test(c.id)))
  for(const mission of ['fleet','torpedo'])refused(cw,{campaign:'C2.'+mission+'.day.'+harbour},'48.0')
  issue(cw,'cw',{campaign:'C2.base.day.'+harbour})
  const strike=cw.state.air.cw.orders.at(-1)
  assert.deepEqual([strike.mission,strike.h,strike.count],['base',harbour,12])
  roundTrip(cw)

  const guns=until(g,v=>!v.support&&v.clock.segment==='barrage')
  if(guns.to_act==='axis')issue(g,'axis',{barrage:{fires:[]}})
  const position=JSON.parse(g.save()),field='unit:cw:25-fld'
  // Put the field regiment one hex away with sufficient ammunition.
  position.pieces[field].location.hex='C4708'
  delete position.pieces[field].attached_to
  position.sandfront.logistics.cw.dumps.C4708={stores:20,ammo:100,water:20,fuel:0}
  const gun='blind:C4807:gun:1'
  for(const piece of [valiant,field]){
    const copy=reopen(t,JSON.stringify(position))
    assert.deepEqual(copy.state.convoys.ships[0],cargo)
    const option=JSON.parse(copy.sealedOptions('cw')).ok.barrage.firers.find(c=>c.piece===piece)
    const targets=piece===field?option.targets:Object.keys(option.ship_points)
    assert.ok(targets.includes(gun))
    assert.ok(!targets.includes(coaster))
    const fire=target=>({barrage:{fires:[{piece,target,points:6}]}})
    assert.match(refused(copy,fire(coaster),'12.2x'),/no such target/)
    const events=issue(copy,'cw',fire(gun))
    assert.ok(events.some(e=>e['die-rolled']?.purpose==='barrage at '+gun))
    assert.deepEqual(copy.state.convoys.ships[0],cargo)
    roundTrip(copy)
  }
})
