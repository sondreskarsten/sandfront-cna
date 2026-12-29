import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import {fileURLToPath} from 'node:url'
import {Game,LandOrders,apply} from '../land-runtime.mjs'
import {issue,view,roundTrip} from './video-tools.mjs'

const base=new URL('../audit/2026-12-29-history56/',import.meta.url)
const json=url=>JSON.parse(readFileSync(url,'utf8'))
const chart=p=>json(new URL('../vendor/cna/data/'+p+'.json',import.meta.url))
const f=json(new URL('facts.json',base))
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

if(process.env.SANDFRONT_RULES) test('R #142 resolves the same historical rows from the pinned checkout',()=>{
  const actual=execFileSync(process.env.RSCRIPT||'Rscript',[
    '--vanilla',fileURLToPath(new URL('reference.R',base)),process.env.SANDFRONT_RULES
  ],{cwd:fileURLToPath(new URL('../',import.meta.url)),encoding:'utf8'})
  assert.deepEqual(JSON.parse(actual),f)
})

test('All start windows, dependencies and dated measurements fit the 20-turn Italian campaign',()=>{
  assert.equal(f.revision,'3899dbec29c22c35050be1d8ff32cf0983a93684')
  const {start,end}=chart('scenarios/'+scenario)
  assert.deepEqual([index(start),index(end)],[1,60])
  const calendar=chart('tables/calendar').rows.filter(x=>x.game_turn<=end.game_turn)
  assert.deepEqual(calendar.map(({game_turn:turn,year,month,week})=>({turn,year,month,week})),f.calendar)
  const month=i=>{
    const {year,month}=calendar[clock(i).game_turn-1]
    return year+'-'+String(month).padStart(2,'0')
  }
  assert.deepEqual(orders.map(o=>o.id).sort((a,b)=>a-b),Array.from({length:91},(_,i)=>i+1))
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
  assert.equal(orders.flatMap(o=>o.requires).length,45)
  assert.equal(orders.filter(o=>o.skip).length,60)
  assert.deepEqual(early,[14,15,16,17,24])
  assert.deepEqual(late,[54,60,61,70,82])
  assert.deepEqual([checkpoints.length,front.length,strength.length],[31,9,7])
  for(const x of [...checkpoints,...front,...strength])assert.equal(month(x.index),x.date.slice(0,7))
})

