import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Game,LandOrders} from '../land-runtime.mjs'
import {view,issue,reopen,roundTrip} from './video-tools.mjs'

const data=name=>JSON.parse(readFileSync(new URL('../vendor/cna/data/'+name+'.json',import.meta.url)))
const cw=['1-krrc','3-cldgds','4-rha','7-med','3-rha','1-rtr'].map(x=>'unit:cw:'+x)
const hq='unit:it:1st-libyan-infantry-hq'
const tank='unit:it:xxil-tank-bn'
const division=data('oa/it').formations.find(f=>f.id==='1st-libyan-infantry-div-sibille')
const div=division.units.map(x=>x.id)
const force=[...div,tank]
const foot=division.units.filter(x=>x.id_code==='x').map(x=>x.id)
const all=[...force,...cw]
const path=['C3922','C3822','C3823','C3824']
const sort=x=>[...x].sort()

test('4:41:19–4:50:12 | two unfinished road steps and both clear stacks',()=>{
  const {hexes}=data('map/hexes')
  const {hexsides}=data('map/hexsides')
  for(const h of path)assert.equal(hexes.find(x=>x.id===h).terrain,'clear')
  for(let i=1;i<path.length;i++){
    const edge=hexsides.find(e=>e.key===sort(path.slice(i-1,i+1)).join('|'))
    assert.ok(edge.features.includes('unfinished-road'))
  }
  const sides=hexsides.filter(e=>[e.a,e.b].includes('C3922')).flatMap(e=>e.features)
  assert.ok(sides.includes('slope')&&sides.includes('escarpment')&&!sides.includes('ridge'))
  const row=t=>data('tables/terrain-effects').rows.find(x=>x.terrain===t)
  for(const [terrain,non_mot,mot] of [['mountain',4,6],['major-city',1,0.5],['clear',2,2]]){
    assert.deepEqual(row(terrain).cp,{non_mot,mot})
  }
  assert.equal(2*row('clear').cp.mot,4)
  assert.equal(2*row('clear').cp.mot/2,2)
})

test('4:51:20–4:54:30 | strength, motorization, gun towing and corrected ammunition limits',()=>{
  const [light,medium,heavy]=data('tables/truck-characteristics').rows
  const riders=(n,t)=>n*t.toe.infantry
  assert.equal(riders(10,light)+riders(15,medium),20)
  assert.equal(riders(15,heavy),30)
  assert.equal(foot.length,6)
  // Two hypothetical gun carriers, creator's correction and spoken
  // inventory respectively. F127 A needs neither of the two carriers.
  assert.equal((15-2)*medium.supply_points.ammo,52)
  assert.equal((20-2)*medium.supply_points.ammo,72)
  assert.equal(15*medium.supply_points.ammo,60)
  assert.equal(Math.ceil(64/medium.supply_points.ammo),16)
  assert.deepEqual(Object.entries({fuel:300,stores:40,water:280}).map(
    ([k,n])=>Math.ceil(n/light.supply_points[k])),[6,7,7])
})

test('5:15:05–5:18:10 | d66 33 and the unresolved F152 light truck treatment',()=>{
  const {columns,rows}=data('tables/breakdown')
  const ground=data('tables/terrain-effects').rows.find(x=>x.terrain==='clear')
  const band=bp=>columns.findIndex(c=>c.min<=bp&&bp<=c.max)
  const base=2*ground.breakdown/2
  assert.equal(base,4)
  const shifted=columns[band(base)+2]
  assert.equal(shifted.id,'21-30')
  const pct=rows.find(r=>r.column===shifted.id&&r.dice.from<=33&&r.dice.to>=33).percent
  assert.deepEqual([pct,Math.ceil(9*pct/100),Math.ceil(9*0.25)],[10,1,3])
  const rates=data('tables/truck-characteristics').rows.map(x=>[x.bar,x.fuel_capacity,x.fuel_consumption])
  assert.deepEqual(rates,[['2L',8,1],['2L',6,1],['2L',6,1]])
  for(const bp of [base,base+2]){
    assert.equal(columns[band(bp)].id,'4-10')
    assert.ok(band(bp)-2<0)
  }
  const repair=data('tables/vehicle-repair').rows
  const success=[1,2,3,4,5,6].filter(n=>repair.find(r=>r.die.from<=n&&r.die.to>=n).temporary_facility_percent>10)
  assert.deepEqual(success,[1,2,3,4])
})

