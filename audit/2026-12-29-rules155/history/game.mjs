import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import {fileURLToPath} from 'node:url'
import {Game,LandOrders} from '../../../land-runtime.mjs'
import {issue,view,roundTrip} from '../../../tests/video-tools.mjs'

// Resolve the inputs on demand. Only counts and test outcomes leave memory.
const f=JSON.parse(execFileSync(process.env.RSCRIPT||'Rscript',[
  '--vanilla',fileURLToPath(new URL('reference.R',import.meta.url)),process.argv[2]
],{encoding:'utf8'}))
const chart=p=>JSON.parse(readFileSync('vendor/cna/data/'+p+'.json','utf8'))
const {orders,roster,locations,checkpoints,strength,front}=f
const at=id=>orders.find(x=>x.id===id)
const actor=ref=>roster.find(x=>x.ref===ref)
const refs=orders.flatMap(o=>o.actors)
const isShip=u=>u.id.startsWith('ship:')
const index=({game_turn,opstage})=>3*(game_turn-1)+opstage
const clock=i=>({game_turn:Math.ceil(i/3),stage:(i-1)%3+1})
const unique=l=>[...new Set(l)]
const histogram=l=>Object.fromEntries(unique(l).map(k=>[k,l.filter(n=>n===k).length]))
const scenario='italian-campaign'
test('All windows, prerequisites, actor links, observation dates and destinations',()=>{
  assert.equal(f.revision,'b57ee7261769b31a1d77d0549f502fcc23e14b4c')

  const {start,end}=chart('scenarios/'+scenario)
  assert.deepEqual([index(start),index(end)],[1,60])
  const calendar=chart('tables/calendar').rows.filter(x=>x.game_turn<=end.game_turn)
  assert.deepEqual(calendar.map(({game_turn:turn,year,month,week})=>({turn,year,month,week})),f.calendar)
  const month=i=>{
    const {year,month}=calendar[clock(i).game_turn-1]
    return year+'-'+String(month).padStart(2,'0')
  }
  assert.deepEqual(orders.map(o=>o.id).sort((a,b)=>a-b),Array.from({length:105},(_,i)=>i+1))
  const early=[],late=[]
  function dependencies(id,path=[]){
    assert.ok(!path.includes(id),'cyclic prerequisite '+[...path,id])
    for(const prereq of at(id).requires){
      assert.ok(at(prereq).start<=at(id).start)
      dependencies(prereq,[...path,id])
    }
  }
  for(const row of orders){
    const {id,date,start,span,grace}=row
    const last=start+span-1
    assert.ok(start>=1&&span>=1&&grace>=0&&last<=60)
    if(last+grace>60)late.push(id)
    if(month(start)!==date.slice(0,7))early.push(id)
    assert.ok(month(start)<=date.slice(0,7)&&date.slice(0,7)<=month(last),'window '+id)
    dependencies(id)
  }
  assert.equal(orders.flatMap(o=>o.requires).length,48)
  assert.deepEqual([checkpoints.length,front.length,strength.length],[31,9,9])
  for(const x of [...checkpoints,...front,...strength])assert.equal(month(x.index),x.date.slice(0,7))
  console.log({earlierMonth:early.length,graceBeyondEnd:late.length})
  assert.deepEqual(histogram(orders.map(x=>x.action)),{move:66,assault:19,surrender:7,barrage:3,bombard:1,weather:9})
  for(const o of orders){
    assert.equal(o.actors.length===0,o.action==='weather')
    assert.equal(o.target===null,o.action==='surrender')
  }
})

test('Place labels, coordinate-only sites, mobile targets and negative occupancy tests stay distinct',()=>{
  const {hexes}=chart('map/hexes'), {places}=chart('map/places')
  assert.equal(locations.length,34)
  assert.equal(locations.filter(x=>x.label).length,20)
  assert.equal(locations.filter(x=>x.explicit).length,24)
  const fixed=orders.filter(x=>x.target&&!actor(x.target))
  const referenced=[...fixed.map(o=>o.target),...[...checkpoints,...front].map(x=>x.hex)]
  assert.deepEqual(unique(referenced).sort(),locations.map(x=>x.hex).sort())
  for(const {hex,label} of locations){
    const t=hexes.find(h=>h.id===hex)
    assert.ok(['clear','rough','gravel','mountain','major-city'].includes(t?.terrain),hex)
    const named=places.filter(p=>p.hex===hex||p.hexes?.includes(hex)).map(p=>p.id)
    if(label)assert.ok(named.includes(label),label)
    else assert.deepEqual(named,[])
  }
  assert.equal(hexes.find(h=>h.id===at(65).target).coastal,true)
  assert.deepEqual(histogram(checkpoints.map(x=>x.holder)),{axis:13,'not axis':17,'not commonwealth':1})
  const moving=orders.filter(x=>actor(x.target))
  assert.equal(moving.length,11)
  for(const o of moving){
    assert.equal(o.action,'assault')
    assert.ok(actor(o.target).id.startsWith('unit:it:'))
    assert.ok(actor(o.target).due<=o.start)
  }
})

