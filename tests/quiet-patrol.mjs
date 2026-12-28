// Phase L has a separate land decision window. Even if every legal route
// fails the fuel check, the side can still make orders absent from the
// recommended list. Run with node --test tests/quiet-patrol.mjs on Node 24.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdirSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {Game, LandOrders} from '../land-runtime.mjs'
import {emptyFieldOrder} from '../land/src/local-command.ts'
import {issue, reopen, roundTrip, view} from './video-tools.mjs'

function lastPatrol(t){
  const game=Game.combinedWithReadings('operation-crusader',5n,true,{})
  t.after(()=>game.free())
  LandOrders.deploy(game)
  let v=view(game)
  for(let i=0;i<45 && (v.support||!v.player_a);i++){
    issue(game,v.to_act,v.support?{campaign:'end'}:{'declare-initiative':{player_a:'cw'}})
    v=view(game)
  }
  assert.equal(v.clock.phase,'organisation')
  assert.equal(v.player_a,'cw')
  assert.ok(!v.pending&&!v.support)
  // A controlled clock jump, like the recall and turn-boundary probes.
  const s=JSON.parse(game.save())
  Object.assign(s.clock,{phase:'patrol',half:'B',segment:null})
  return s
}

test('A patrol with no affordable routes still has legal land orders before turn end',t=>{
  const s=lastPatrol(t)
  const supplied=reopen(t,JSON.stringify(s))
  assert.equal(view(supplied).patrol_options.length,6)
  const stock=s.sandfront.logistics
  stock.axis=JSON.parse(JSON.stringify(stock.axis,(k,v)=>k==='fuel'&&typeof v==='number'?0:v))
  const game=reopen(t,JSON.stringify(s))
  const v=view(game), before=game.save(), native=JSON.parse(game.raw.view())
  assert.equal(v.to_act,'axis')
  assert.ok(!v.pending&&!v.support)
  assert.equal(native.patrol_options.length,10)
  assert.deepEqual(v.patrol_options,[])
  let routes=0
  for(const {piece,targets} of native.patrol_options){
    for(const target of targets){
      const request=JSON.stringify({patrol:{sources:[[piece,1]],target}})
      assert.equal(JSON.parse(game.preview('axis',request)).illegal?.case,'16.16')
      routes++
    }
  }
  assert.equal(routes,23)
  assert.ok(game.save()===before)
  // The bot still recommends Pass. This is not proof that the player is done.
  assert.equal(LandOrders.brief(game).recommended,'pass')
  assert.equal(emptyFieldOrder(v,null),null)

  const piece='unit:de:33-pzjg-bn', hex='C4613'
  assert.equal(v.pieces[piece].location.hex,hex)
  // Probe the native phase constraints directly, before stock availability.
  for(const [order,rule] of [
    [{'tow-tripoli':{weapon:'M13/40',stage:0,points:1}},'21.6x'],
    [{'repair-tripoli':{weapon:'M13/40'}},'22.31'],
    [{'shift-parent':{piece,to:null}},'19.2x'],
    [{build:{item:'dummy-minefield',hex,builders:[piece]}},'24.11'],
    [{'detail-guards':{piece,points:1}},'28.21']
  ]){
    assert.equal(JSON.parse(game.raw.preview('axis',JSON.stringify(order))).illegal?.case,rule)
  }

  // Actual orders on separate states prove that advancing would close choices.
  const options=Object.entries(v.surrender_options)
  assert.equal(options.length,2)
  for(const [hex,destinations] of options){
    const branch=reopen(t,before)
    const to=destinations[0]
    const events=issue(branch,'axis',{surrender:{hex,to,destroy:false}})
    assert.ok(events.some(e=>e['surrender-accepted']?.hex===hex))
    assert.ok(events.some(e=>e.eliminated))
  }
  const weapons=['5cm','3.7cm']
  const lossOrder={'set-loss-order':{piece,weapons}}
  const chosen=reopen(t,before)
  issue(chosen,'axis',lossOrder)
  issue(chosen,'axis','pass')
  assert.deepEqual(JSON.parse(chosen.save()).pieces[piece].loss_order,weapons)
  roundTrip(chosen)
  issue(game,'axis','pass')
  assert.equal(view(game).clock.game_turn,58)
  if(process.env.QUIET_PATROL_SAVES){
    const dir=process.env.QUIET_PATROL_SAVES
    mkdirSync(dir,{recursive:true})
    for(const [name,save] of [['available',supplied.save()],['empty',before],['finished',game.save()]]){
      writeFileSync(join(dir,name+'.json'),save)
    }
  }
  assert.notDeepEqual(JSON.parse(game.save()).pieces[piece].loss_order,weapons)
  assert.ok(JSON.parse(game.apply('axis',JSON.stringify(lossOrder))).illegal)
})