function opening(){
  const g=Game.combinedGame('grazianis-offensive',9n)
  try{
    LandOrders.deploy(g)
    for(let i=0;i<12;i++){
      const v=view(g)
      if(v.support?.phase==='logistics'&&v.to_act==='axis')return JSON.parse(g.save())
      issue(g,v.to_act,v.support?{campaign:'end'}:{'declare-initiative':{player_a:'axis'}})
    }
    assert.fail('Supply distribution never opened')
  }finally{g.free()}
}

function place(t){
  const s=opening()
  assert.equal(s.clock.game_turn,1)
  assert.deepEqual(cw.map(id=>s.pieces[id].equivalent),Array(6).fill('battalion'))
  assert.deepEqual(cw.map(id=>s.pieces[id].toe),[6,6,6,6,6,7])
  assert.deepEqual(s.pieces[cw[5]].weapons,[{weapon:'A9',points:7}])
  assert.deepEqual(s.pieces[cw[4]].weapons,[{weapon:'2-pounders',points:6}])
  assert.equal(s.pieces[cw[5]].location.hex,'C3520')
  assert.equal(s.pieces[hq].location.hex,'C4020')
  assert.equal(s.pieces[tank].parent,'unit:it:aresca-1st-regt-hq')
  assert.deepEqual(s.pieces[tank].weapons,[{weapon:'CV33',points:9}])
  assert.equal(s.pieces[tank].pace,'25')
  assert.equal(div.length,11)
  assert.ok(foot.every(id=>s.pieces[id].toe===5&&s.pieces[id].cpa==='10'))
  const it=s.sandfront.logistics.axis
  const attached=it.trucks.filter(t=>t.attached===hq)
  assert.deepEqual(attached.map(t=>[t.type,t.count]),[['light',10],['medium',15]])
  // The speaker relocates counters and assumes ample supplies, including
  // more trucks than the deployed division receives. Keep the real pieces.
  for(const id of all){
    const p=s.pieces[id]
    p.location={hex:p.side==='axis'?'C3922':'C3824'}
  }
  s.pieces[tank].attached_to=hq
  s.weather='normal'
  const [l,m]=attached
  Object.assign(l,{hex:'C3922',count:20,fuel:160,cargo:{ammo:0,fuel:300,stores:40,water:280}})
  Object.assign(m,{hex:'C3922',count:15,fuel:90,cargo:{ammo:60,fuel:0,stores:0,water:0}})
  const heavy={...l,id:'T'+(++it.serial),count:15,type:'heavy',fuel:90,cargo:{ammo:0,fuel:0,stores:0,water:0}}
  it.trucks.push(heavy)
  // The final four ammunition points have no truck space. Leave them
  // at origin with a controlled stock of water for the support vehicles.
  it.dumps.C3922={fuel:0,ammo:4,stores:0,water:140}
  it.units[tank].fuel=45
  const brit=s.sandfront.logistics.cw
  for(const truck of brit.trucks)if(cw.includes(truck.attached))truck.hex='C3824'
  const med=brit.trucks.find(t=>t.attached===cw[0]&&t.type==='medium')
  const heavyCW=brit.trucks.find(t=>t.attached===cw[0]&&t.type==='heavy')
  med.cargo.water=0
  med.fuel=90
  heavyCW.attached=cw[1]
  heavyCW.fuel=30
  const overload=structuredClone(s)
  overload.sandfront.logistics.axis.trucks.find(t=>t.id===m.id).cargo.ammo=64
  assert.throws(()=>Game.load(JSON.stringify(overload)),/Cargo exceeds truck capacity/)
  const g=reopen(t,JSON.stringify(s))
  issue(g,'axis',{campaign:'source-C3922'})
  for(const id of foot)issue(g,'axis',{campaign:'mount-'+id+'-'+heavy.id})
  issue(g,'axis',{campaign:'end'})
  issue(g,'cw',{campaign:'mount-'+cw[0]+'-'+med.id})
  issue(g,'cw',{campaign:'mount-'+cw[1]+'-'+heavyCW.id})
  for(let i=0;i<16;i++){
    const v=view(g)
    if(!v.support&&v.clock.segment==='movement')return g
    issue(g,v.to_act,v.support?{campaign:'end'}:'pass')
  }
  assert.fail('Movement never opened')
}