test('Place labels, coordinate-only sites, mobile targets and negative occupancy tests stay distinct',()=>{
  const {hexes}=chart('map/hexes'), {places}=chart('map/places')
  assert.equal(locations.length,32)
  assert.equal(locations.filter(x=>x.label).length,20)
  assert.equal(locations.filter(x=>x.explicit).length,22)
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
  assert.deepEqual([refs.length,unique(refs).length,roster.length],[205,65,68])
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

test('89 player requests and two weather observations preserve the six R action families',()=>{
  assert.deepEqual(histogram(orders.map(x=>x.action)),{move:61,assault:19,surrender:5,barrage:3,bombard:1,weather:2})
  for(const o of orders){
    assert.equal(o.actors.length===0,o.action==='weather')
    assert.equal(o.target===null,o.action==='surrender')
    if(o.action==='move')assert.ok([0,1,2].includes(o.radius))
    if(o.action==='surrender'){
      assert.equal(o.seat,'axis')
      assert.equal(o.requires.length,1)
      assert.equal(at(o.requires[0]).action,'assault')
    }
    if(o.action==='assault')assert.ok(['taken','destroyed'].includes(o.outcome))
    if(['assault','barrage','bombard'].includes(o.action))assert.equal(o.seat,'cw')
  }
  assert.deepEqual(orders.filter(o=>o.action==='weather').map(o=>[o.id,o.start,o.outcome]),[
    [33,36,'sandstorm'],[83,56,'normal']
  ])
})

test('R setup choices use ordinary Land pools and never issue extra stock in Combined',()=>{
  // R script_setup is called only in the abstract, no-air variant.
  const plan={
    axis:[[2,'C4020',0,60],[2,'C3617',0,30],[2,'A4827',30,0]],
    cw:[[3,'C3922',0,30],[1,'E1829',0,30]]
  }
  for(const combined of [false,true]){
    const g=combined?Game.combinedWithOpening(scenario,7n,true,{}):Game.landWithSupplyFuel(scenario,7n)
    try{
      const loaded=[]
      for(const side of ['axis','cw']){
        for(const [pool,hex,light,medium] of plan[side]){
          const order=light?{'place-starting-trucks':{pool,hex,trucks:{light,medium,heavy:0}}}:
            {'create-starting-supply':{pool,hex}}
          if(combined){
            const before=g.save()
            assert.equal(JSON.parse(g.apply(side,JSON.stringify(order))).illegal?.case,'59.66')
            assert.ok(before===g.save())
            continue
          }
          const left=()=>view(g).starting_truck_options.find(x=>x.pool===pool).remaining
          const initial=left()
          if(light)issue(g,side,order)
          for(let i=0;i<medium/30;i++){
            const events=issue(g,side,order)
            const {piece,points}=events.find(e=>e['motorisation-attached'])['motorisation-attached']
            assert.equal(points,30)
            loaded.push({piece,hex})
          }
          assert.deepEqual(left(),{light:initial.light-light,medium:initial.medium-medium,heavy:initial.heavy})
        }
        LandOrders.deploy(g,view(g),null,side)
      }
      assert.equal(view(g).pending,null)
      if(!combined){
        const {pieces,supply_convoys}=JSON.parse(g.save())
        assert.equal(loaded.length,5)
        for(const {piece,hex} of loaded){
          assert.equal(pieces[piece].location.hex,hex)
          assert.deepEqual(pieces[piece].load,{ammo:40,fuel:60})
        }
        assert.deepEqual(supply_convoys.axis.map(c=>[c.hex,c.trucks.light]),[['A4827',30]])
      }
      roundTrip(g)
    }finally{g.free()}
  }
})

// Controlled date only. Keep the actual automatic placement. No intervening
// engagements, ship recalls or withdrawals are assumed in these probes.
function landAt(stage,check,player_a='axis'){
  const start=Game.landWithSupplyFuel(scenario,7n)
  let g
  try {
    LandOrders.deploy(start)
    const s=JSON.parse(start.save())
    Object.assign(s.clock,clock(stage))
    g=Game.load(JSON.stringify(s))
    issue(g,'axis',{'declare-initiative':{player_a}})
    issue(g,player_a,'pass')
    const events=issue(g,player_a==='axis'?'cw':'axis','pass')
    check(g,events)
  }finally{g?.free();start.free()}
}

test('Each scheduled land reinforcement and both ships actually enter in Land at the expected date',()=>{
  const arrivals=roster.filter(u=>u.due)
  const destinations=[]
  for(const due of unique(arrivals.map(u=>u.due)))landAt(due,(g,events)=>{
    const {pieces}=JSON.parse(g.save())
    const arrived=events.flatMap(e=>e.arrived?.pieces??[])
    for(const {id} of arrivals.filter(u=>u.due===due)){
      assert.equal(arrived.filter(x=>x===id).length,1,id)
      const {location}=pieces[id]
      assert.deepEqual(location,id.startsWith('ship:')?{port:'alexandria'}:
        id.startsWith('unit:it:')?{box:'tripoli'}:{hex:'E1730'})
      destinations.push(location.box??location.port??location.hex)
    }
  })
  assert.deepEqual(histogram(destinations),{tripoli:21,E1730:9,alexandria:2})
})

test('Row 65 stations both ships at Bardia at GT15.1 and fires in the sealed barrage step',()=>{
  const row=at(65)
  assert.equal(row.start,43)
  assert.equal(row.target,'C4321')
  landAt(row.start,g=>{
    if(view(g).pending?.['fleet-strike'])issue(g,'axis','pass')
    assert.equal(view(g).clock.phase,'cw-fleet')
    for(const ref of row.actors){
      const station={ship:actor(ref).id,hex:row.target}
      assert.ok(issue(g,'cw',{station}).some(e=>e.stationed?.ship===station.ship&&e.stationed.hex===row.target))
    }
    // Rejection controls before the correct combat step.
    for(const [order,rule] of [
      [{barrage:{fires:[{piece:actor(row.actors[0]).id,points:6,target:actor(at(1).actors[0]).id}]}},'11.0'],
      [{assault:{target:row.target}},'15.0'],
      [{surrender:{hex:at(1).target,to:'C3922'}},'17.52']
    ]){
      const before=g.save()
      assert.equal(JSON.parse(g.apply('cw',JSON.stringify(order))).illegal?.case,rule)
      assert.ok(g.save()===before)
    }
    roundTrip(g)
  })
})

// Deterministic Combined opening through the public order interface.
// Includes a real pin. No save edits, fixed weather or historical outcome.
function opening(g){
  const sequence=ids=>{
    for(const id of ids.split(' '))issue(g,view(g).to_act,{campaign:id})
  }
  sequence('dispatch-1-front dispatch-2-front end end assign.home assign.C3 assign.C14 end')
  sequence('recon-2-C3-8 recon-6-C3-3 strike-2-C17-1 end auto-stores end')
  issue(g,'axis',{'declare-initiative':{player_a:'axis'}})
  sequence('study-all end auto-logistics end auto-logistics end end end end')
  issue(g,'axis','pass')
  issue(g,'cw',{'place-dummy-tank':{hex:'C3922'}})
  issue(g,'cw','pass')
  sequence('sector.D3701 A13.pin.day.D3701 sector.D3714 A14.pin.day.D3714 sector.C4020 A1.escort.day.C4020 end')
  sequence('sector.C4020 C2.pin.day.C4020 sector.C4120 C6.pin.day.C4120 sector.C3922 C8.escort.day.C3922 end end end')
  issue(g,'axis','pass')
}

function finishFirstStage(g,counterattack=false){
  const quiet={
    movement:'end-segment',
    'position-determination':{'gun-positions':{forward:[]}},
    barrage:{barrage:{fires:[]}},
    'force-assignment':{'assign-forces':{assignments:[]}}
  }
  const counter={
    'position-determination':{'gun-positions':{forward:['unit:cw:4-rha','unit:cw:7-med']}},
    barrage:{barrage:{fires:[{piece:'unit:cw:4-rha',target:'blind:C4021:gun:1',points:6}]}},
    'force-assignment':{'assign-forces':{assignments:[
      {piece:'unit:cw:1-krrc',close_assault:[{target:'C4021',points:6}]}
    ]}},
    'close-assault':{assault:{target:'C4021'}}
  }
  const events=[]
  for(let n=0;n<45;n++){
    const v=view(g)
    if(v.clock.stage===2)return events
    const orders=counterattack&&v.clock.half==='B'&&v.to_act==='cw'?counter:quiet
    let order=orders[v.clock.segment]??quiet[v.clock.segment]??'pass'
    if(v.support)order={campaign:'end'}
    else if(v.pending?.['declare-zoc'])order={'declare-zoc':{exerting:[]}}
    else if(v.pending&&!v.pending.sealed)order='pass'
    events.push(...issue(g,v.to_act,order))
    if(order.assault)counter['close-assault']='end-segment'
  }
  assert.fail('stage did not finish')
}

function matches(mark,pieces){
  const fighters=Object.values(pieces).filter(u=>u.location?.hex===mark.hex&&u.kind==='combat')
  const sides=unique(fighters.map(u=>u.side==='cw'?'commonwealth':u.side))
  return mark.holder.startsWith('not ')?!sides.includes(mark.holder.slice(4)):
    sides.length===1&&sides[0]===mark.holder
}

test('Combined row 1 and the first checkpoint depend on the Commonwealth response at Sollum',t=>{
  const g=Game.combinedWithOpening(scenario,7n,true,{})
  t.after(()=>g.free())
  LandOrders.deploy(g)
  const s=JSON.parse(g.save())
  for(const u of roster)assert.equal(!!s.pieces[u.id],u.due===0,u.id)
  const row=at(1), id=actor(row.actors[0]).id
  assert.deepEqual([id,row.target,row.start],['unit:it:1st-libyan-infantry-hq','C4021',1])
  assert.equal(s.pieces[id].location.hex,'C4020')
  opening(g)
  const order={move:{pieces:[id],path:[row.target]}}
  const interrupt=issue(g,'axis',order)[0]['move-interrupted']
  assert.deepEqual(interrupt.declare,['C3922'])
  const blocked=Game.load(g.save())
  t.after(()=>blocked.free())
  apply(blocked,{side:'cw',ids:['exert']})
  const before=blocked.save()
  assert.equal(JSON.parse(blocked.apply('axis',JSON.stringify(order))).illegal?.case,'41.9')
  assert.ok(before===blocked.save())
  assert.equal(view(blocked).pieces[id].location.hex,'C4020')
  apply(g,{side:'cw',ids:['decline']})
  const moved=issue(g,'axis',order)[0].moved
  assert.deepEqual([moved.from,moved.to,moved.pieces.length,moved.cost],['C4020','C4021',11,1])
  assert.equal(view(g).pending.reaction.side,'cw')
  // Additional legal alternatives at this contact, independent of the
  // historical timing or intent of later assault and surrender rows.
  const capitulate=Game.load(g.save()), fight=Game.load(g.save())
  t.after(()=>{capitulate.free();fight.free()})
  issue(capitulate,'cw','pass')
  const losses=issue(capitulate,'axis',{surrender:{hex:row.target,to:'C3922'}})
  assert.equal(losses[0]['surrender-accepted'].by,'unit:cw:1-krrc')
  assert.equal(losses.find(e=>e['prisoners-taken'])['prisoners-taken'].points,33)
  assert.equal(JSON.parse(capitulate.save()).pieces[id].location,'eliminated')
  const battles=finishFirstStage(fight,true)
  assert.ok(battles.some(e=>e.barrage?.firers.includes('unit:cw:4-rha')))
  const assault=battles.find(e=>e.assault)?.assault
  assert.equal(assault.target,row.target)
  assert.deepEqual(assault.attackers,['unit:cw:1-krrc'])
  assert.equal(assault.attacker.raw_lost,1)
  roundTrip(fight)
  finishFirstStage(g)
  const {clock,pieces}=JSON.parse(g.save())
  assert.deepEqual([clock.game_turn,clock.stage],[1,2])
  const mark=checkpoints[0]
  assert.deepEqual([mark.index,mark.hex,mark.holder],[row.start,row.target,'axis'])
  const due=checkpoints.filter(m=>m.index===1)
  assert.deepEqual(due.map(m=>matches(m,pieces)),[true,false])
  assert.ok(matches(due[1],{})) // Unoccupied also satisfies a negative checkpoint.
  finishFirstStage(blocked)
  const stopped=JSON.parse(blocked.save())
  assert.deepEqual([stopped.clock.game_turn,stopped.clock.stage],[1,2])
  assert.deepEqual(due.map(m=>matches(m,stopped.pieces)),[false,false])
  roundTrip(g)
})
