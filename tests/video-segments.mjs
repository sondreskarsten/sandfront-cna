import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,LandOrders} from '../land-runtime.mjs'
import {campaign,issue,reopen,roundTrip,view} from './video-tools.mjs'

const end={campaign:'end'}
const commands=g=>view(g).support.commands.map(c=>c.id)
const seen=g=>[g.current?.phase,g.current?.side,g.current?.turn,g.current?.stage]
function step(g){
  const v=view(g)
  return issue(g,v.to_act,v.support?end:v.clock.phase==='initiative-declaration'
    ?{'declare-initiative':{player_a:'axis'}}:'pass')
}
function until(g,phase){
  for(let i=0;i<32;i++){
    if(g.current?.phase===phase)return
    step(g)
  }
  assert.fail('No '+phase+' window')
}
function refused(g,side,id){
  const before=g.save()
  assert.ok(!commands(g).includes(id))
  const result=JSON.parse(g.apply(side,JSON.stringify({campaign:id})))
  assert.equal(result.illegal?.case,'48.0')
  assert.ok(g.save()===before)
}

test('1:39:22 | both arrivals precede the two-turn Axis production order',t=>{
  // Only the opening CW booking refers to the previous week. No edits to the deployment or clock.
  const g=campaign(t,'the-long-retreat',7n)
  assert.deepEqual(seen(g),['production','cw',101,1])
  until(g,'arrivals')
  const id='buy-de0-6'
  for(const side of ['axis','cw']){
    assert.deepEqual(seen(g),['arrivals',side,102,1])
    refused(g,side,id)
    step(g)
  }
  assert.deepEqual(seen(g),['production','axis',102,1])
  assert.ok(commands(g).includes(id))
  assert.deepEqual(g.state.production.axis.incoming,[])
  issue(g,'axis',{campaign:id})
  const order={id:'de0',n:6,due:104,lane:2,stage:1}
  assert.deepEqual(g.state.production.axis.incoming,[order])
  const next=reopen(t,g.save())
  step(next)
  assert.deepEqual(seen(next),['production','cw',102,1])
  assert.deepEqual(next.state.production.axis.incoming,[order])
  roundTrip(next)
})

function nextStage(g){
  for(let i=0;i<90;i++){
    const v=view(g),side=v.to_act
    if(v.support?.phase==='training')return
    if(v.support||v.clock.phase==='initiative-declaration'){
      step(g)
      continue
    }
    if(JSON.parse(g.apply(side,'"pass"')).ok)continue
    if(!v.pending&&v.clock.phase==='movement-combat'&&JSON.parse(g.apply(side,'"end-segment"')).ok)continue
    issue(g,side,LandOrders.candidates(g,v)[0].order)
  }
  assert.fail('No next stage')
}