function attack(t){
  const g=place(t)
  const before=view(g)
  assert.ok(cw.every(id=>before.pieces[id].location.hex==='C3824'))
  assert.ok(foot.every(id=>before.pieces[id].motorised===5))
  assert.equal(before.pieces['unit:it:1st-libyan-anti-tank-coy'].carriable,undefined)
  const trucks=()=>g.state.logistics.axis.trucks.filter(t=>force.includes(t.attached))
  assert.deepEqual(trucks().filter(t=>t.rider).map(t=>t.count).sort(),[2,2,2,3,3,3])
  const move=path=>issue(g,'axis',{move:{pieces:[hq],path}}).find(e=>e.moved).moved
  const first=move(['C3822','C3823'])
  assert.deepEqual([first.from,first.to,first.cost],['C3922','C3822',1])
  assert.deepEqual(sort(first.pieces),sort(force))
  assert.deepEqual(view(g).pending['declare-zoc'].hexes,['C3824'])
  issue(g,'cw',{'declare-zoc':{exerting:['C3824']}})
  const second=move(['C3823'])
  assert.deepEqual([second.from,second.to,second.cost],['C3822','C3823',1])
  assert.deepEqual(sort(second.pieces),sort(force))
  const v=view(g)
  assert.deepEqual(sort(v.pending.reaction.eligible),sort(cw))
  for(const id of force){
    assert.equal(v.pieces[id].location.hex,'C3823')
    assert.equal(v.pieces[id].cp_spent,2)
  }
  assert.equal(v.pieces[tank].breakdown_halves,8)
  assert.equal(g.state.logistics.axis.units[tank].fuel,36)
  assert.equal(g.state.logistics.axis.units[tank].moveCP,2)
  const fleet=trucks()
  assert.ok(fleet.every(t=>t.hex==='C3823'&&t.cp===2&&t.bp===4))
  for(const [kind,count,fuel] of [['light',20,140],['medium',15,75],['heavy',15,75]]){
    const groups=fleet.filter(t=>t.type===kind)
    assert.equal(groups.reduce((a,t)=>a+t.count,0),count)
    assert.equal(groups.reduce((a,t)=>a+t.fuel,0),fuel)
  }
  issue(g,'cw','pass')
  const result=issue(g,'axis','end-segment')
  const broken=result.map(e=>e['broke-down']).filter(Boolean)
  assert.deepEqual(broken,[{piece:tank,reading:33,percent:10,points:1,weapon:'CV33'}])
  const p=view(g).pieces[tank]
  assert.deepEqual([p.toe,p.weapons[0].points],[8,8])
  assert.deepEqual(JSON.parse(g.save()).broken_down.C3823,[{side:'axis',nation:'it',weapon:'CV33',points:1,this_stage:1}])
  assert.equal(view(g).pending.sealed.step,'gun-positions')
  roundTrip(g)
  return g
}

test('4:38:41–5:18:43 | load and move the augmented 1st Libyan, decline reaction and break down one CV33',t=>{
  attack(t)
})
