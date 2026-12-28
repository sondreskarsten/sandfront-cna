import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {LandOrders} from '../land-runtime.mjs'
import {campaign,issue,reopen,view} from './video-tools.mjs'

// Actual opening with no counter, supply or dice edits.
const hq='unit:it:trivioli-2nd-regt-hq', tank='unit:it:xxl-tank-bn'
const priority={'set-loss-order':{piece:tank,weapons:['CV33']}}
const move=path=>({move:{pieces:[hq],path}})
const routes=g=>JSON.parse(g.reachable('axis',JSON.stringify([hq]),'move'))
const price=g=>routes(g).ok.find(r=>r.hex==='C4021')
const quote=(g,order)=>JSON.parse(g.preview('axis',JSON.stringify(order)))
const place=(v,id)=>v.pieces[id].location.hex

test('A standing loss order is safe before movement and ends a paused march after a control declaration',t=>{
  const game=campaign(t,'grazianis-offensive',19n),saves={}
  function checkpoint(g,key){
    saves[key]=g.save()
    return reopen(t,saves[key])
  }
  for(let n=0;n<32;n++){
    const v=view(game)
    if(!v.pending&&!v.support&&v.clock.segment==='movement')break
    const order=v.support?{campaign:'end'}:v.clock.phase==='initiative-declaration'
      ?{'declare-initiative':{player_a:'axis'}}:'pass'
    issue(game,v.to_act,order)
  }
  const ready=checkpoint(game,'ready'),start=view(ready)
  assert.deepEqual([start.to_act,start.clock.game_turn,start.clock.stage,start.clock.segment],['axis',1,1,'movement'])
  assert.equal(place(start,hq),'C4321')
  assert.equal(start.paused,undefined)
  assert.deepEqual(start.pieces[tank].weapons,[{weapon:'CV33',points:9}])
  // On a copy, set and clear a priority without movement or breakdown.
  const normal=issue(ready,'axis',priority)
  assert.deepEqual(normal,[{'loss-order-set':priority['set-loss-order']}])
  assert.deepEqual(view(ready).pieces[tank].loss_order,['CV33'])
  assert.deepEqual(view(ready).moved,[])
  issue(ready,'axis',{'set-loss-order':{piece:tank,weapons:[]}})
  assert.equal(view(ready).pieces[tank].loss_order,undefined)

  const first=price(game)
  assert.deepEqual([first.cp,first.fuel,first.may_be_interrupted],[5.5,56,true])
  const advance=issue(game,'axis',move(first.path))
  assert.equal(advance.reduce((n,e)=>n+(e.moved?.cost||0),0),5)
  assert.ok(advance.some(e=>e.campaign?.includes('28 fuel for 5 movement CP')))
  const stop=advance.find(e=>e['move-interrupted'])['move-interrupted']
  assert.deepEqual([stop.at,stop.before,stop.declare],['C4020','C4021',['C3922']])

  const interrupted=checkpoint(game,'interruption'),waiting=view(interrupted)
  assert.equal(waiting.to_act,'cw')
  assert.equal(waiting.pending['declare-zoc'].at_start,false)
  const response=LandOrders.candidates(interrupted,waiting)[0].order
  assert.deepEqual(response,{'declare-zoc':{exerting:['C3922']}})
  issue(interrupted,'cw',response)

  const answered=checkpoint(interrupted,'answered'),v=view(answered)
  assert.equal(v.to_act,'axis')
  assert.equal(v.pending,null)
  assert.deepEqual(v.paused,{pieces:stop.pieces,start:'C4321'})
  assert.equal(v.paused.pieces.length,4)
  assert.ok(v.paused.pieces.every(id=>place(v,id)==='C4020'&&v.moved.includes(id)))
  // Selecting a whole hex here would include another formation.
  assert.equal(Object.values(v.pieces).filter(p=>p.location?.hex==='C4020').length,16)
  const next=price(answered)
  assert.deepEqual([next.path,next.cp,next.fuel,next.ends_in_zoc,next.may_be_interrupted],[['C4021'],0.5,28,true,false])

  // Counterfactual only. The preview deliberately conceals the outcome.
  const stopped=reopen(t,saves.answered)
  assert.equal(quote(stopped,priority).hidden,'dice')
  const events=issue(stopped,'axis',priority)
  const breakdown=events.flatMap(e=>e['broke-down']?[e['broke-down']]:[])
  assert.deepEqual(breakdown.map(b=>[b.weapon,b.percent,b.reading,b.points]),[
    ['CV33',25,54,3],['CV33',25,54,2],['CV33',25,54,2]
  ])
  assert.equal(view(stopped).paused,undefined)
  assert.equal(place(view(stopped),hq),'C4020')
  assert.deepEqual(events.at(-1),{'loss-order-set':priority['set-loss-order']})

  // Resume only the original headquarters and its attached battalions.
  const onward=move(next.path)
  assert.ok(quote(answered,onward).ok)
  const accepted=issue(answered,'axis',onward)
  assert.deepEqual(accepted.find(e=>e.moved).moved,{from:'C4020',to:'C4021',pieces:stop.pieces,cost:0.5})
  assert.ok(accepted.some(e=>e.campaign?.includes('28 fuel for 0.5 movement CP')))
  assert.ok(accepted.some(e=>e['reaction-offered']))
  const decline=LandOrders.candidates(answered,view(answered))[0].order
  assert.equal(decline,'pass')
  issue(answered,'cw',decline)
  const closed=checkpoint(answered,'closed'),returned=view(closed)
  assert.equal(returned.to_act,'axis')
  assert.equal(returned.pending,null)
  assert.equal(place(returned,hq),'C4021')
  assert.ok(returned.paused?.pieces.includes(hq))
  assert.equal(routes(closed).illegal?.case,'10.2x')

  const dir=process.env.SANDFRONT_HANDOFF_SAVES
  if(dir){
    mkdirSync(dir,{recursive:true})
    for(const [name,json] of Object.entries(saves))writeFileSync(join(dir,name+'.json'),json)
  }
})