test('3:01:12, 5:19:41 | a Cairo workshop and a lesson complete before the next orders',t=>{
  // Unedited campaign opening. The HQ marked for engineering builds.
  // A different battalion teaches 2/3 Australian at that same hex.
  let g=campaign(t)
  const hex='E1730', builder='unit:cw:6-aus-hq', pupil='unit:cw:2-3-aus'
  const later={campaign:'later'}
  const project=kind=>'facility.'+kind+'.'+hex
  const stock=()=>g.state.logistics.cw
  const school=()=>g.state.training.roster?.[pupil]
  // The five Cairo fields now participate in the initial distribution.
  // Isolate the workshop return from the stores already in this dump.
  const initial=structuredClone(stock().dumps[hex])
  assert.deepEqual(initial,{ammo:7,fuel:8,stores:1,water:0})
  until(g,'training')
  for(const stage of [1,2,3]){
    assert.deepEqual(seen(g),['training','cw',1,stage])
    assert.deepEqual(stock().siteProjects??[],[])
    assert.deepEqual(stock().temporarySites??[],stage===2?[hex]:[])
    assert.equal(view(g).repair_sites?.cw?.[hex],stage===2?'temporary':undefined)
    if(stage===3)assert.deepEqual(stock().dumps[hex],{...initial,fuel:initial.fuel+25,stores:initial.stores+120})
    assert.deepEqual(school(),stage===1?undefined:{completed:stage-1})
    // The default opens training first. Defer the choice, then defer harbour
    // so that school follows the two sides' engineering orders directly.
    issue(g,'cw',later)
    until(g,'works')
    assert.deepEqual(seen(g),['works','axis',1,stage])
    step(g)
    assert.deepEqual(seen(g),['works','cw',1,stage])
    const kind=stage===2?'dismantle':'build'
    assert.ok(commands(g).includes(project(kind)))
    if(stage===3){
      assert.deepEqual(stock().removedSites,[hex])
      roundTrip(g)
      break
    }
    issue(g,'cw',{campaign:project(kind)})
    assert.deepEqual(stock().siteProjects,[{hex,builder,kind,left:1}])
    assert.equal(view(g).repair_sites?.cw?.[hex],undefined)
    refused(g,'cw',project(kind))
    g=reopen(t,g.save())
    step(g)
    assert.deepEqual(seen(g),['harbour','cw',1,stage])
    issue(g,'cw',later)
    assert.deepEqual(seen(g),['training','cw',1,stage])
    issue(g,'cw',{campaign:'study-'+pupil})
    assert.deepEqual(school(),{completed:stage-1,stage,teacher:'unit:cw:1-ches',hex})
    step(g)
    nextStage(g)
  }
})

test('3:01:44 | one or three unfinished road hexes per stage according to the crew',t=>{
  // Controlled comparison. Move three Italian units to an unbuilt road on the
  // opening map and bring the 288 Pioneer Company forward from The Last Chance.
  const company='unit:de:288-pi-coy',hq='unit:it:1st-libyan-infantry-hq'
  const battalion='unit:it:201st-engineer-bn',foot='unit:it:viii-libyan-bn'
  const hex='B5524',three=[hex,'B5523','B5525']
  const opening=campaign(t)
  until(opening,'works')
  assert.deepEqual(seen(opening),['works','axis',1,1])
  const s=JSON.parse(opening.save())
  const late=Game.newGame('the-last-chance',7n)
  try{
    LandOrders.deploy(late)
    s.pieces[company]=JSON.parse(late.save()).pieces[company]
  }finally{late.free()}
  for(const id of [company,hq,battalion,foot]){
    s.pieces[id].location={hex}
    delete s.pieces[id].attached_to
  }
  const budget={stores:6,water:30,ammo:0,fuel:0}
  s.sandfront.logistics.axis.dumps[hex]=budget
  const saved=JSON.stringify(s),order=(crew,sites)=>['road-build',...crew,...sites].join('.')
  for(const crew of [[company],[hq],[foot],[company,foot],[hq,foot],[battalion]]){
    const g=reopen(t,saved),v=view(g)
    assert.equal(v.weather,'hot')
    assert.equal(v.pieces[company].equivalent,'company')
    assert.equal(v.pieces[battalion].equivalent,'battalion')
    assert.equal(v.pieces[hq].engineer,true)
    assert.ok(!v.pieces[foot].engineer)
    const quick=crew.length===2||crew[0]===battalion
    if(!quick)refused(g,'axis',order(crew,three))
    const sites=quick?three:[hex]
    issue(g,'axis',{campaign:order(crew,sites)})
    assert.deepEqual(g.state.works,[{side:'axis',hex,kind:'road-build',sites,builders:crew,left:1}])
    assert.deepEqual(g.state.logistics.axis.dumps[hex],{
      ...budget,stores:6-2*sites.length,water:30-10*sites.length
    })
    if(crew[0]!==battalion)continue
    const next=reopen(t,g.save())
    nextStage(next)
    assert.deepEqual(seen(next),['training','cw',1,2])
    assert.deepEqual(next.state.works,[])
    const roads=view(next).built_hexsides.roads
    assert.deepEqual(roads.filter(edge=>edge.includes(hex)),[['B5523',hex],[hex,'B5525']])
    roundTrip(next)
  }
})
