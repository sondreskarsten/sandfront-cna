import assert from 'node:assert/strict'
import {test} from 'node:test'
import {LandOrders} from '../land-runtime.mjs'
import {campaign,issue,reopen,roundTrip,view} from './video-tools.mjs'

const piece='unit:cw:sas',ship='ship:cw:valiant',hex='C4903'
const station={station:{ship,hex}},board={embark:{piece,ship}}
const fleet=v=>!v.support&&v.clock.phase==='cw-fleet'
const movement=v=>!v.support&&v.clock.segment==='movement'&&v.to_act==='cw'

function advance(g,stop){
  for(let i=0;i<100;i++){
    const v=view(g)
    if(stop(v))return v
    if(v.support)issue(g,v.to_act,{campaign:'end'})
    else if(v.clock.phase==='initiative-declaration')issue(g,v.to_act,{'declare-initiative':{player_a:'cw'}})
    else {
      const answer=JSON.parse(g.apply(v.to_act,JSON.stringify('pass')))
      if(answer.ok)continue
      const choices=LandOrders.candidates(g,v)
      const pick=choices.find(o=>['hold','decline','end','pass'].includes(o.id))??choices[0]
      assert.ok(pick,JSON.stringify([v.clock,answer.illegal]))
      issue(g,v.to_act,pick.order)
    }
  }
  assert.fail('Did not reach the next required decision')
}

test('6:49:14 | the SAS arrives in Cairo, marches to Alexandria and boards Valiant',t=>{
  // Controlled date only. Keep the original campaign board, active player,
  // placements and dice. No unit or cargo is inserted by hand.
  const opening=campaign(t)
  advance(opening,v=>!v.support&&v.clock.phase==='organisation')
  const save=JSON.parse(opening.save())
  Object.assign(save.clock,{game_turn:47,stage:2})
  const g=reopen(t,JSON.stringify(save))
  const arrival=advance(g,fleet).pieces[piece]
  assert.deepEqual([arrival.location.hex,arrival.equivalent,arrival.toe],['E1730','battalion',4])

  // A ship off the coast cannot board this unit while it is still in Cairo.
  const early=reopen(t,g.save())
  issue(early,'cw',station)
  const before=early.save()
  assert.equal(JSON.parse(early.apply('cw',JSON.stringify(board))).illegal.case,'30.36')
  assert.ok(early.save()===before)

  advance(g,movement)
  const route=JSON.parse(g.reachable('cw',JSON.stringify([piece]),'move')).ok.find(r=>r.hex==='E3613')
  assert.deepEqual([route.cp,route.dp,route.fuel],[15.5,0,0])
  const steps=issue(g,'cw',{move:{pieces:[piece],path:route.path,assault:false}})
  assert.equal(steps.reduce((n,e)=>n+(e.moved?.cost??0),0),15.5)
  const next=advance(g,fleet)
  assert.deepEqual([next.clock.game_turn,next.clock.stage,next.pieces[piece].location.hex],[47,3,'E3613'])
  issue(g,'cw',station)
  assert.ok(view(g).station_options.boardings.some(([p,s])=>p===piece&&s===ship))
  assert.deepEqual(issue(g,'cw',board),[{embarked:{piece,ship}}])
  roundTrip(g)

  const raid=piece+'.land.'+hex
  const order=advance(g,movement).raids.find(o=>o.id===raid)
  assert.match(order.detail,/10 CP/)
  issue(g,'cw',{raid})
  const unit=view(g).pieces[piece],record=JSON.parse(g.save()).theatre
  assert.deepEqual([unit.location.hex,unit.cp_spent,record.landings[piece]],[hex,10,[47,3]])
  assert.equal(record.aboard?.[piece],undefined)
  assert.ok(!view(g).raids.some(o=>o.id===raid))
  roundTrip(g)

  // Apply the actual landing record at an isolated water desk. There is
  // no dump, well, truck or pipeline. The supply lasts across the turn.
  const L=globalThis.SandLogistics
  const c={turn:47,side:'cw',stage:3,group:1,scenario:'campaign-game',phase:'logistics',
    view:{weather:'normal',pieces:{[piece]:unit},campaign_landings:record.landings},
    roll:()=>2,effect:()=>{},emit:()=>{}}
  c.logistics=L.create(c)
  for(const side of ['axis','cw'])Object.assign(c.logistics[side],{trucks:[],dumps:{},dummies:[],pipe:{}})
  for(const [turn,stage,dry] of [[47,3,0],[48,1,0],[48,2,0],[48,3,1]]){
    Object.assign(c,{turn,stage})
    L.begin(c)
    L.finish(c)
    assert.equal(c.logistics.cw.units[piece].dry,dry)
    assert.equal(L.restrictions(c,[piece]).noAssault,!!dry)
  }
})
