import {test} from 'node:test'
import assert from 'node:assert/strict'
import {campaign,issue,reopen,roundTrip,view} from './video-tools.mjs'

const production=g=>g.state.queue.filter(w=>w.phase==='production').map(w=>[w.turn,w.side])
const control=(g,key)=>issue(g,view(g).to_act,{campaign:key})
const options=g=>view(g).support.commands.map(o=>o.id)
const at=g=>[g.current?.phase,g.current?.turn,g.current?.stage,g.current?.side]
const due=g=>g.state.production.axis.incoming
const landed=g=>g.state.production.axis.stocks.filter(s=>s.id==='de0')
const refuse=(g,key)=>{
  const before=g.save()
  const r=JSON.parse(g.apply('axis',JSON.stringify({campaign:key})))
  assert.equal(r.illegal?.case,'48.0',JSON.stringify({key,r}))
  assert.ok(g.save()===before)
}

test('§61 and §63 | keep the two later Axis bookings and the Commonwealth advance booking distinct',t=>{
  const early=campaign(t,'rommels-arrival')
  assert.deepEqual(production(early),[[25,'axis'],[26,'axis']])
  assert.deepEqual(at(early),['production',25,3,'axis'])
  control(early,'buy-it16-5')
  assert.deepEqual(due(early).map(r=>[r.id,r.n,r.due]),[['it16',5,27]])
  control(early,'end')
  assert.deepEqual(at(early),['production',26,3,'axis'])
  roundTrip(early)

  const late=campaign(t,'the-long-retreat')
  // Turn 102 is planned in its first arrival phase, after the convoys (5.2, 20.63).
  assert.deepEqual(production(late),[[101,'cw']])
  for(const chart of [101,102]){
    for(let i=0;i<40&&!(late.current?.side==='cw'&&late.current.phase==='production');i++){
      if(late.current)control(late,'end')
      else if(view(late).clock.phase==='initiative-declaration')issue(late,view(late).to_act,{'declare-initiative':{player_a:'axis'}})
      else issue(late,view(late).to_act,'pass')
    }
    assert.deepEqual(at(late),['production',chart,1,'cw'])
    control(late,'buy-cw0-2')
    const rows=late.state.production.cw.incoming.filter(r=>r.id==='cw0'&&r.due===chart+4)
    assert.equal(rows.reduce((n,r)=>n+r.n,0),2)
    control(late,'end')
  }
  roundTrip(late)
})

function playToArrival(g){
  for(let i=0;i<24;i++){
    const v=view(g)
    if(v.support?.phase==='arrivals'){
      assert.equal(v.to_act,'axis')
      assert.equal(v.clock.game_turn,57)
      assert.equal(v.clock.stage,3)
      return
    }
    assert.deepEqual(landed(g),[],'Landed before the first arrival window')
    if(v.support)control(g,'end')
    else if(v.clock.phase==='initiative-declaration')
      issue(g,v.to_act,{'declare-initiative':{player_a:'axis'}})
    else issue(g,v.to_act,'pass')
  }
  assert.fail('No first arrival window in Crusader')
}

test('§62.47 | the remaining November stage accepts a pre-play order without opening a current convoy',t=>{
  const g=campaign(t,'operation-crusader')
  assert.deepEqual(production(g),[[55,'axis'],[56,'axis'],[57,'axis']])
  assert.deepEqual(at(g),['production',55,3,'axis'])
  assert.deepEqual(due(g),[])
  const empty=reopen(t,g.save())
  control(empty,'end')
  assert.deepEqual(at(empty),['production',56,3,'axis'])
  control(empty,'buy-de0-5')
  assert.equal(due(empty)[0].due,58)
  playToArrival(empty)
  assert.deepEqual(landed(empty),[])
  assert.deepEqual(empty.state.convoys.scheduled[58].orders,[{lane:2,stage:1,cargo:{de0:5}}])
  roundTrip(empty)

  assert.ok(options(g).includes('buy-de0-5'))
  assert.ok(!options(g).includes('destination'))
  refuse(g,'destination')
  refuse(g,'port-2-1')
  refuse(g,'port-2-2')
  control(g,'buy-de0-5')
  assert.deepEqual(due(g),[{id:'de0',n:5,due:57,hex:'Tripoli',stage:3}])
  roundTrip(g)
  control(g,'end')
  assert.deepEqual(at(g),['production',56,3,'axis'])
  control(g,'end')
  assert.deepEqual(at(g),['production',57,3,'axis'])
  control(g,'end')
  assert.deepEqual(at(g),['convoys',57,3,'axis'])
  assert.deepEqual(Object.keys(g.state.convoys.scheduled),['58'])
  assert.deepEqual(due(g),[{id:'de0',n:5,due:57,hex:'Tripoli',stage:3}])
  assert.deepEqual(g.state.convoys.sailing,[])
  assert.ok(!options(g).some(id=>id.startsWith('dispatch-57-')))
  assert.deepEqual(g.state.convoys.scheduled[58].orders,[])
  roundTrip(g)
  playToArrival(g)
  assert.deepEqual(due(g),[])
  assert.deepEqual(landed(g).map(s=>[s.n,s.hex]),[[5,'Tripoli']])
  control(g,'end')
  assert.deepEqual(landed(g).map(s=>[s.n,s.hex]),[[5,'Tripoli']])
  roundTrip(g)
})