test('Each actor links to one Sandfront entry on the correct side no later than the order window',()=>{
  const land=['it','cw'].flatMap(n=>chart('oa/'+n).formations.flatMap(f=>f.units))
  const fleet=chart('tables/cw-fleet-schedule').rows
  assert.deepEqual([refs.length,unique(refs).length,roster.length],[215,65,68])
  assert.equal(unique(roster.map(u=>u.id)).length,roster.length)
  assert.deepEqual(unique([...refs,...strength.flatMap(x=>x.actors)]).sort(),roster.map(x=>x.ref).sort())
  for(const u of roster){
    if(isShip(u)){
      const ships=fleet.filter(s=>'ship:cw:'+s.ship===u.id)
      assert.equal(ships.length,1)
      const {turn,stage}=ships[0].arrival
      assert.equal(3*(turn-1)+stage,u.due)
    }else{
      const rows=land.filter(x=>x.id===u.id)
      assert.equal(rows.length,1)
      assert.equal(rows[0].arrives==='deployed'?0:index(rows[0].arrives),u.due,u.id)
    }
  }
  const linked=unique(refs).map(actor)
  assert.deepEqual(histogram(linked.map(u=>isShip(u)?'fleet':u.due?'arrival':'start')),{start:33,arrival:30,fleet:2})
  for(const o of [...orders,...strength])for(const ref of o.actors){
    const u=actor(ref)
    assert.equal(u.id.split(':')[1],o.seat==='axis'?'it':'cw')
    assert.equal(isShip(u),o.action==='bombard')
    assert.ok(u.due<=(o.start??o.index),u.id)
  }
})

test('Both initiative holders can follow or depart from each historical choice',()=>{
  const game=Game.landWithSupplyFuel(scenario,7n)
  LandOrders.deploy(game)
  const state=JSON.parse(game.save())
  game.free()
  assert.equal(f.initiative.length,12)
  for(const {turn,stage,owner,chosen,i} of f.initiative){
    Object.assign(state.clock,{game_turn:turn,stage})
    state.initiative=owner
    const other=side=>side==='cw'?'axis':'cw'
    if(!i)assert.equal(chosen,owner)
    for(const player_a of [chosen,other(chosen)]){
      const g=Game.load(JSON.stringify(state))
      try{
        const order={'declare-initiative':{player_a}}
        assert.equal(view(g).to_act,owner)
        assert.ok(LandOrders.candidates(g,view(g)).some(c=>c.order['declare-initiative']?.player_a===player_a))
        const before=g.save()
        assert.ok(JSON.parse(g.apply(other(owner),JSON.stringify(order))).illegal)
        assert.ok(before===g.save())
        issue(g,owner,order)
        assert.equal(view(g).player_a,player_a)
        const after=g.save()
        assert.ok(JSON.parse(g.apply(owner,JSON.stringify(order))).illegal)
        assert.ok(after===g.save())
        roundTrip(g)
      }finally{g.free()}
    }
  }
})

test('Two new route sites test potential control, distinct from declared control',()=>{
  const game=Game.combinedWithOpening(scenario,7n,true,{})
  LandOrders.deploy(game)
  const state=JSON.parse(game.save())
  game.free()
  assert.equal(f.zones.length,6)
  for(const {at:hex,count,target,possible} of f.zones){
    const pieces=['unit:cw:1-krrc','unit:cw:4-rha']
    for(const [i,id] of pieces.entries())state.pieces[id].location={hex:i<count?hex:'C3922'}
    const g=Game.load(JSON.stringify(state))
    try{
      const {campaign_undeclared,campaign_zoc}=view(g)
      assert.equal(campaign_undeclared.axis.includes(target),possible,target)
      assert.equal(campaign_zoc.axis.includes(target),false)
    }finally{g.free()}
  }
})
