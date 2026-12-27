import assert from 'node:assert/strict'
import {test} from 'node:test'
import {LandOrders} from '../land-runtime.mjs'
import {campaign,issue,reopen,roundTrip,view} from './video-tools.mjs'

const dispatch=(g,...ids)=>ids.forEach(id=>issue(g,'axis',{campaign:id}))

function advance(g,phase,stage){
  for(let i=0;i<130;i++){
    const v=view(g)
    if(v.support?.phase===phase&&v.clock.stage===stage&&v.to_act==='axis')return
    const order=v.support?{campaign:'end'}:v.clock.phase==='initiative-declaration'
      ?{'declare-initiative':{player_a:'axis'}}:'pass'
    if(JSON.parse(g.apply(v.to_act,JSON.stringify(order))).ok)continue
    const pick=LandOrders.candidates(g,v)[0]
    assert.ok(pick)
    issue(g,v.to_act,pick.order)
  }
  assert.fail(phase+' '+stage)
}

test('3:25:59 | Benghazi cargo reaches Soluch via a dump and two different truck columns',t=>{
  // No board or dice changes. The route and unit are concrete controls
  // for the shipping, deposit, relay and consumption example.
  const g=campaign(t,'grazianis-offensive')
  const army=()=>g.state.logistics.axis
  const batch=id=>army().trucks.find(x=>x.id===id)
  const source='A4827',relay='A4829',front='A4130'
  const fuel=h=>army().dumps[h].fuel
  advance(g,'convoys',1)
  dispatch(g,'dispatch-1-front')
  advance(g,'logistics',1)
  assert.equal(fuel(source),224)
  assert.equal(g.state.convoys.sailing.find(x=>x.lane===3).cargo.fuel,5016)
  advance(g,'convoy',1)
  assert.equal(fuel(source),224+5016)
  assert.deepEqual([batch('T32').hex,batch('T32').count,batch('T42').hex,batch('T42').count],
    [source,34,relay,17])
  assert.equal(fuel(relay),31)
  dispatch(g,'plot-T32','set-count-1','set-count-2','cargo-fuel','direct-route','send-'+relay)
  const first=army().trucks.find(x=>x.hex===relay&&x.count===2&&x.moved)
  assert.deepEqual([batch('T32').count,first.drive,first.cp,first.cargo.fuel],[32,1.5,5.5,0])
  assert.deepEqual([fuel(source),fuel(relay),army().received[relay].fuel],[5000,271,240])

  dispatch(g,'truck-well-T42')
  const quote=game=>{
    dispatch(game,'plot-T42','set-count-1','set-count-2','cargo-fuel','retain-load','direct-route')
    return view(game).support.commands.find(x=>x.id==='send-'+front)
  }
  // The fast branch has water and unused carrying capacity, but only
  // the 31 fuel already at A4829 can be reloaded during this segment.
  const early=reopen(t,g.save())
  assert.equal(quote(early).title,'To A4130 · 31 fuel')
  dispatch(early,'send-'+front)
  assert.equal(early.state.logistics.axis.dumps[relay].fuel,240)

  advance(g,'convoy',2)
  assert.equal(army().received?.[relay],undefined)
  assert.equal(quote(g).title,'To A4130 · 240 fuel')
  dispatch(g,'send-'+front)
  const aboard=()=>army().trucks.find(x=>x.hex===front&&x.staged)
  assert.notEqual(aboard().id,first.id)
  assert.deepEqual([batch('T42').count,fuel(relay),aboard().drive,aboard().cp,aboard().bp],[15,31,8,10,12])
  roundTrip(g)
  advance(g,'logistics',3)
  const recipient='unit:it:soluch-garrison-arty-regt'
  assert.equal(view(g).pieces[recipient].location.hex,front)
  const balance=()=>[army().units[recipient].fuel,aboard().cargo.fuel,fuel(front)]
  assert.deepEqual(balance(),[34,240,31])
  dispatch(g,'fill-fuel-'+front)
  assert.deepEqual(balance(),[36,238,31])
  roundTrip(g)
})
