import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import {Game,LandOrders} from '../land-runtime.mjs'
import {campaign,issue,reopen,roundTrip,view} from './video-tools.mjs'

const table=name=>JSON.parse(readFileSync(new URL('../vendor/cna/data/tables/'+name+'.json',import.meta.url)))

function advance(g,stop){
  for(let i=0;i<40;i++){
    const v=view(g)
    if(!v.support&&stop(v))return v
    const order=v.support?{campaign:'end'}:v.clock.phase==='initiative-declaration'
      ?{'declare-initiative':{player_a:'cw'}}:'pass'
    issue(g,v.to_act,order)
  }
  assert.fail('Arrival window missing')
}

// Change only the date at organisation. Let the original Combined game
// perform arrivals on that date without fabricating earlier land events.
function calendar(t){
  const opening=campaign(t)
  advance(opening,v=>v.clock.phase==='organisation')
  const saved=JSON.parse(opening.save())
  return (game_turn,stage)=>{
    const s=structuredClone(saved)
    Object.assign(s.clock,{game_turn,stage})
    const g=reopen(t,JSON.stringify(s))
    // GT1 skips station orders. The first movement still shows the fleet.
    const v=advance(g,v=>v.clock.phase==='cw-fleet'||v.clock.segment==='movement')
    assert.deepEqual([v.clock.game_turn,v.clock.stage],[game_turn,stage])
    return [g,v]
  }
}

test('3:08:30 | separate Axis and Commonwealth schedules for arrivals and withdrawals',t=>{
  const {rows,unplaced,through}=table('reinforcement-schedule')
  assert.equal(through,111)
  const totals=(list,side)=>['arrives','withdraws'].map(kind=>list.filter(x=>x.side===side&&x.kind===kind).length)
  assert.deepEqual(totals(rows,'cw'),[133,33])
  assert.deepEqual(totals(rows,'axis'),[113,0])
  assert.deepEqual(totals(unplaced,'cw'),[1,0])
  assert.deepEqual(totals(unplaced,'axis'),[6,0])
  const window=calendar(t)
  for(const [turn,stage,id,location] of [
    [1,3,'unit:cw:polish-hq',{hex:'E1730'}],
    [9,2,'unit:it:xxv-corps-artillery-regt',{box:'tripoli'}]
  ]){
    const first=rows.find(x=>x.side===(turn===1?'cw':'axis')&&x.kind==='arrives')
    assert.deepEqual([first.game_turn,first.opstage,first.units],[turn,stage,[id]])
    const [early]=window(turn,stage-1)
    assert.equal(JSON.parse(early.save()).pieces[id],undefined)
    const [due]=window(turn,stage)
    assert.deepEqual(JSON.parse(due.save()).pieces[id].location,location)
    roundTrip(due)
  }
})

test('3:40:05 | all nineteen warships enter at their printed gun and AA strengths',t=>{
  const {rows,default_port}=table('cw-fleet-schedule')
  assert.equal(default_port,'alexandria')
  const window=calendar(t)
  for(const [turn,stage,count] of [[1,1,11],[8,2,11],[8,3,16],[32,3,16],[33,1,19]]){
    const [g,v]=window(turn,stage)
    const present=rows.filter(({arrival:a})=>a.turn<turn||a.turn===turn&&a.stage<=stage)
    assert.equal(present.length,count)
    const observed=Object.fromEntries(present.map(r=>['ship:cw:'+r.ship,{guns:r.gun_rating,aa:r.aa_rating}]))
    assert.deepEqual(v.fleet,observed)
    for(const [id,{guns}] of Object.entries(observed)){
      assert.deepEqual(v.pieces[id].location,{port:default_port})
      if(turn>1)assert.equal(v.station_options.guns[id],guns)
    }
    if(count===19){
      assert.deepEqual(Object.values(v.fleet).reduce(([g,a],s)=>[g+s.guns,a+s.aa],[0,0]),[47,101])
      roundTrip(g)
    }
  }
})

test('1:08:47 | opening aircraft totals vary by scenario and side',()=>{
  // All aircraft on the roster, including off-map and unavailable machines.
  // The final column counts rated pilots only. An unrated crew is implicit.
  // The estimate in the walkthrough is not a minimum or a capacity rule.
  const openings=[
    ['grazianis-offensive', [36,394,127,28],[19,174,130,24]],
    ['rommels-arrival',     [31,325,245,30],[11,113,113,11]],
    ['operation-crusader',  [38,431,281,40],[51,702,530,51]],
    ['the-last-chance',     [62,747,457,77],[56,925,887,70]],
    ['the-long-retreat',    [62,747,457,77],[56,925,887,70]]
  ]
  for(const [scenario,axis,cw] of openings){
    const g=Game.combinedGame(scenario,7n)
    try{
      LandOrders.deploy(g)
      for(const [side,expected] of [['axis',axis],['cw',cw]]){
        const {squadrons:units,bases,waiting}=g.state.air[side]
        assert.equal(waiting.length,0)
        if(side==='cw'){
          for(const h of ['E1730','E1829','E1830','E1930','E1931']){
            assert.deepEqual([bases[h].maximum,bases[h].capacity,bases[h].water],[6,6,false])
          }
          const crusader=scenario==='operation-crusader'
          for(const h of ['Abu Seier','Fayid'])assert.equal(bases[h].capacity,crusader?1:9)
          for(const h of ['Ismailia','Deversoir'])assert.equal(bases[h]?.capacity,crusader?undefined:9)
          if(crusader){
            assert.equal(bases.Ethiopia,undefined)
            assert.deepEqual([bases['Port Said'].capacity,bases['Port Said'].water],[3,true])
            assert.equal(bases.Kabrit.capacity,9)
            const cairo=units.filter(q=>q.base==='E1730')
            assert.deepEqual(cairo.map(q=>[q.model,q.qty,q.ready]),[[33,16,16],[33,4,0],[37,16,12],[37,16,0]])
            assert.ok(cairo.every(q=>q.crew&&view(g).pieces[q.crew].location.hex===q.base))
            roundTrip(g)
          }
        }
        const sum=f=>units.reduce((n,q)=>n+f(q),0)
        assert.deepEqual([units.length,sum(q=>q.qty),sum(q=>q.ready),sum(q=>q.pilots.length)],expected,scenario+' '+side)
        assert.ok(units.every(q=>q.ready<=q.qty))
      }
    }finally{g.free()}
  }
})
