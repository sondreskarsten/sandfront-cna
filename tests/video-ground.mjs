import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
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

test('5:15:05–5:18:10 | d66 33 with the F152 light truck track surcharge',()=>{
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

function supplyPosition(){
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
  for(const id of cw)s.pieces[id].off_road=true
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
  return {s,heavy,med,heavyCW}
}

function place(t){
  const {s,heavy,med,heavyCW}=supplyPosition()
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
  assert.ok(fleet.every(t=>t.hex==='C3823'&&t.cp===2))
  // §54.2 F152 B. The two unfinished-road hexsides verified above
  // count as track. The extra point per step applies only to lights.
  for(const t of fleet)assert.equal(t.bp,t.type==='light'?6:4,t.id)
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


const gunHQs=['unit:it:1st-libyan-regt-hq','unit:it:2nd-libyan-regt-hq']
const artillery='unit:it:1st-libyan-artillery-regt'
const at='unit:it:1st-libyan-anti-tank-coy'
const itGuns=[artillery,at,...gunHQs]
const ix='unit:it:ix-libyan-bn'
const viii='unit:it:viii-libyan-bn'
const actual=raw=>Math.round(raw/10)
const rows=name=>data('tables/'+name).rows
const weapon=name=>rows('weapon-systems').find(w=>w.weapon===name)
const unit=(nation,code)=>rows('unit-characteristics').find(w=>w.nation===nation&&w.id_code===code)
const stock=ammo=>({ammo,water:0,stores:0,fuel:0})

test('5:35:50–5:59:13 | weapon factors, split rear fire and the M14/41 alternative',()=>{
  const regt=6*weapon('75/27 Gun').barrage
  const together=regt+2*weapon('65/17 Gun').barrage
  assert.deepEqual([unit('it','jj').max_toe,regt,actual(regt),together,actual(together)],[12,36,4,46,5])
  const rear=['60-pounder Gun','18/25-pounder Gun'].map(name=>6*weapon(name).barrage)
  assert.deepEqual(rear,[72,48])
  assert.deepEqual(rear.map(actual),[7,5])
  assert.equal(weapon('65/17 Gun').anti_armour,0)
  assert.equal(weapon('75/27 Gun').anti_armour,'2**')
  const tanks=['CV 33(L3/35)','A9 Cruiser'].map(weapon)
  assert.deepEqual(tanks.map(t=>[t.armour_protection,t.anti_armour,t.close_assault_offence,t.close_assault_defence]),
    [[1,0,1,2],[1,3,3,3]])
  const raw=[2*weapon('47/32 Mod. 37').anti_armour,6*weapon('2-pounder').anti_armour]
  assert.deepEqual(raw,[8,24])
  assert.deepEqual(raw.map(actual),[1,2])
  const hit=rows('anti-armour-results').find(r=>r.dice==='41').damage[2]
  assert.equal(hit,3)
  assert.deepEqual([tanks[0],weapon('M14/41')].map(w=>hit/w.armour_protection),[3,1])
})

// Each replay uses a private copy. Seed 9 at the original draw count is
// the baseline. Chosen offsets reproduce specified d66 readings through
// normal orders without changing production dice or editing any outcome.
function gunLoads(s){
  const l=s.sandfront.logistics.axis
  const own=[artillery,...gunHQs].map(id=>l.units[id].ammo)
  const shared=l.trucks.find(t=>t.hex==='C3823'&&t.attached===hq&&t.type==='medium').cargo.ammo
  return [...own,shared]
}

function salvo(t,base,aligned,shared=false){
  const s=structuredClone(base)
  assert.deepEqual(s.rng,{seed:9,draws:4})
  if(aligned)s.rng.draws=109696
  // Compare full personal loads against the prior one-round HQ loads.
  // In the second case only first-line divisional cargo can cover the gap.
  const perHQ=shared?1:4
  for(const id of gunHQs)s.sandfront.logistics.axis.units[id].ammo=perHQ
  assert.deepEqual(gunLoads(s),[24,perHQ,perHQ,60])
  const g=reopen(t,JSON.stringify(s))
  const position=(side,forward)=>issue(g,side,{'gun-positions':{forward}})
  assert.deepEqual(position('axis',itGuns),[{sealed:{side:'axis',step:'gun-positions'}}])
  position('cw',[cw[4]])
  assert.deepEqual(JSON.parse(g.save()).combat.forward,sort([...itGuns,cw[4]]))
  const krrc='blind:C3824:infantry:1',ninth='blind:C3823:infantry:2',tenth='blind:C3823:infantry:4'
  // Inspect hidden identities in the test only. The orders use blind slots.
  assert.equal(g.raw.barrageUnit('axis',krrc),cw[0])
  assert.equal(g.raw.barrageUnit('cw',ninth),ix)
  assert.equal(g.raw.barrageUnit('cw',tenth),'unit:it:x-libyan-bn')
  const shot=(piece,points,target)=>({piece,points,target})
  const axis=[shot(artillery,6,krrc),...gunHQs.map(id=>shot(id,1,krrc))]
  const answer=[shot(cw[3],6,ninth),shot(cw[2],6,tenth)]
  assert.deepEqual(issue(g,'axis',{barrage:{fires:axis}}),[{sealed:{side:'axis',step:'barrage'}}])
  const events=issue(g,'cw',{barrage:{fires:answer}})
  const shots=events.map(e=>e.barrage).filter(Boolean)
  assert.deepEqual(shots.map(b=>[b.target,b.points,b.shift]),[[krrc,5,0],[ninth,7,0],[tenth,5,0]])
  const result=shots.map(b=>[b.reading,b.result])
  if(!aligned){
    assert.deepEqual(result,[[65,'pinned'],[24,'no-effect'],[62,'pinned']])
    return
  }
  assert.deepEqual(result,[[62,'pinned'],[46,'pinned'],[32,'no-effect']])
  const supply=events.map(e=>e.campaign).filter(Boolean)
  assert.match(supply[0],/AXIS .*32 ammunition for barrage/)
  assert.match(supply[1],/CW .*48 ammunition for barrage/)
  assert.equal(supply.filter(x=>/0 truck points lost/.test(x)).length,3)
  assert.deepEqual(gunLoads(JSON.parse(g.save())),[0,0,0,shared?54:60])
  const {combat}=JSON.parse(g.save())
  assert.deepEqual(combat.pinned,[cw[0],ix])
  for(const id of all)assert.equal(combat.charged[id],cw.includes(id)?3:5)
  const blocked=JSON.parse(g.apply('cw',JSON.stringify({'retreat-before-assault':{pieces:[cw[0]],path:['C3825']}})))
  assert.equal(blocked.illegal.case,'12.44')
  assert.match(blocked.illegal.reason,/pinned/)
  issue(g,'cw','pass')
  roundTrip(g)
  return JSON.parse(g.save())
}

function antiArmour(t,s,shared=false){
  // New controlled window for 24 and 42. Place 16 reserve rounds for
  // the already-fired guns at the scene, separately from first-line cargo.
  if(!shared)s.sandfront.logistics.axis.dumps.C3823=stock(16)
  s.rng.draws=496
  const g=reopen(t,JSON.stringify(s))
  const role=(piece,points,action='close_assault')=>({
    piece,[action]:[{points,...(force.includes(piece)?{target:'C3824'}:{})}]
  })
  const events=assignArmour(g,s.combat.pinned,role)
  assert.deepEqual(events.map(e=>e['anti-armour']).filter(Boolean),[
    {side:'axis',target:'C3824',points:1,reading:24,shift:0,damage:0},
    {side:'cw',target:'C3824',points:2,reading:42,shift:0,damage:3}
  ])
  const out=JSON.parse(g.save())
  if(shared){
    assert.ok(events.some(e=>e.campaign?.match(/AXIS .*63 ammunition for combat/)))
    assert.deepEqual(gunLoads(out),[0,0,0,38])
    const personal=out.sandfront.logistics.axis.units
    assert.equal(personal[at].ammo,0)
    assert.equal(personal[tank].ammo,2)
    for(const id of foot)assert.equal(personal[id].ammo,id===ix?5:0)
  }
  assert.equal(out.pieces[tank].toe,5)
  assert.equal(out.pieces[cw[5]].toe,7)
  assert.deepEqual(out.destroyed_tanks.C3823,[{side:'axis',nation:'it',weapon:'CV33',points:3}])
  assert.equal(out.broken_down.C3823[0].points,1)
  assert.equal(out.clock.segment,'close-assault')
  roundTrip(g)
  return out
}

test('6:03:08–6:19:41 | assault, the no-pin alternative and loss base disagreement',()=>{
  const infantry=25*unit('it','x').close_assault_offence
  const guns=6*weapon('75/27 Gun').close_assault_offence+2*weapon('65/17 Gun').close_assault_offence
  const attack=infantry+guns+5*weapon('CV 33(L3/35)').close_assault_offence
  const defence=6*unit('cw','p').close_assault_defence+7*weapon('A9 Cruiser').close_assault_defence
  const noPin=defence+6*unit('cw','n').close_assault_defence
  const support=(foot,armour)=>Math.ceil(Math.max(0,armour-foot)/3)
  assert.deepEqual([attack,defence,noPin],[38,33,45])
  assert.deepEqual([actual(attack)-support(25,5),actual(defence)-support(6,7),actual(noPin)-support(12,7)],[4,2,5])
  const size=rows('assault-size-shifts').find(r=>r.larger==='division'&&r.smaller==='battalion')
  assert.equal(size.shift,4)
  assert.deepEqual(rows('morale-modifier').find(r=>r.level===0).modifier['0'],{from:12,to:65})
  const table=data('tables/close-assault-results')
  assert.deepEqual(table.losses.attacker[5]['+2'],{from:32,to:44})
  assert.deepEqual(table.losses.defender[5]['+2'],{from:41,to:52})
  assert.deepEqual(table.losses.defender[25]['+2'],{from:11,to:11})
  assert.deepEqual(table.sums.capture_defender['+2'],[2])
  assert.deepEqual(table.sums.engaged['+2'],[9,10,11,12])
  assert.deepEqual(table.sums.retreat_1['+2'],[5,6,7])
  // §15.83 adds the pinned battalion on defence only. The video also
  // adds IX on attack, raising the Italian loss by one raw point.
  assert.deepEqual([Math.ceil(attack*0.05),Math.ceil((attack+5)*0.05),Math.floor(noPin*0.05)],[2,3,2])
  // Spoken post-fire arithmetic, excluding the independent AT exchange.
  assert.equal(25+2*(5+8),51)
  assert.equal(64-2*8,48)
})

function resolveLosses(t,base,supplied){
  const s=structuredClone(base)
  // Controlled 32 and 25 have no modifier. The speaker gives the result
  // of the two morale checks, then the specific combat dice 34 and 42.
  s.rng.draws=77
  if(supplied)s.sandfront.logistics.cw.dumps.C3824=stock(48)
  assert.ok(all.every(id=>s.pieces[id].cohesion.level===0))
  assert.equal(s.pieces[hq].morale,-2)
  assert.deepEqual([cw[1],cw[5]].map(id=>s.pieces[id].morale),[1,2])
  const g=reopen(t,JSON.stringify(s))
  issue(g,'axis',{assault:{target:'C3824'}})
  const ask=()=>view(g).pending.losses.ask
  const take=(side,piece,points,rate)=>{
    const option=ask().options.find(o=>o.piece===piece)
    assert.equal(option?.rate,rate)
    return issue(g,side,{'take-losses':{losses:[{...option,points}]}})
  }
  assert.equal(ask().needed,2)
  assert.ok(!ask().options.some(o=>o.piece===ix))
  take('axis',viii,2,1)
  assert.equal(ask().needed,2)
  assert.ok(ask().options.some(o=>o.piece===cw[0]))
  take('cw',cw[1],1,2)
  assert.equal(ask().needed,1)
  const events=take('axis',artillery,1,2)
  const surrender=events.find(e=>e.surrendered)
  if(!supplied){
    assert.deepEqual(sort(surrender.surrendered.pieces),sort([cw[2],cw[3]]))
    assert.equal(events.find(e=>e['equipment-captured'])['equipment-captured'].points,12)
    return
  }
  assert.equal(surrender,undefined)
  assert.deepEqual(events.filter(e=>e['die-rolled']).map(e=>e['die-rolled'].value),[32,25,34,42])
  const a=events.find(e=>e.assault).assault
  checkColumns(a)
  assert.deepEqual([a.attacker_raw,a.defender_raw,a.basic,a.shifts,a.column,a.probe],[38,33,2,0,'+2',false])
  assert.deepEqual(a.attacker,{reading:34,pct:5,raw_lost:2,toe_lost:3,retreat:0,engaged:false,captured:false})
  assert.deepEqual(a.defender,{reading:42,pct:5,raw_lost:2,toe_lost:2,retreat:1,engaged:false,captured:false})
  const retreat=view(g).pending['forced-retreat']
  assert.equal(retreat.raw,45)
  assert.deepEqual(sort(retreat.pieces),sort(cw))
  assert.equal(retreat.hexes,1)
  roundTrip(g)
  standAndPay(t,g.save())
  const moved=issue(g,'cw',{retreat:{path:['C3825']}})
  assert.equal(moved.find(e=>e.moved).moved.cost,1)
  assert.ok(moved.some(e=>e.campaign?.includes('31 fuel at C3824')))
  const p=view(g).pieces
  assert.deepEqual([viii,ix,artillery,cw[1],cw[4]].map(id=>p[id].toe),[3,5,5,5,5])
  for(const id of cw){
    assert.equal(p[id].location.hex,'C3825')
    assert.equal(p[id].cp_spent,4)
    assert.equal(p[id].cohesion.level,0)
  }
  for(const id of force)assert.equal(p[id].cohesion.level,a.attackers.includes(id)?3:0)
  roundTrip(g)
  pursue(t,g.save())
  patrolChecks(t,g)
}

test('4:38:41–6:22:20 | combined orders, original seed control, then controlled barrage, AT and assault replays',t=>{
  const setup=JSON.parse(attack(t).save())
  salvo(t,setup,false)
  antiArmour(t,salvo(t,setup,true,true),true)
  const close=antiArmour(t,salvo(t,setup,true))
  resolveLosses(t,close,true)
  resolveLosses(t,close,false)
})

// 5:20:36 and 6:29:07. The original tank started this stage intact.
// Give one copy a temporary workshop a single hex back and supply it.
// The later repair cases separately assume a settled point at that site.
function repairChecks(t,s){
  const copy=structuredClone(s),h='C3822',a=copy.sandfront.logistics.axis
  assert.deepEqual(copy.broken_down.C3823,[{side:'axis',nation:'it',weapon:'CV33',points:1,this_stage:1}])
  a.temporarySites=[...(a.temporarySites||[]),h]
  a.dumps[h]={fuel:1,stores:1,ammo:0,water:0}
  const g=reopen(t,JSON.stringify(copy))
  const tow={tow:{hex:'C3823',weapon:'CV33',points:1,path:[h]}}
  const repair={'facility-repair':{hex:h,weapon:'CV33'}}
  assert.deepEqual(issue(g,'axis',tow).find(e=>e.towed).towed,
    {from:'C3823',points:1,side:'axis',to:h,weapon:'CV33'})
  const written=g.save()
  const result=JSON.parse(g.apply('axis',JSON.stringify(repair)))
  assert.equal(result.illegal.case,'22.31')
  assert.equal(g.save(),written)
  roundTrip(g)

  const settled=JSON.parse(written)
  const wreck=settled.broken_down[h][0]
  assert.deepEqual([wreck.towed,wreck.this_stage],[1,1])
  delete wreck.towed
  delete wreck.this_stage
  const salvage={hex:h,origin:'axis',weapon:'CV33',points:1,fuel:4}
  assert.deepEqual(settled.sandfront.logistics.axis.vehicleFuel,[salvage])
  // Six independent save copies aligned to actual seed-9 d6 positions.
  for(const [draws,die] of [[19,1],[6,2],[2,3],[0,4],[5,5],[1,6]]){
    settled.rng.draws=draws
    const state=Game.load(JSON.stringify(settled))
    try{
      const before=structuredClone(state.state.logistics.axis.dumps[h])
      const events=issue(state,'axis',repair)
      assert.ok(events.some(e=>e.campaign?.includes('used 1 fuel and 1 stores')))
      const event=events.find(e=>e['facility-repaired'])['facility-repaired']
      const fixed=Number(die<=4)
      assert.deepEqual(event,{attempted:1,die,hex:h,kind:'temporary',repaired:fixed,weapon:'CV33'})
      const after=JSON.parse(state.save())
      assert.equal(after.repaired?.axis?.[h]?.CV33??0,fixed)
      assert.equal(after.broken_down?.[h]?.[0].points??0,1-fixed)
      const stock=state.state.logistics.axis.dumps[h]
      // Fuel carried by the wreck follows the tow and is released
      // to the dump on successful repair. Count both locations.
      const left=state.state.logistics.axis.vehicleFuel??[]
      assert.deepEqual(left,fixed?[]:[salvage])
      assert.equal(stock.fuel,4*fixed)
      assert.equal(before.stores-stock.stores,1)
      assert.equal(before.fuel+salvage.fuel-stock.fuel-(left[0]?.fuel??0),1)
      roundTrip(state)
    }finally{state.free()}
  }
}

function patrolChecks(t,g){
  // Continue the supplied branch without editing the clock or combat record.
  issue(g,'axis','end-segment')
  assert.equal(view(g).clock.segment,'reserve-release')
  issue(g,'axis','pass')
  for(const phase of ['convoy','coastal']){
    assert.equal(view(g).support.phase,phase)
    issue(g,'axis',{campaign:'end'})
  }
  issue(g,'axis','pass')
  assert.equal(view(g).clock.phase,'repair')
  const s=JSON.parse(g.save())
  assert.deepEqual(s.stage_record.fought,['axis'])
  repairChecks(t,s)
  const end=issue(g,'axis','pass')
  assert.ok(end.some(e=>e['phase-skipped']?.clock.phase==='patrol'))
  assert.equal(view(g).clock.half,'B')
  roundTrip(g)

  // Separate control at the patrol window. F59 A bars even nonparticipants.
  const aresca='unit:it:aresca-1st-regt-hq'
  const target='C3825'
  s.clock.phase='patrol'
  const order={patrol:{sources:[[aresca,1]],target}}
  const copy=()=>reopen(t,JSON.stringify(s))
  const refused=(state,side,o)=>JSON.parse(state.apply(side,JSON.stringify(o))).illegal.case
  assert.equal(refused(copy(),'axis',order),'16.21')
  delete s.stage_record
  assert.equal(s.pieces[aresca].location.hex,'C3919')
  assert.equal(refused(copy(),'axis',order),'16.22')
  s.pieces[aresca].location.hex='C3822'
  s.rng.draws=171
  const caught=copy()
  const result=issue(caught,'axis',order)
  const report=result.find(e=>e.patrolled).patrolled
  assert.deepEqual([report.survival_die,report.captured,report.recon_die],[4,1,undefined])
  const left=view(caught).pieces[aresca]
  assert.deepEqual([left.toe,left.kind,left.location.hex,left.shell],[0,'hq','C3822',true])
  assert.equal(JSON.parse(caught.save()).prisoners.cw[target],1)
  roundTrip(caught)

  // A natural 3 lets this light tank survive under F126 A. Exercise both
  // readings given at 6:33:13, keeping the true 5 TOE and reporting 7.
  for(const [draws,objective] of [[875,3],[42,6]]){
    s.rng.draws=draws
    const scout=copy()
    const units=scout.state.logistics.axis.units
    assert.deepEqual([units[aresca].fuel,units[aresca].ammo],[5,1])
    issue(scout,'axis',order)
    const stock=scout.state.logistics.axis.units[aresca]
    assert.deepEqual([stock.fuel,stock.ammo],[3,0])
    const q=view(scout).patrol_question
    assert.deepEqual([q.least,q.most,q.units.find(x=>x.piece===cw[1]).toe],[1,1,5])
    const reply=toe=>({'describe-to-patrol':{units:[{piece:cw[1],toe}]}})
    assert.equal(refused(scout,'cw',reply(8)),'16.51')
    let events=issue(scout,'cw',reply(7))
    if(objective===6)events=issue(scout,'cw',{'take-patrol-loss':{piece:cw[0]}})
    const event=events.find(e=>e.patrolled).patrolled
    assert.deepEqual(event.described,[{motorised:true,piece:cw[1],toe:7}])
    assert.deepEqual([event.survival_die,event.recon_die,event.objective_die,event.objective_killed],
      [3,4,objective,Number(objective===6)])
    assert.equal(view(scout).pieces[cw[0]].toe,objective===6?5:6)
    roundTrip(scout)
  }

  // With a real recce unit the original 4,4,3 is legal. Reverse sides
  // in this control and put the 11th Hussars adjacent to the Italians.
  const hus='unit:cw:11-hus'
  const b=structuredClone(s)
  b.clock.half='B'
  b.rng.draws=309
  b.pieces[hus].location.hex=target
  const recce=reopen(t,JSON.stringify(b))
  issue(recce,'cw',{patrol:{sources:[[hus,1]],target:'C3823'}})
  const intelligence=issue(recce,'axis','pass').find(e=>e.patrolled).patrolled
  assert.deepEqual([intelligence.survival_die,intelligence.recon_die,intelligence.objective_die],[4,4,3])
  assert.equal(intelligence.described.length,1)

  // 4 RTR arrives later. Supply a separate, explicitly hypothetical copy
  // outside the reconnoitred hex, and a dummy formation inside the hex.
  const fake='unit:cw:4-rtr'
  const fourth=data('oa/cw').formations.flatMap(f=>f.units).find(x=>x.id===fake)
  assert.deepEqual(fourth.arrives,{game_turn:29,opstage:2})
  assert.equal(s.pieces[fake],undefined)
  s.rng.draws=875
  s.dummy_tanks={cw:[target]}
  s.pieces[fake]={...s.pieces[cw[5]],id:fake,parent:null,toe:10,location:{hex:'C3520'},weapons:fourth.toe}
  const dummy=copy()
  issue(dummy,'axis',order)
  assert.ok(view(dummy).patrol_question.dummy_names.includes(fake))
  const lie={piece:fake,toe:1300000}
  const told=issue(dummy,'cw',{'describe-to-patrol':{units:[],dummy:lie}})
  assert.deepEqual(told.find(e=>e.patrolled).patrolled.described,[{...lie,motorised:true}])
  assert.equal(JSON.parse(dummy.save()).pieces[fake].location.hex,'C3520')
  roundTrip(dummy)
}

// These counterfactual orders branch from the mounted C3922 force.
// No die offsets or combat results are changed.
function stepUp(t,setup,detached,assault){
  const g=reopen(t,setup),piece=detached?tank:hq
  if(detached)issue(g,'axis',{detach:{piece:tank}})
  const advance=path=>issue(g,'axis',{move:{pieces:[piece],path,assault}})
  advance(['C3822','C3823'])
  issue(g,'cw',{'declare-zoc':{exerting:['C3824']}})
  advance(['C3823'])
  const v=view(g)
  assert.equal(v.pieces[piece].location.hex,'C3823')
  assert.equal(v.pieces[piece].cp_spent,detached?3:2)
  assert.equal(v.pieces[hq].location.hex,detached?'C3922':'C3823')
  assert.equal(v.pending.reaction.side,'cw')
  return g
}

function firstReaction(g){
  const before=view(g)
  assert.deepEqual(sort(before.pending.reaction.eligible),sort(cw))
  assert.ok(cw.every(id=>!before.pieces[id].contact&&!before.pieces[id].engaged))
  // Mounting splits off six medium and three heavy trucks.
  const carriers=()=>g.state.logistics.cw.trucks.filter(x=>x.rider&&cw.includes(x.rider))
  assert.deepEqual(carriers().map(x=>[x.hex,x.count,x.fuel]),[['C3824',6,36],['C3824',3,18]])
  const e=issue(g,'cw',{react:{pieces:cw,path:['C3825']}})
  assert.deepEqual(e.find(x=>x.moved).moved,{pieces:cw,from:'C3824',to:'C3825',cost:1})
  assert.ok(!e.some(x=>x['contact-broken']))
  const v=view(g)
  assert.ok(cw.every(id=>v.pieces[id].cp_spent===1&&v.pieces[id].location.hex==='C3825'))
  const log=g.state.logistics.cw
  assert.deepEqual(cw.slice(2).map(id=>log.units[id].fuel),[11,11,11,50])
  assert.deepEqual(carriers().map(x=>[x.hex,x.fuel]),[['C3825',30],['C3825',15]])
  roundTrip(g)
}

test('5:07:21–5:08:52 | immediate and repeat reactions, detached XXI(L) and the six-CPA threshold',t=>{
  const setup=place(t).save()
  const full=stepUp(t,setup,false,true)
  assert.deepEqual(view(full).pending.reaction.pinner,[5,15])
  firstReaction(full)
  const fast=stepUp(t,setup,true,true)
  const r=view(fast).pending.reaction
  assert.deepEqual(r.pinner,[1,25])
  // The mounted infantry and 1 RTR still escape. The three guns cannot.
  assert.deepEqual(sort(r.eligible),sort([cw[0],cw[1],cw[5]]))
  const before=fast.save()
  const order={react:{pieces:cw,path:['C3825']}}
  assert.equal(JSON.parse(fast.apply('cw',JSON.stringify(order))).illegal.case,'8.5x')
  assert.equal(fast.save(),before)
  issue(fast,'cw',{react:{pieces:r.eligible,path:['C3825']}})
  const after=view(fast)
  for(const id of cw)assert.equal(after.pieces[id].location.hex,r.eligible.includes(id)?'C3825':'C3824')

  const slow=stepUp(t,setup,true,false)
  assert.equal(view(slow).pending.reaction.pinner,undefined)
  firstReaction(slow)
  const follow={move:{pieces:[tank],path:['C3824']}}
  issue(slow,'axis',follow)
  issue(slow,'cw',{'declare-zoc':{exerting:['C3825']}})
  issue(slow,'axis',follow)
  assert.deepEqual(sort(view(slow).pending.reaction.eligible),sort(cw))
  const repeat=issue(slow,'cw',{react:{pieces:cw,path:['C3826']}})
  assert.equal(repeat.find(e=>e.moved).moved.cost,2)
  assert.deepEqual(repeat.find(e=>e['broke-down'])['broke-down'],
    {piece:cw[5],weapon:'A9',points:1,reading:33,percent:10})
  const end=view(slow)
  assert.ok(cw.every(id=>end.pieces[id].cp_spent===3&&end.pieces[id].location.hex==='C3826'))
  assert.equal(end.pieces[cw[5]].toe,6)
  roundTrip(slow)
})

function exchange(g,points){
  for(const side of ['axis','cw'])issue(g,side,{'gun-positions':{forward:points&&side==='axis'?[artillery]:[]}})
  const fires=points?[{piece:artillery,points,target:'blind:C3824:infantry:1'}]:[]
  issue(g,'axis',{barrage:{fires}})
  return issue(g,'cw',{barrage:{fires:[]}})
}

test('5:07:45–5:08:20 | on the same road, retreat before assault includes contact or engagement costs',t=>{
  const g=attack(t)
  exchange(g,0)
  assert.equal(view(g).clock.segment,'retreat-before-assault')
  const order={'retreat-before-assault':{pieces:cw,path:['C3825']}}
  // These stationary defenders did not themselves move into the zone.
  // First use the actual unmarked save, then isolate older contact and
  // engagement states on two explicitly controlled copies.
  const original=g.save()
  if(process.env.SANDFRONT_RETREAT_SAVE)writeFileSync(process.env.SANDFRONT_RETREAT_SAVE,original)
  const stay=reopen(t,original)
  issue(stay,'cw','pass')
  assert.equal(view(stay).pending.sealed.step,'assign-forces')
  for(const [mode,extra] of [[null,2],['contact',2],['engaged',4]]){
    const s=JSON.parse(original)
    for(const id of cw){
      assert.ok(!s.pieces[id].contact&&!s.pieces[id].engaged)
      if(mode)s.pieces[id][mode]=true
    }
    const replay=mode?reopen(t,JSON.stringify(s)):g
    const start=replay.save()
    const options=JSON.parse(replay.reachable('cw',JSON.stringify(cw),'retreat-before-assault')).ok
    const short=options.find(r=>r.hex==='C3825')
    assert.deepEqual([short.cp,short.break_off_cp,short.fuel,short.carrier_fuel],[1+extra,extra,32,9])
    assert.equal(replay.save(),start)
    if(!mode){
      // G12 also checks the longer route into the same hex.
      const sideways={'retreat-before-assault':{pieces:cw,path:['C3924']}}
      const reject=JSON.parse(g.apply('cw',JSON.stringify(sideways)))
      assert.equal(reject.illegal.case,'10.2x')
      assert.match(reject.illegal.reason,/both enemy-controlled/)
      assert.equal(g.save(),original)
    }
    const before=replay.state.logistics.cw
    assert.deepEqual(cw.slice(2).map(id=>before.units[id].fuel),[17,17,17,64])
    const carriers=log=>log.trucks.filter(x=>x.rider&&cw.includes(x.rider)).map(x=>x.fuel)
    assert.deepEqual(carriers(before),[36,18])
    const e=issue(replay,'cw',order)
    // §49.13 bills the road step only. The contact charge adds no mileage.
    assert.ok(e.some(x=>x.campaign?.includes('32 fuel for 1 movement CP')))
    const after=replay.state.logistics.cw
    assert.deepEqual(cw.slice(2).map(id=>after.units[id].fuel),[11,11,11,50])
    assert.deepEqual(carriers(after),[30,15])
    assert.deepEqual(e.map(x=>x['contact-broken']).filter(Boolean),cw.map(piece=>({piece,cost:extra})))
    assert.equal(e.find(x=>x.moved).moved.cost,1)
    const v=view(replay)
    for(const id of cw){
      const p=v.pieces[id]
      assert.deepEqual([p.location.hex,p.cp_spent,p.contact,p.engaged],['C3825',1+extra,false,false])
    }
    roundTrip(replay)
  }
})

test('5:06:31–5:07:13 and 6:26:56 | holding barrage threshold, forced retreat and another movement segment',t=>{
  const setup=attack(t).save()
  for(const points of [0,4,5]){
    const g=reopen(t,setup)
    const b=exchange(g,points)
    if(points){
      const shot=b.find(x=>x.barrage).barrage
      assert.deepEqual([shot.points,shot.reading,shot.result],[points===4?2:3,65,'pinned'])
      assert.ok(b.some(x=>x.campaign?.includes(`${points*4} ammunition for barrage`)))
      const before=g.save()
      const withdrawal={'retreat-before-assault':{pieces:cw,path:['C3825']}}
      const blocked=JSON.parse(g.apply('cw',JSON.stringify(withdrawal)))
      assert.equal(blocked.illegal.case,'12.44')
      assert.match(blocked.illegal.reason,/1-krrc.*pinned/)
      assert.equal(g.save(),before)
    }
    issue(g,'cw','pass')
    const none={'assign-forces':{assignments:[]}}
    issue(g,'axis',none)
    const end=issue(g,'cw',none)
    if(points<5){
      const ordered=end.find(e=>e['retreat-ordered'])['retreat-ordered']
      assert.deepEqual(ordered,{hexes:3,pieces:sort(force),reason:'must-attack'})
      issue(g,'axis',{retreat:{path:['C3822','C3922','C4021']}})
      const v=view(g)
      assert.ok(force.every(id=>v.pieces[id].location.hex==='C4021'))
      assert.deepEqual(v.pieces[hq].cohesion,{dp_tally:3,level:-3})
      assert.equal(v.clock.segment,'reserve-release')
    }else{
      // Three actual barrage points cover all three non-gun equivalents.
      assert.equal(view(g).clock.segment,'reserve-release')
      issue(g,'axis','end-segment')
      const v=view(g)
      assert.equal(v.clock.segment,'movement')
      assert.equal(v.pending['declare-zoc'].at_start,true)
      issue(g,'cw',{'declare-zoc':{exerting:['C3824']}})
      const ready=view(g)
      assert.ok(force.every(id=>ready.pieces[id].contact&&!ready.pieces[id].engaged))
      const out=issue(g,'axis',{move:{pieces:[hq],path:['C3822']}})
      const broke=out.map(e=>e['contact-broken']).filter(Boolean)
      assert.deepEqual(sort(broke.map(x=>x.piece)),sort(force))
      assert.ok(broke.every(x=>x.cost===2))
      assert.equal(out.find(e=>e.moved).moved.cost,1)
      const p=view(g).pieces[hq]
      assert.deepEqual([p.location.hex,p.contact,p.cp_spent,p.breakdown_halves],['C3822',false,10,12])
    }
    roundTrip(g)
  }
})

test('5:41:38–5:47:18 | reversed attack, a pinned IX Libyan, direct and incidental truck losses',t=>{
  // Reverse the phasing player at gun positions on a copy of the same
  // board. Reverse the sealed order and use the Axis zone at C3823.
  const s=JSON.parse(attack(t).save())
  s.clock.half='B'
  s.pending.sealed.waiting.reverse()
  s.zoc={C3823:true}
  const retreat=piece=>({'retreat-before-assault':{pieces:[piece],path:['C3822']}})
  for(const aligned of [false,true]){
    // Original seed-9 die position, then the narrated 46 in isolation.
    if(aligned)s.rng.draws=109698
    const g=reopen(t,JSON.stringify(s))
    for(const side of ['cw','axis'])issue(g,side,{'gun-positions':{forward:[]}})
    // Blind slots change in the other half. Identify IX only in this
    // test and address the public slot in the actual barrage order.
    const target='blind:C3823:infantry:4'
    assert.equal(g.raw.barrageUnit('cw',target),ix)
    const carrier=()=>g.state.logistics.axis.trucks.find(x=>x.attached===ix)
    assert.deepEqual([carrier().count,carrier().fuel,carrier().rider],[2,10,ix])
    issue(g,'cw',{barrage:{fires:[{piece:cw[3],points:6,target}]}})
    const events=issue(g,'axis',{barrage:{fires:[]}})
    const shot=events.find(x=>x.barrage).barrage
    assert.deepEqual([shot.points,shot.reading,shot.result],[7,aligned?46:65,aligned?'pinned':{lose:1}])
    assert.deepEqual(JSON.parse(g.save()).combat.pinned,[ix])
    assert.ok(events.some(e=>e.campaign?.includes('24 ammunition for barrage')))
    const loss=events.find(e=>e.campaign?.includes('AXIS trucks')).campaign
    assert.match(loss,/d66 24 .*0 truck points lost/)
    assert.equal(loss.includes('plus 1 carrying infantry'),!aligned)
    assert.equal(view(g).pieces[ix].toe,aligned?5:4)
    assert.deepEqual([carrier().count,carrier().fuel],aligned?[2,10]:[1,5])
    const before=g.save()
    const blocked=JSON.parse(g.apply('axis',JSON.stringify(retreat(hq))))
    assert.equal(blocked.illegal.case,'12.44')
    assert.match(blocked.illegal.reason,/ix-libyan-bn is pinned/)
    const self=JSON.parse(g.apply('axis',JSON.stringify(retreat(ix))))
    assert.equal(self.illegal.case,'12.44')
    assert.equal(g.save(),before)
    // F113 A. An unpinned sibling may leave alone, keeping its
    // attachment without spending a detachment point.
    const parent=gunHQs[0]
    const position=view(g).pieces
    assert.equal(position[ix].attached_to,parent)
    assert.equal(position[viii].attached_to,parent)
    if(aligned){
      const offers=LandOrders.candidates(g,view(g)).map(x=>x.order['retreat-before-assault']).filter(Boolean)
      assert.ok(offers.some(x=>x.pieces.length===1&&x.pieces[0]===viii&&x.path.length===1&&x.path[0]==='C3822'))
      assert.ok(offers.every(x=>!x.pieces.some(id=>[ix,hq,parent].includes(id))))
    }
    const routes=JSON.parse(g.reachable('axis',JSON.stringify([viii]),'retreat-before-assault')).ok
    const back=routes.find(x=>x.hex==='C3822')
    assert.deepEqual([back.path,back.cp,back.dp],[['C3822'],1,0])
    const release=issue(g,'axis',retreat(viii))
    assert.deepEqual(release.find(x=>x.moved).moved,{pieces:[viii],cost:1,from:'C3823',to:'C3822'})
    const after=view(g).pieces
    assert.deepEqual([after[viii].attached_to,after[viii].location.hex,after[viii].cp_spent],[parent,'C3822',6])
    assert.equal(g.state.logistics.axis.trucks.find(x=>x.rider===viii).hex,'C3822')
    for(const id of [ix,parent,hq])assert.deepEqual([after[id].location.hex,after[id].cp_spent],['C3823',5])
    roundTrip(g)
  }
})

test('5:22–5:39 | positions stay fixed, forward guns split before rounding and Italian batteries pool only within a hex',t=>{
  const source=JSON.parse(attack(t).save())
  // One controlled full salvo per regimental HQ as in the main replay.
  for(const id of gunHQs)source.sandfront.logistics.axis.units[id].ammo=4
  const targets=['blind:C3824:infantry:1','blind:C3824:infantry:2']
  const split=targets.map(target=>({piece:artillery,points:3,target}))
  const copy=()=>reopen(t,JSON.stringify(source))
  const positions=(g,forward)=>{
    issue(g,'axis',{'gun-positions':{forward}})
    issue(g,'cw',{'gun-positions':{forward:[]}})
  }
  const deny=(g,o,rule)=>{
    const s=g.save()
    const r=JSON.parse(g.apply('axis',JSON.stringify(o)))
    assert.equal(r.illegal?.case,rule)
    assert.equal(g.save(),s)
  }
  const back=copy()
  positions(back,[])
  // Private replay inspection only. The plotted orders below use hidden
  // numbers, except in the explicitly identified control.
  const slots=JSON.parse(back.save()).combat.numbering
  const classes=x=>Object.fromEntries(Object.entries(x).map(([k,v])=>[k,sort(v)]))
  assert.deepEqual(classes(slots.cw.C3824),{
    armor:[cw[5]],gun:sort(cw.slice(2,5)),infantry:sort(cw.slice(0,2))
  })
  assert.deepEqual(classes(slots.axis.C3823),{
    armor:[tank],gun:sort(itGuns),infantry:sort(foot)
  })
  const roster=view(back).pieces
  for(const id of gunHQs)assert.deepEqual([roster[id].id_code,roster[id].toe],['h',1])
  assert.ok(!Object.values(slots.axis.C3823).flat().includes(hq))
  const named={barrage:{fires:[{piece:artillery,points:6,target:cw[0]}]}}
  const unnamed=copy()
  positions(unnamed,itGuns)
  deny(unnamed,named,'12.24')
  const seen=reopen(t,JSON.stringify({...source,identified:{axis:[cw[0]]}}))
  positions(seen,itGuns)
  assert.deepEqual(JSON.parse(seen.save()).combat.numbering.cw.C3824.infantry,[cw[1]])
  assert.deepEqual(issue(seen,'axis',named),[{sealed:{side:'axis',step:'barrage'}}])
  roundTrip(seen)
  deny(back,{'gun-positions':{forward:itGuns}},'11.0')
  deny(back,{barrage:{fires:split}},'12.1x')
  const fire=(g,fires)=>{
    positions(g,itGuns)
    deny(g,{'gun-positions':{forward:[]}},'11.0')
    issue(g,'axis',{barrage:{fires}})
    const events=issue(g,'cw',{barrage:{fires:[]}})
    assert.ok(events.some(x=>x.campaign?.includes('32 ammunition for barrage')))
    roundTrip(g)
    return events.map(x=>x.barrage).filter(Boolean)
  }
  // Two pools of 3×6 + 1×5 = 23 each yield two points. A single
  // pooled 46 yields five, so splitting costs one actual point.
  const shots=fire(copy(),[...split,...gunHQs.map((piece,i)=>({piece,points:1,target:targets[i]}))])
  assert.deepEqual(shots.map(x=>x.target),targets)
  assert.deepEqual(shots.map(x=>[x.points,x.reading,x.result]),[[2,65,'pinned'],[2,24,'no-effect']])
  assert.equal(2*actual(3*6+5),4)
  assert.equal(actual(6*6+2*5),5)
  // Control a second firing hex adjacent to the same target.
  source.pieces[artillery].location.hex='C3924'
  delete source.pieces[artillery].attached_to
  const target=targets[0]
  const separate=fire(copy(),[{piece:artillery,points:6,target},...gunHQs.map(piece=>({piece,points:1,target}))])
  assert.deepEqual(separate.map(x=>x.points).sort(),[1,4])
  assert.ok(separate.every(x=>x.target===target))
})

test('5:08:09 | a withdrawal via C3925 pays four movement CP plus two contact CP',t=>{
  const g=attack(t)
  exchange(g,0)
  const original=g.save()
  assert.deepEqual(JSON.parse(original).rng,{seed:9,draws:4})
  const paths=JSON.parse(g.reachable('cw',JSON.stringify(cw),'retreat-before-assault')).ok
  assert.equal(g.save(),original)
  const direct=paths.find(x=>x.hex==='C3825')
  assert.deepEqual([direct.cp,direct.fuel,direct.path,direct.ends_in_zoc],[3,32,['C3825'],false])
  const route=paths.find(x=>x.hex==='C3924')
  assert.deepEqual([direct.break_off_cp,route.break_off_cp],[2,2])
  assert.deepEqual([direct.carrier_fuel,route.fuel,route.carrier_fuel],[9,32,9])
  assert.deepEqual([route.cp,route.path,route.ends_in_zoc],[6,['C3925','C3924'],true])
  const r=issue(g,'cw',{'retreat-before-assault':{pieces:cw,path:route.path}})
  assert.deepEqual(r.map(x=>x.moved).filter(Boolean).map(x=>x.cost),[2,2])
  assert.ok(r.some(x=>x.campaign?.includes('32 fuel for 4 movement CP')))
  assert.deepEqual(JSON.parse(g.save()).rng,{seed:9,draws:6})
  assert.ok(!r.some(x=>x['die-rolled']))
  assert.deepEqual(r.find(x=>x['broke-down'])['broke-down'],
    {percent:33,piece:cw[5],points:3,reading:65,weapon:'A9'})
  const after=g.state.logistics.cw
  assert.deepEqual(cw.slice(2).map(id=>after.units[id].fuel),[11,11,11,29])
  assert.deepEqual(after.vehicleFuel,[{hex:'C3924',origin:'cw',points:3,weapon:'A9',fuel:21}])
  const v=view(g)
  assert.ok(cw.every(id=>v.pieces[id].location.hex==='C3924'&&v.pieces[id].cp_spent===6))
  roundTrip(g)
})

test('5:04:49–5:05:13 | light trucks consume cargo and a nine-point emergency transfer costs both units three CP',t=>{
  const {s}=supplyPosition()
  s.sandfront.logistics.axis.units[tank].fuel=36
  const g=reopen(t,JSON.stringify(s))
  const act=id=>issue(g,'axis',{campaign:id})
  const deny=id=>{
    const before=g.save()
    const result=JSON.parse(g.apply('axis',JSON.stringify({campaign:id})))
    assert.ok(result.illegal)
    assert.equal(g.save(),before)
  }
  act('source-C3922')
  // An unmounted infantry battalion has no fuel tank to fill.
  assert.equal(g.state.logistics.axis.units[ix].fuel,0)
  deny('request-'+ix)
  act('request-'+tank)
  deny('siphon-'+artillery+'-10')
  const fuel=id=>g.state.logistics.axis.units[id].fuel
  assert.deepEqual([fuel(artillery),fuel(tank)],[17,36])
  act('siphon-'+artillery+'-9')
  assert.deepEqual([fuel(artillery),fuel(tank)],[8,45])
  const p=view(g).pieces
  assert.deepEqual([p[tank].cp_spent,p[artillery].cp_spent],[3,3])
  roundTrip(g)

  const before=JSON.parse(place(t).save())
  const light=before.sandfront.logistics.axis.trucks.find(x=>x.id==='T6')
  assert.deepEqual([light.count,light.fuel,light.cargo.fuel],[20,160,300])
  light.fuel=0
  const truck=reopen(t,JSON.stringify(before))
  const e=issue(truck,'axis',{move:{pieces:[hq],path:['C3822']}})
  assert.equal(e.find(x=>x.moved).moved.cost,1)
  const convoy=truck.state.logistics.axis.trucks.find(x=>x.id==='T6')
  assert.deepEqual([convoy.hex,convoy.fuel,convoy.cargo.fuel],['C3822',0,280])
  roundTrip(truck)
})

// 4:56:38. Repeat immediately after the narrated assault on a copy.
// Keep every loss, stock, CP and die position. Only this branch pursues.
function pursue(t,original){
  const g=reopen(t,original)
  assert.equal(view(g).pieces[hq].cp_spent,7)
  issue(g,'axis','end-segment')
  issue(g,'axis','end-segment')
  assert.equal(view(g).clock.segment,'movement')
  const advance={move:{pieces:[hq],path:['C3824']}}
  issue(g,'axis',advance)
  assert.deepEqual(view(g).pending['declare-zoc'].hexes,['C3825'])
  issue(g,'cw',{'declare-zoc':{exerting:['C3825']}})
  const step=issue(g,'axis',advance)
  assert.equal(step.find(x=>x.moved).moved.cost,1)
  assert.equal(view(g).pieces[hq].cp_spent,8)
  issue(g,'cw','pass')
  issue(g,'axis','end-segment')
  exchange(g,0)
  issue(g,'cw','pass')
  const v=view(g)
  const role=id=>({piece:id,close_assault:[{points:v.pieces[id].toe,...(cw.includes(id)?{}:{target:'C3825'})}]})
  issue(g,'axis',{'assign-forces':{assignments:foot.map(role)}})
  issue(g,'cw',{'assign-forces':{assignments:[role(cw[1])]}})
  issue(g,'axis',{assault:{target:'C3825'}})
  assert.ok(view(g).pending.losses)
  const end=issue(g,'axis','pass')
  const a=end.find(x=>x.assault).assault
  assert.deepEqual(sort(a.attackers),sort(foot))
  assert.deepEqual([a.basic,a.attacker_raw,a.defender_raw,a.column,a.probe],[1,28,22,'+1',false])
  assert.deepEqual([a.attacker.reading,a.defender.reading,a.attacker.raw_lost,a.defender.raw_lost],[34,56,2,0])
  assert.equal(view(g).pieces[hq].cp_spent,13)
  assert.equal(g.state.logistics.axis.trucks.find(x=>x.id==='T7').cargo.ammo,47)
  roundTrip(g)
}

// 6:15:53. This alternative starts AFTER the original 34/42 rolls,
// selected casualties and extra forward-gun losses, before the retreat.
function standAndPay(t,save){
  const g=reopen(t,save)
  const {raw,read,hexes}=view(g).pending['forced-retreat']
  assert.deepEqual([raw,read,hexes],[45,5,1])
  const due=Math.floor(raw*(read+10*hexes)/100)-Math.floor(raw*read/100)
  assert.equal(due,4)
  const tankBefore=view(g).pieces[cw[5]].toe
  assert.equal(tankBefore,7)
  const fuel=g.state.logistics.cw.units[cw[5]].fuel
  assert.deepEqual(issue(g,'cw','pass'),[{'losses-due':{points:due,side:'cw'}}])
  const ask=view(g).pending.losses.ask
  assert.equal(ask.needed,due)
  assert.equal(ask.options.find(x=>x.piece===cw[5]).rate,3)
  roundTrip(g)
  const paid=issue(g,'cw','pass')
  const buy=paid.find(x=>x['retreat-bought-out'])['retreat-bought-out']
  assert.deepEqual([sort(buy.pieces),buy.short],[sort(cw),1])
  assert.deepEqual(paid.find(x=>x['tanks-destroyed'])['tanks-destroyed'],
    {hex:'C3824',piece:cw[5],points:2,weapon:'A9'})
  const v=view(g)
  assert.equal(v.pieces[cw[5]].toe,tankBefore-2)
  assert.ok(cw.every(id=>v.pieces[id].location.hex==='C3824'&&v.pieces[id].cp_spent===3))
  assert.equal(g.state.logistics.cw.units[cw[5]].fuel,fuel)
  roundTrip(g)
}

test('6:15:45 | under §15.74 an engagement roll loses effect when the defender must retreat',t=>{
  const setup=JSON.parse(attack(t).save())
  const s=antiArmour(t,salvo(t,setup,true))
  s.sandfront.logistics.cw.dumps.C3824=stock(48)
  // Controlled counterfactual, not the continuous seed-9 sequence.
  // Align to 46/33 for morale, 65/24 for combat. Default losses here.
  s.rng.draws=0
  const g=reopen(t,JSON.stringify(s))
  let result=issue(g,'axis',{assault:{target:'C3824'}})
  for(let i=0;i<5&&view(g).pending?.losses;i++)result=issue(g,view(g).to_act,'pass')
  assert.deepEqual(result.filter(x=>x['die-rolled']).map(x=>x['die-rolled'].value),[46,33,65,24])
  const a=result.find(x=>x.assault).assault
  assert.deepEqual([a.attacker_raw,a.defender_raw,a.column,a.attacker.engaged,a.defender.retreat],
    [38,33,'+2',true,1])
  assert.ok(!result.some(x=>x.engaged))
  const v=view(g)
  assert.ok(all.every(id=>!v.pieces[id].engaged))
  const r=v.pending['forced-retreat']
  assert.deepEqual([sort(r.pieces),r.hexes,r.read],[sort(cw),1,10])
  roundTrip(g)
  const moved=issue(g,'cw',{retreat:{path:['C3825']}})
  assert.equal(moved.find(x=>x.moved).moved.cost,1)
  assert.ok(!moved.some(x=>x['contact-broken']))
  assert.ok(moved.some(x=>x.campaign?.includes('27 fuel at C3824')))
  const p=view(g).pieces
  assert.ok(cw.every(id=>p[id].location.hex==='C3825'&&p[id].cp_spent===4&&!p[id].engaged))
  roundTrip(g)
})

test('4:24:18 and 5:07:13 | air pins still allow defence, then contact and engagement give distinct exits',t=>{
  const s=JSON.parse(attack(t).save())
  // Peterhead is fictional. Use the shown road engagement, with air
  // pins imposed on IX, 1 KRRC and 3 RHA before either side allocates.
  s.sandfront.pins=[ix,cw[0],cw[4]]
  const g=reopen(t,JSON.stringify(s))
  const assign=assignments=>({'assign-forces':{assignments}})
  const refuse=(game,side,order,rule)=>{
    const saved=game.save()
    const result=JSON.parse(game.apply(side,JSON.stringify(order)))
    assert.equal(result.illegal?.case,rule)
    assert.ok(game.save()===saved)
  }
  assert.deepEqual(sort(g.pinned),sort(s.sandfront.pins))
  issue(g,'axis',{'gun-positions':{forward:[]}})
  issue(g,'cw',{'gun-positions':{forward:[cw[4]]}})
  for(const side of ['axis','cw'])issue(g,side,{barrage:{fires:[]}})
  issue(g,'cw','pass')
  const attackWith=(piece,points)=>assign([{piece,close_assault:[{points,target:'C3824'}]}])
  refuse(g,'axis',attackWith(ix,5),'41.9')
  issue(g,'axis',attackWith(tank,8))
  const defence={piece:cw[0],close_assault:[{points:6}]}
  refuse(g,'cw',assign([defence,{piece:cw[4],anti_armour:[{points:6}]}]),'41.92')
  issue(g,'cw',assign([defence]))
  const base=JSON.parse(g.save())
  assert.deepEqual(base.rng,{seed:9,draws:4})
  // Keep the first branch on the original stream. The second uses a
  // controlled alignment to force the alternative engagement result.
  for(const [draws,atk,def,engaged,price] of [[4,62,22,false,2],[9,55,64,true,4]]){
    const c=reopen(t,JSON.stringify({...base,rng:{seed:9,draws}}))
    let e=issue(c,'axis',{assault:{target:'C3824'}})
    for(let i=0;i<6&&view(c).pending?.losses;i++)e=issue(c,view(c).to_act,'pass')
    const a=e.find(x=>x.assault).assault
    assert.deepEqual([a.attacker.reading,a.defender.reading,a.attacker.engaged,a.defender.retreat],
      [atk,def,engaged,0])
    assert.deepEqual([a.attacker_raw,a.defender_raw],[8,24])
    assert.ok(e.some(x=>x['defender-fired']?.piece===cw[0]&&x['defender-fired'].points===6))
    const p=view(c).pieces
    assert.deepEqual([p[tank].cp_spent,p[tank].contact,p[tank].engaged],[7,!engaged,engaged])
    issue(c,'axis','end-segment')
    issue(c,'axis','end-segment')
    issue(c,'cw',{'declare-zoc':{exerting:['C3824']}})
    const exit=id=>({move:{pieces:[id],path:['C3822']}})
    refuse(c,'axis',exit(hq),'41.9')
    issue(c,'axis',{detach:{piece:tank}})
    assert.equal(view(c).pieces[tank].cp_spent,8)
    const out=issue(c,'axis',exit(tank))
    assert.equal(out.find(x=>x['contact-broken'])['contact-broken'].cost,price)
    assert.equal(out.find(x=>x.moved).moved.cost,1)
    const q=view(c).pieces
    assert.deepEqual([q[tank].location.hex,q[tank].cp_spent,q[ix].location.hex],['C3822',9+price,'C3823'])
    roundTrip(c)
  }
})

test('4:45:26–4:46:09 | six off-road defenders, five Axis SP and exactly one more battalion',t=>{
  const s=JSON.parse(place(t).save())
  assert.ok(cw.every(id=>s.pieces[id].location.hex==='C3824'&&s.pieces[id].off_road))
  assert.ok(force.every(id=>s.pieces[id].location.hex==='C3922'))
  assert.equal(s.pieces[tank].attached_to,hq)
  // Keep the unrelated opening British stock out of this controlled
  // vacancy check. No capture is part of the example.
  delete s.sandfront.logistics.cw.dumps.C3922
  for(const n of [1,2]){
    const ids=['unit:it:114th-infantry-bn','unit:it:116th-infantry-bn'].slice(0,n)
    const copy=structuredClone(s)
    for(const id of ids){
      const p=copy.pieces[id]
      assert.deepEqual([p.equivalent,p.toe],['battalion',5])
      p.location={hex:'C3822'}
      delete p.attached_to
    }
    const g=reopen(t,JSON.stringify(copy))
    const e=issue(g,'axis',{move:{pieces:ids,path:['C3922']}})
    assert.deepEqual(e.find(x=>x.moved).moved,{pieces:ids,cost:1,from:'C3822',to:'C3922'})
    if(n===1){
      issue(g,'axis','end-segment')
      assert.equal(view(g).clock.segment,'position-determination')
    }else{
      const before=g.save()
      const {illegal}=JSON.parse(g.apply('axis','"end-segment"'))
      assert.equal(illegal.case,'9.14')
      assert.match(illegal.reason,/C3922 holds 7 SP, over the clear ceiling of 6/)
      assert.ok(g.save()===before)
    }
    roundTrip(g)
  }
})

test('4:51:54–4:53:38 and 5:04:49 | integral gun transport, ammunition and refuelling dry tanks',t=>{
  const {s}=supplyPosition()
  const a=s.sandfront.logistics.axis
  assert.deepEqual([artillery,...gunHQs,at,tank,...foot].map(id=>a.units[id].ammo),
    [24,4,4,6,18,5,5,5,5,5,5])
  assert.equal(a.dumps.C3922.fuel,0)
  assert.deepEqual([a.units[artillery].fuel,a.units[tank].fuel],[17,45])
  a.units[tank].fuel=0
  const g=reopen(t,JSON.stringify(s))
  const order=campaign=>issue(g,'axis',{campaign})
  const deny=campaign=>{
    const save=g.save()
    assert.equal(JSON.parse(g.apply('axis',JSON.stringify({campaign}))).illegal.case,'48.0')
    assert.ok(save===g.save())
  }
  assert.equal(view(g).support.phase,'logistics')
  for(const id of [artillery,at,hq,...gunHQs]){
    assert.equal(view(g).pieces[id].carriable,undefined)
    assert.ok(!a.trucks.some(x=>x.rider===id))
    deny('dismount-'+id)
  }
  deny('fill-fuel-C3922')
  order('unload-T6')
  const log=()=>g.state.logistics.axis
  assert.equal(log().trucks.find(x=>x.id==='T6').cargo.fuel,0)
  assert.equal(log().dumps.C3922.fuel,300)
  roundTrip(g)
  order('fill-fuel-C3922')
  assert.deepEqual([log().dumps.C3922.fuel,log().units[artillery].fuel,log().units[tank].fuel],[254,18,45])
  deny('fill-fuel-C3922')
  roundTrip(g)

  // Isolate the guns on clear terrain to distinguish their transport
  // from separate trucks and tracked vehicles that can break down.
  const start=JSON.parse(place(t).save())
  // Filling the personal tank is distinct from paying a movement bill.
  // The unit can spend first-line cargo in its hex (§49.15–16).
  for(const attached of [false,true]){
    const dry=structuredClone(start)
    const stock=dry.sandfront.logistics.axis
    stock.units[tank].fuel=0
    const truck=stock.trucks.find(x=>x.id==='T6')
    assert.equal(truck.attached,hq)
    if(!attached)truck.attached=null
    const c=reopen(t,JSON.stringify(dry))
    const advance={move:{pieces:[hq],path:['C3822']}}
    if(attached){
      issue(c,'axis',advance)
      assert.equal(view(c).pieces[tank].location.hex,'C3822')
    }else{
      const before=c.save()
      const r=JSON.parse(c.apply('axis',JSON.stringify(advance)))
      assert.equal(r.illegal.case,'49.16')
      assert.ok(c.save()===before)
    }
    const after=c.state.logistics.axis
    assert.equal(after.units[tank].fuel,0)
    assert.equal(after.trucks.find(x=>x.id==='T6').cargo.fuel,attached?291:300)
    roundTrip(c)
  }

  const gun=start.pieces[artillery]
  delete gun.attached_to
  gun.location={hex:'C2020'}
  const solo=reopen(t,JSON.stringify(start))
  const gunStore=()=>solo.state.logistics.axis.units[artillery]
  assert.deepEqual(gunStore().waterReceipt,[{from:'T6',amount:6}])
  assert.equal(gunStore().fuel,17)
  const path=['C2021','C2020','C2021','C2020']
  issue(solo,'axis',{move:{pieces:[artillery],path}})
  assert.equal(gunStore().fuel,5)
  const close=issue(solo,'axis','end-segment')
  assert.ok(!close.some(x=>x['broke-down']))
  assert.deepEqual(JSON.parse(solo.save()).rng,start.rng)
  const p=view(solo).pieces[artillery]
  assert.deepEqual([p.cp_spent,p.breakdown_halves,p.breakdown_checked,p.toe],[8,32,2,6])
  roundTrip(solo)
})

test('5:26:17 and 5:43:51 | the first regiment loses its only gun, 1 KRRC can retreat until collapse',t=>{
  const state=JSON.parse(attack(t).save())
  const g=reopen(t,JSON.stringify(state))
  issue(g,'axis',{'gun-positions':{forward:itGuns}})
  issue(g,'cw',{'gun-positions':{forward:[cw[4]]}})
  const target='blind:C3823:gun:1'
  assert.equal(g.raw.barrageUnit('cw',target),gunHQs[0])
  issue(g,'axis',{barrage:{fires:[]}})
  const events=issue(g,'cw',{barrage:{fires:[{piece:cw[3],points:6,target}]}})
  const shot=events.find(x=>x.barrage).barrage
  assert.deepEqual([shot.points,shot.reading,shot.result],[7,65,{lose:1}])
  assert.deepEqual(events.find(x=>x.losses).losses,{piece:gunHQs[0],points:1,toe:0})
  const p=view(g).pieces[gunHQs[0]]
  assert.deepEqual([p.kind,p.location.hex,p.attached_to,p.toe,p.weapons[0].points],['hq','C3823',hq,0,0])
  roundTrip(g)

  // Branch before the barrage again and keep the DP tally fixed.
  const fresh=reopen(t,JSON.stringify(state))
  exchange(fresh,0)
  const s=JSON.parse(fresh.save())
  assert.equal(s.ruleset['R-001'],1)
  const order={'retreat-before-assault':{pieces:[cw[0]],path:['C3825']}}
  for(const level of [-25,-26]){
    s.pieces[cw[0]].cohesion={level,dp_tally:26}
    const c=reopen(t,JSON.stringify(s))
    if(level===-25){
      issue(c,'cw',order)
      assert.equal(view(c).pieces[cw[0]].location.hex,'C3825')
    }else{
      const save=c.save()
      const {illegal}=JSON.parse(c.apply('cw',JSON.stringify(order)))
      assert.equal(illegal.case,'6.26')
      assert.match(illegal.reason,/cohesion -26/)
      assert.ok(save===c.save())
    }
    roundTrip(c)
  }
})

test('5:49:09–5:55:43 | GT63 activates the 75/27, the same shot cannot destroy unarmoured guns',t=>{
  const setup=JSON.parse(attack(t).save())
  const assign=assignments=>({'assign-forces':{assignments}})
  const target='C3824'
  const atFire=(piece,points)=>({piece,anti_armour:[{points,target}]})
  const refuse=(g,order,rule)=>{
    const before=g.save()
    const {illegal}=JSON.parse(g.apply('axis',JSON.stringify(order)))
    assert.equal(illegal.case,rule)
    assert.ok(g.save()===before)
    return illegal.reason
  }
  // Keep the example roster and stocks. Change the turn solely to test
  // the weapon footnote. No GT62 or GT63 scenario placement is implied.
  for(const [turn,gunsOnly] of [[62,false],[63,false],[63,true]]){
    const s=structuredClone(setup)
    s.clock.game_turn=turn
    if(gunsOnly){
      for(const id of cw)if(id!==cw[4])s.pieces[id].location.hex='C2020'
      for(const x of s.sandfront.logistics.cw.trucks)
        if(x.hex===target&&x.attached!==cw[4])x.hex='C2020'
    }
    const g=reopen(t,JSON.stringify(s))
    issue(g,'axis',{'gun-positions':{forward:itGuns}})
    issue(g,'cw',{'gun-positions':{forward:[cw[4]]}})
    for(const side of ['axis','cw'])issue(g,side,{barrage:{fires:[]}})
    issue(g,'cw','pass')
    for(const id of gunHQs)assert.match(refuse(g,assign([atFire(id,1)]),'14.0'),/no anti-armour rating/)
    const plan=assign([atFire(artillery,6),{piece:viii,close_assault:[{points:5,target}]}])
    if(turn===62){
      assert.match(refuse(g,plan,'14.0'),/no anti-armour rating/)
      continue
    }
    issue(g,'axis',plan)
    const piece=gunsOnly?cw[4]:cw[5]
    const events=issue(g,'cw',assign([{piece,close_assault:[{points:gunsOnly?6:7}]}]))
    assert.deepEqual(events.find(x=>x['anti-armour'])['anti-armour'],
      {damage:4,points:1,reading:65,shift:0,side:'axis',target})
    assert.equal(view(g).pieces[cw[4]].toe,6)
    const losses=events.filter(x=>x.losses).map(x=>x.losses)
    assert.deepEqual(losses,gunsOnly?[]:[{piece:cw[5],points:4,toe:3}])
    const release=points=>({'release-anti-armour':{piece:artillery,target,points}})
    refuse(g,release(4),'14.23')
    if(gunsOnly){
      assert.equal(JSON.parse(g.save()).combat.no_armour[target],3)
      const freed=issue(g,'axis',release(3))
      assert.equal(freed[0]['anti-armour-released'].points,3)
    }else refuse(g,release(3),'14.23')
    roundTrip(g)
  }
})

test('5:54:13 | three of eight CV33 probe, exactly half engages and pays to break contact',t=>{
  const setup=attack(t).save()
  const assign=(piece,x)=>({'assign-forces':{assignments:[{piece,close_assault:[x]}]}})
  const costs=[]
  for(const points of [3,4]){
    const probe=points===3
    const g=reopen(t,setup)
    assert.equal(view(g).pieces[tank].toe,8)
    exchange(g,0)
    issue(g,'cw','pass')
    issue(g,'axis',assign(tank,{points,target:'C3824'}))
    issue(g,'cw',assign(cw[0],{points:6}))
    // Controlled stream position in both copies. The attacking result
    // includes engagement, and neither side is forced out of its hex.
    const s=JSON.parse(g.save())
    s.rng.draws=9
    const x=reopen(t,JSON.stringify(s))
    let events=issue(x,'axis',{assault:{target:'C3824'}})
    for(let i=0;i<8&&view(x).pending?.losses;i++)events=issue(x,view(x).to_act,'pass')
    const a=events.find(e=>e.assault).assault
    assert.deepEqual([a.attacker_raw,a.defender_raw,a.basic,a.shifts,a.column,a.probe],
      [points,24,-2,-8,'-11',probe])
    assert.deepEqual([a.attacker.reading,a.attacker.engaged,a.attacker.retreat,a.defender.reading,a.defender.retreat],
      [55,true,0,64,0])
    const p=view(x).pieces[tank]
    assert.deepEqual([p.toe,p.cp_spent,p.contact,p.engaged],[7,probe?4:7,false,!probe])
    issue(x,'axis','end-segment')
    issue(x,'axis','end-segment')
    const y=reopen(t,x.save())
    issue(y,'cw',{'declare-zoc':{exerting:['C3824']}})
    const defenders={[cw[0]]:'C3824',[cw[1]]:'C3824'}
    const marked=probe?{...defenders,[tank]:'C3823'}:{}
    assert.deepEqual(JSON.parse(y.save()).probe_exit??{},marked)
    assert.deepEqual([tank,viii].map(id=>view(y).pieces[id].contact),[!probe,true])
    // VIII shared C3823 without joining. In its own copy it pays two
    // to leave contact on either branch, with no effect on the tank.
    const side=reopen(t,y.save())
    issue(side,'axis',{detach:{piece:viii}})
    const bystander=issue(side,'axis',{move:{pieces:[viii],path:['C3822']}})
    assert.deepEqual(bystander.find(e=>e['contact-broken'])['contact-broken'],{piece:viii,cost:2})
    assert.equal(view(side).pieces[viii].cp_spent,probe?8:11)
    assert.deepEqual(JSON.parse(side.save()).probe_exit??{},marked)
    issue(y,'axis',{detach:{piece:tank}})
    assert.equal(view(y).pieces[tank].cp_spent,probe?5:8)
    const z=reopen(t,y.save())
    const route=JSON.parse(z.reachable('axis',JSON.stringify([tank]),'move')).ok.find(r=>r.hex==='C3822')
    assert.deepEqual(route.path,['C3822'])
    const out=issue(z,'axis',{move:{pieces:[tank],path:route.path}})
    assert.deepEqual(out.find(e=>e.moved).moved,{cost:1,from:'C3823',pieces:[tank],to:'C3822'})
    const breaks=out.map(e=>e['contact-broken']).filter(Boolean)
    assert.deepEqual(JSON.parse(z.save()).probe_exit??{},probe?defenders:{})
    costs.push([points,route.break_off_cp,route.cp,breaks,view(z).pieces[tank].cp_spent])
    roundTrip(z)
  }
  // A probe waives breaking contact on the next move (§15.93).
  // No break-off is serialized as an absent optional field in reach.rs.
  assert.deepEqual(costs,[[3,undefined,1,[],6],[4,4,5,[{piece:tank,cost:4}],13]])
})

test('6:21:30 | 65/17 and 75/27 both absorb two when committed, either regimental HQ can lose its gun',t=>{
  const setup=JSON.parse(attack(t).save())
  const s=antiArmour(t,salvo(t,setup,true))
  // Same controlled assault as above. Here each regimental gun takes
  // the additional point in turn, leaving the six 75/27s intact.
  s.sandfront.logistics.cw.dumps.C3824=stock(48)
  s.rng.draws=77
  const g=reopen(t,JSON.stringify(s))
  issue(g,'axis',{assault:{target:'C3824'}})
  const take=(game,side,id,points)=>{
    const option=view(game).pending.losses.ask.options.find(o=>o.piece===id)
    return issue(game,side,{'take-losses':{losses:[{...option,points}]}})
  }
  take(g,'axis',viii,2)
  take(g,'cw',cw[1],1)
  const {needed,options}=view(g).pending.losses.ask
  assert.equal(needed,1)
  const guns=[...gunHQs,artillery].map(id=>options.find(o=>o.piece===id))
  assert.deepEqual(guns.map(o=>weapon(o.weapon).vulnerability),[3,3,4])
  assert.deepEqual(guns.map(o=>o.rate),[2,2,2])
  for(const id of gunHQs){
    const x=reopen(t,g.save())
    const out=take(x,'axis',id,1)
    assert.deepEqual(out.find(e=>e.losses?.piece===id).losses,{piece:id,points:1,toe:0})
    const a=out.find(e=>e.assault).assault
    assert.deepEqual([a.attacker.reading,a.defender.reading,a.attacker.raw_lost,a.attacker.toe_lost],[34,42,2,3])
    const p=view(x).pieces
    assert.deepEqual([p[id].location.hex,p[id].weapons[0].points,p[artillery].toe],['C3823',0,6])
    assert.equal(p[gunHQs.find(x=>x!==id)].toe,1)
    roundTrip(x)
  }
})

test('6:23:08 | a collapsed VIII yields one prisoner per infantry point, tanks and artillery yield equipment',t=>{
  const start=Game.newGame('grazianis-offensive',3n)
  t.after(()=>start.free())
  LandOrders.deploy(start)
  issue(start,'axis',{'declare-initiative':{player_a:'cw'}})
  for(let i=0;i<10&&view(start).clock.segment!=='movement';i++)issue(start,view(start).to_act,'pass')
  assert.equal(view(start).clock.segment,'movement')
  const base=JSON.parse(start.save())
  // Move one counter into the path of 1 KRRC in each controlled copy.
  // Strength and cohesion are set before play. Every capture follows an order.
  for(const [id,toe,level,equipment] of [
    [viii,5,-25],[viii,5,-26],[viii,1,-26],
    [artillery,6,-26,'captured artillery'],[tank,9,-26,'captured tank']
  ]){
    const s=structuredClone(base)
    const p=s.pieces[id]
    p.location.hex='C3925'
    p.toe=toe
    p.cohesion={level,dp_tally:26}
    const g=reopen(t,JSON.stringify(s))
    const out=issue(g,'cw',{move:{pieces:[cw[0]],path:['C3923','C3924']}})
    const v=view(g)
    assert.deepEqual([v.pieces[cw[0]].location.hex,v.pieces[cw[0]].cp_spent],['C3924',4])
    const held=level===-26&&!equipment?toe:0
    assert.equal(v.prisoners?.cw?.C3924??0,held)
    assert.deepEqual(out.flatMap(e=>e.surrendered?.pieces||[]),level===-26?[id]:[])
    assert.deepEqual(out.find(e=>e['prisoners-taken'])?.['prisoners-taken'],
      held?{side:'cw',hex:'C3924',points:held}:undefined)
    assert.deepEqual(out.find(e=>e['equipment-captured'])?.['equipment-captured'],
      equipment?{side:'cw',hex:'C3924',points:toe,weapon:equipment}:undefined)
    if(level===-26)assert.equal(v.pieces[id].location,'eliminated')
    else assert.equal(v.pieces[id].location.hex,'C3925')
    roundTrip(g)
  }
})

test('6:06:47–6:12:01 | the two named battalions and the six actual defenders both average to +2',t=>{
  const base=antiArmour(t,salvo(t,JSON.parse(attack(t).save()),true))
  base.sandfront.logistics.cw.dumps.C3824=stock(48)
  base.rng.draws=77
  const morale=s=>cw.map(id=>s.pieces[id].morale)
  const actual=morale(base)
  assert.deepEqual(actual,[2,1,2,1,2,2])
  assert.equal(base.pieces[hq].morale,-2)
  assert.deepEqual(cw.map(id=>base.pieces[id].equivalent),Array(6).fill('battalion'))
  assert.deepEqual(cw.map(id=>base.pieces[id].cohesion.level),Array(6).fill(0))
  assert.equal((actual[1]+actual[5])/2,1.5)
  assert.equal(actual.reduce((a,b)=>a+b)/6,10/6)
  // Isolate the size shift, then vary the ratings at half a point.
  // A single +3 among six equals +0.5. Each of the six changes the
  // outcome, including pinned 1 KRRC and the artillery in the rear.
  const trials=[
    [-2,actual,0,'+2'],[0,Array(6).fill(0),4,'+7'],
    [-2,[0,1,0,0,0,2],1,'+3'],[-2,[0,1,0,0,0,1],2,'+4'],
    ...cw.map(id=>[-2,cw.map(x=>x===id?3:0),1,'+3'])
  ]
  for(const [axis,ratings,shifts,column] of trials){
    const s=structuredClone(base)
    s.pieces[hq].morale=axis
    cw.forEach((id,i)=>s.pieces[id].morale=ratings[i])
    const g=Game.load(JSON.stringify(s))
    try{
      let out=issue(g,'axis',{assault:{target:'C3824'}})
      for(let i=0;i<6&&view(g).pending?.losses;i++)out=issue(g,view(g).to_act,'pass')
      const rolls=out.map(e=>e['die-rolled']).filter(Boolean)
      assert.deepEqual(rolls.map(r=>r.value),[32,25,34,42])
      assert.deepEqual(rolls.slice(0,2).map(r=>r.purpose),[hq,cw[0]].map(id=>'morale of '+id))
      const a=out.find(e=>e.assault).assault
      assert.deepEqual([a.attacker_raw,a.defender_raw,a.basic,a.shifts,a.column],[38,33,2,shifts,column])
      if(ratings===actual){
        issue(g,'cw',{retreat:{path:['C3825']}})
        const v=view(g)
        assert.deepEqual(morale(v),actual)
        assert.equal(v.pieces[hq].morale,-2)
        for(const id of a.attackers){
          assert.equal(v.pieces[id].cohesion.level,3)
          assert.equal(v.pieces[id].morale,base.pieces[id].morale)
        }
        roundTrip(g)
      }
    }finally{g.free()}
  }
})

test('5:01:53 | voluntary barrage and anti-armour fire cost a DP after release from II',t=>{
  const setup=JSON.parse(attack(t).save())
  // Isolate the release status at the first gun decision. The preceding
  // march and the actual stocks are identical to the engagement above.
  for(const released of ['I','II']){
    const s=structuredClone(setup)
    for(const id of [at,artillery])s.pieces[id].released=released
    const g=reopen(t,JSON.stringify(s))
    issue(g,'axis',{'gun-positions':{forward:itGuns}})
    issue(g,'cw',{'gun-positions':{forward:[cw[4]]}})
    issue(g,'axis',{barrage:{fires:[{piece:artillery,points:5,target:'blind:C3824:infantry:1'}]}})
    const barrage=issue(g,'cw',{barrage:{fires:[]}})
    const penalties=events=>events.map(e=>e.disorganised).filter(Boolean)
    const expected=piece=>released==='II'?[{piece,dp:1,level:-1}]:[]
    assert.deepEqual(penalties(barrage),expected(artillery))
    assert.equal(barrage.find(x=>x.barrage).barrage.reading,65)
    issue(g,'cw','pass')
    const assign=assignments=>({'assign-forces':{assignments}})
    const target='C3824'
    issue(g,'axis',assign([
      {piece:viii,close_assault:[{points:5,target}]},
      {piece:at,anti_armour:[{points:2,target}]}
    ]))
    const result=issue(g,'cw',assign([{piece:cw[5],close_assault:[{points:7}]}]))
    assert.deepEqual(penalties(result),expected(at))
    assert.equal(result.find(e=>e['anti-armour'])['anti-armour'].side,'axis')
    const units=JSON.parse(g.save()).pieces
    for(const id of [at,artillery]){
      assert.equal(!!units[id].released_disorganised,released==='II')
      assert.equal(units[id].cohesion.dp_tally,released==='II'?1:0)
    }
    roundTrip(g)
  }
})

test('6:04:08, 6:05:15 | the unpinned 1 KRRC adds twelve raw strength and supports the seventh A9',t=>{
  // Controlled alternative. Withhold Axis fire, retain both British shots
  // and their dice and keep all unmodified anti-armour assignments.
  const s=JSON.parse(attack(t).save())
  s.rng.draws=109698
  const g=reopen(t,JSON.stringify(s))
  issue(g,'axis',{'gun-positions':{forward:itGuns}})
  issue(g,'cw',{'gun-positions':{forward:[cw[4]]}})
  issue(g,'axis',{barrage:{fires:[]}})
  const events=issue(g,'cw',{barrage:{fires:[
    {piece:cw[3],points:6,target:'blind:C3823:infantry:2'},
    {piece:cw[2],points:6,target:'blind:C3823:infantry:4'}
  ]}})
  const shots=events.map(e=>e.barrage).filter(Boolean)
  assert.deepEqual(shots.map(b=>[b.reading,b.result]),[[46,'pinned'],[32,'no-effect']])
  assert.deepEqual(JSON.parse(g.save()).combat.pinned,[ix])
  issue(g,'cw','pass')
  const unpinned=antiArmour(t,JSON.parse(g.save()))
  unpinned.sandfront.logistics.cw.dumps.C3824=stock(48)
  unpinned.rng.draws=77
  const fight=reopen(t,JSON.stringify(unpinned))
  let result=issue(fight,'axis',{assault:{target:'C3824'}})
  for(let i=0;i<5&&view(fight).pending?.losses;i++)result=issue(fight,view(fight).to_act,'pass')
  const a=result.find(e=>e.assault).assault
  assert.deepEqual(result.filter(x=>x['die-rolled']).map(x=>x['die-rolled'].value),[32,25,34,42])
  checkColumns(a)
  assert.deepEqual([a.attacker_raw,a.defender_raw,a.basic,a.shifts,a.column],[38,45,-1,0,'-1'])
  assert.deepEqual([a.attacker.pct,a.attacker.raw_lost,a.attacker.toe_lost],[10,4,5])
  assert.deepEqual([a.defender.pct,a.defender.raw_lost,a.defender.retreat],[5,2,0])
  roundTrip(fight)
})

test('4:51:20 | the opening 1st Libyan trucks carry four battalions and refuse a fifth',t=>{
  const g=reopen(t,JSON.stringify(opening()))
  const start=view(g).pieces
  assert.ok(foot.every(id=>start[id].location.hex==='C4020'))
  const offers=()=>view(g).support.commands.map(c=>c.id)
  const assigned=()=>g.state.logistics.axis.trucks.filter(x=>x.attached===hq||foot.includes(x.rider))
  assert.deepEqual(assigned().map(x=>[x.id,x.type,x.count]),[['T6','light',10],['T7','medium',15]])
  issue(g,'axis',{campaign:'source-C4020'})
  const mount=(i,id)=>'mount-'+foot[i]+'-'+id
  // T6 still carries the division's remaining water.
  assert.equal(assigned()[0].cargo.water,92)
  assert.equal(offers().includes(mount(0,'T6')),false)
  issue(g,'axis',{campaign:'unload-T6'})
  for(const [i,id] of ['T6','T7','T7','T7'].entries()){
    const campaign=mount(i,id)
    assert.ok(offers().includes(campaign))
    issue(g,'axis',{campaign})
  }
  const vehicles=assigned()
  assert.equal(vehicles.length,4)
  assert.deepEqual(foot.slice(0,4).map(id=>{
    const t=vehicles.find(x=>x.rider===id)
    return [t.type,t.count]
  }),[['light',10],['medium',5],['medium',5],['medium',5]])
  const {pieces}=view(g)
  assert.deepEqual(foot.map(id=>pieces[id].toe),[5,5,5,5,5,5])
  assert.deepEqual(foot.map(id=>pieces[id].motorised??0),[5,5,5,5,0,0])
  const save=g.save()
  for(const i of [4,5])for(const id of ['T6','T7']){
    const campaign=mount(i,id)
    assert.equal(offers().includes(campaign),false)
    const result=JSON.parse(g.apply('axis',JSON.stringify({campaign})))
    assert.equal(result.illegal.case,'48.0')
    assert.ok(g.save()===save,'refused mount changed the position')
  }
  roundTrip(g)
})

function assignArmour(g,pinned,role){
  const axis=[...foot.filter(id=>id!==ix).map(id=>role(id,5)),role(tank,8),role(artillery,6),
    ...gunHQs.map(id=>role(id,1)),role(at,2,'anti_armour')]
  const defence=[role(cw[1],6),role(cw[5],7),role(cw[4],6,'anti_armour')]
  if(!pinned.includes(cw[0]))defence.unshift(role(cw[0],6))
  const commit=(side,assignments)=>issue(g,side,{'assign-forces':{assignments}})
  assert.deepEqual(commit('axis',axis),[{sealed:{side:'axis',step:'assign-forces'}}])
  return commit('cw',defence)
}

test('5:58:34 | three damage remove three CV33s, one M14/41 or one Matilda',t=>{
  const base=salvo(t,JSON.parse(attack(t).save()),true)
  const protection=['CV 33(L3/35)','M14/41','A9 Cruiser','Matilda Mk.II'].map(x=>weapon(x).armour_protection)
  assert.deepEqual(protection,[1,3,1,6])
  // Controlled substitutions at the fire step only. For protection above
  // three use the British target and another measured pair of dice.
  for(const [draws,it,uk,readings,loss] of [
    [496,'CV33','A9',[[24,0],[42,3]],[3,0]],
    [496,'M14/41','A9',[[24,0],[42,3]],[1,0]],
    [13,'CV33','A9',[[55,3],[64,6]],[6,3]],
    [13,'CV33','Matilda',[[55,3],[64,6]],[6,1]]
  ]){
    const s=structuredClone(base)
    s.pieces[tank].weapons=[{weapon:it,points:8}]
    s.pieces[cw[5]].weapons=[{weapon:uk,points:7}]
    s.sandfront.logistics.axis.dumps.C3823=stock(16)
    s.rng.draws=draws
    const g=reopen(t,JSON.stringify(s))
    const role=(piece,points,action='close_assault')=>({
      piece,[action]:[{points,...(force.includes(piece)?{target:'C3824'}:{})}]
    })
    const events=assignArmour(g,s.combat.pinned,role)
    const fire=events.flatMap(e=>e['anti-armour']?[e['anti-armour']]:[])
    assert.deepEqual(fire.map(e=>[e.side,e.points,e.shift]),[['axis',1,0],['cw',2,0]])
    assert.deepEqual(fire.map(e=>[e.reading,e.damage]),readings)
    const {pieces,destroyed_tanks}=JSON.parse(g.save())
    assert.deepEqual([pieces[tank].toe,pieces[cw[5]].toe],[8-loss[0],7-loss[1]])
    assert.deepEqual(destroyed_tanks.C3823,[{side:'axis',nation:'it',weapon:it,points:loss[0]}])
    assert.deepEqual(destroyed_tanks.C3824,loss[1]?[{side:'cw',nation:'cw',weapon:uk,points:loss[1]}]:undefined)
    roundTrip(g)
  }
})

test('5:32:32–5:36:45 | one barrage pool converts the sum of the raw gun strengths once',t=>{
  const s=JSON.parse(attack(t).save())
  for(const id of gunHQs)s.sandfront.logistics.axis.units[id].ammo=4
  const g=reopen(t,JSON.stringify(s))
  issue(g,'axis',{'gun-positions':{forward:itGuns}})
  issue(g,'cw',{'gun-positions':{forward:[]}})
  const target='blind:C3824:infantry:1'
  assert.equal(g.raw.barrageUnit('axis',target),cw[0])
  const saved=g.save()
  const regiment=weapon('75/27 Gun').barrage,hqGun=weapon('65/17 Gun').barrage
  assert.deepEqual([regiment,hqGun],[6,5])
  // The single HQ is half an actual point. Adding just one regimental
  // point makes 11 raw and one actual, where rounding each would give two.
  for(let guns=0;guns<=6;guns++)for(let hqs=0;hqs<=2;hqs++){
    if(guns+hqs===0)continue
    const copy=Game.load(saved)
    try{
      const fires=gunHQs.slice(0,hqs).map(piece=>({piece,points:1,target}))
      if(guns)fires.unshift({piece:artillery,points:guns,target})
      issue(copy,'axis',{barrage:{fires}})
      const result=issue(copy,'cw',{barrage:{fires:[]}})
      const shots=result.flatMap(e=>e.barrage?[e.barrage]:[])
      const raw=guns*regiment+hqs*hqGun
      assert.deepEqual(shots.map(x=>[x.target,x.points,x.reading]),[[target,actual(raw),65]],raw+' raw')
      assert.ok(result.some(e=>e.campaign?.includes(' '+4*(guns+hqs)+' ammunition for barrage')))
      if(raw===11||raw===35||raw===46)roundTrip(copy)
    }finally{copy.free()}
  }
})

test('5:17:30 | a quarter of nine CV33s leaves three breakdowns on the approach to C3824',t=>{
  const g=place(t)
  const step=(...path)=>issue(g,'axis',{move:{pieces:[hq],path}})
  step('C3822','C3823')
  issue(g,'cw',{'declare-zoc':{exerting:['C3824']}})
  step('C3823')
  issue(g,'cw','pass')
  const s=JSON.parse(g.save())
  assert.deepEqual([s.pieces[tank].toe,s.pieces[tank].breakdown_halves],[9,8])
  // Same encounter. Only the next two dice change in the alternatives.
  for(const [draws,reading,percent,points] of [[s.rng.draws,33,10,1],[13,55,10,1],[109696,62,25,3]]){
    const branch=reopen(t,JSON.stringify({...s,rng:{...s.rng,draws}}))
    const result=issue(branch,'axis','end-segment')
    assert.deepEqual(result.map(x=>x['broke-down']).filter(Boolean),
      [{piece:tank,reading,percent,points,weapon:'CV33'}])
    const saved=JSON.parse(branch.save())
    assert.equal(saved.pieces[tank].toe,9-points)
    assert.deepEqual(saved.broken_down.C3823,[{side:'axis',nation:'it',weapon:'CV33',points,this_stage:points}])
    roundTrip(branch)
  }
})

function checkColumns(a){
  // Read both loss rows in the attacker's final column, even on defence.
  const table=data('tables/close-assault-results')
  for(const side of ['attacker','defender']){
    const {reading,pct}=a[side]
    const band=table.losses[side][pct][a.column]
    assert.ok(reading>=band.from&&reading<=band.to)
  }
}

test('5:56:10 | CV33s cannot fire anti-armour, each A9 contributes three raw points',t=>{
  const s=salvo(t,JSON.parse(attack(t).save()),true)
  // Substitute A9 fire for the British guns, with a local ammunition stock.
  // Keep the same 42 by skipping the Italian AT shot in the dice window.
  s.sandfront.logistics.cw.dumps.C3824=stock(48)
  s.rng.draws=498
  const target='C3824'
  const assign=assignments=>({'assign-forces':{assignments}})
  const saved=JSON.stringify(s)
  for(const [points,damage] of [[1,0],[2,2],[4,2],[5,3],[7,3]]){
    const g=reopen(t,saved)
    const before=g.save()
    const denied=assign([{piece:tank,anti_armour:[{points:8,target}]}])
    const {illegal}=JSON.parse(g.apply('axis',JSON.stringify(denied)))
    assert.equal(illegal.case,'14.0')
    assert.match(illegal.reason,/no anti-armour rating/)
    assert.ok(g.save()===before)
    issue(g,'axis',assign([{piece:tank,close_assault:[{points:8,target}]}]))
    const result=issue(g,'cw',assign([
      {piece:cw[1],close_assault:[{points:6}]},
      {piece:cw[5],anti_armour:[{points}]}
    ]))
    assert.deepEqual(result.map(e=>e['anti-armour']).filter(Boolean),
      [{side:'cw',target,points:actual(3*points),reading:42,shift:0,damage}])
    const out=JSON.parse(g.save())
    assert.equal(out.pieces[tank].toe,8-damage)
    assert.deepEqual(out.destroyed_tanks?.C3823,damage?[{side:'axis',nation:'it',weapon:'CV33',points:damage}]:undefined)
    if(points===1||points===7)roundTrip(g)
  }
})

test('6:17:08 | 64 reserve rounds become 48, yet the full attack costs 63',t=>{
  const base=salvo(t,JSON.parse(attack(t).save()),true)
  const target='C3824'
  // The five-tank branch is a different declaration, not a refund on
  // the three lost tanks. Align every British return shot to the same 42.
  for(const [committed,fire,total] of [[8,true,63],[8,false,57],[5,false,51]]){
    const s=structuredClone(base)
    // Fifteen medium trucks carry 60. Stage the extra four at the hex.
    s.sandfront.logistics.axis.dumps.C3823=stock(4)
    s.rng.draws=fire?496:498
    const g=reopen(t,JSON.stringify(s))
    const role=(piece,points,action='close_assault')=>({piece,[action]:[{points,...(force.includes(piece)?{target}:{})}]})
    const axis=[...foot.filter(id=>id!==ix).map(id=>role(id,5)),role(tank,committed),role(artillery,6),...gunHQs.map(id=>role(id,1))]
    if(fire)axis.push(role(at,2,'anti_armour'))
    const defence=[role(cw[1],6),role(cw[5],7),role(cw[4],6,'anti_armour')]
    issue(g,'axis',{'assign-forces':{assignments:axis}})
    const events=issue(g,'cw',{'assign-forces':{assignments:defence}})
    const out=JSON.parse(g.save()),read=v=>{
      const l=v.sandfront.logistics.axis
      return [l.units[tank].ammo,l.units[at].ammo,l.dumps.C3823?.ammo,...l.trucks.filter(x=>x.hex==='C3823'&&x.type==='medium').map(x=>x.cargo.ammo)]
    }
    assert.deepEqual(read(s),[18,6,4,60])
    assert.deepEqual(read(out),[18-2*committed,fire?0:6,0,48])
    for(const id of foot){
      assert.equal(s.sandfront.logistics.axis.units[id].ammo,5)
      assert.equal(out.sandfront.logistics.axis.units[id].ammo,id===ix?5:0)
    }
    assert.equal(total,25+2*(committed+8)+(fire?6:0))
    assert.ok(events.some(e=>e.campaign==='AXIS · '+total+' ammunition for combat (§50.2).'))
    const shot=events.map(e=>e['anti-armour']).find(e=>e?.side==='cw')
    assert.deepEqual([shot.reading,shot.damage,out.pieces[tank].toe],[42,3,5])
    roundTrip(g)
  }
})
