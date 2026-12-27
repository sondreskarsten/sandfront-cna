// Ground-audit probes, independent of browser saves. Run from the extracted release.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Game,LandOrders} from '../land-runtime.mjs'

const data = name => JSON.parse(readFileSync(new URL('../vendor/cna/data/'+name+'.json',import.meta.url)))
const read = g => JSON.parse(g.view())
function open(t,seed=7n) {
  const g=Game.combinedGame('grazianis-offensive',seed)
  t.after(()=>g.free())
  LandOrders.deploy(g)
  return g
}
function play(g,v,order=LandOrders.candidates(g,v)[0].order) {
  const answer=JSON.parse(g.apply(v.to_act,JSON.stringify(order)))
  assert.ok(answer.ok,JSON.stringify({order,error:answer.illegal}))
  return answer.ok
}
test('O · actual order of battle, example hexes and table arithmetic', t=>{
  const g=open(t), p=read(g).pieces, save=JSON.parse(g.save())
  const cw=id=>p['unit:cw:'+id], it=id=>p['unit:it:'+id]
  for (const id of ['1-krrc','3-cldgds','4-rha','7-med','3-rha','1-rtr']) assert.equal(cw(id).equivalent,'battalion')
  assert.equal(cw('1-rtr').location.hex,'C3520')
  assert.deepEqual(save.pieces['unit:cw:1-rtr'].weapons,[{weapon:'A9',points:7}])
  assert.deepEqual(save.pieces['unit:cw:3-rha'].weapons,[{weapon:'2-pounders',points:6}])
  const hq=it('1st-libyan-infantry-hq')
  assert.equal(hq.location.hex,'C4020')
  const sub=Object.values(p).filter(u=>u.parent===hq.id&&u.kind==='hq')
  const foot=Object.values(p).filter(u=>sub.some(r=>r.id===u.parent))
  assert.equal(sub.length,2)
  assert.equal(foot.length,6)
  assert.ok(foot.every(u=>u.toe===5&&u.cpa==='10'))
  for (const id of ['1st-libyan-artillery-regt','1st-libyan-anti-tank-coy']) assert.equal(it(id).parent,hq.id)
  assert.equal(it('1st-libyan-anti-tank-coy').carriable,undefined)
  const tank=it('xxil-tank-bn'), army=g.state.logistics.axis
  assert.equal(tank.cpa,'30')
  assert.deepEqual(save.pieces[tank.id].weapons,[{weapon:'CV33',points:9}])
  assert.equal(army.units[tank.id].fuel,45)
  assert.deepEqual(army.trucks.filter(x=>x.attached===hq.id).map(x=>[x.type,x.count]),[['light',10],['medium',15]])
  for(const hex of ['C3824','C3922']) assert.equal(data('map/hexes').hexes.find(x=>x.id===hex).terrain,'clear')
  const edges=data('map/hexsides').hexsides
  const lines=edges.filter(x=>[x.a,x.b].includes('C3922')).flatMap(x=>x.features)
  assert.ok(lines.includes('slope')&&lines.includes('escarpment')&&!lines.includes('ridge'))
  for(const key of ['C3822|C3922','C3822|C3823','C3823|C3824']) assert.ok(edges.find(x=>x.key===key).features.includes('unfinished-road'))
  const terrain=name=>data('tables/terrain-effects').rows.find(t=>t.terrain===name)
  for(const [name,non_mot,mot] of [['clear',2,2],['mountain',4,6],['major-city',1,.5],['wadi',1,4]]) assert.deepEqual(terrain(name).cp,{non_mot,mot})
  const [light,medium,heavy]=data('tables/truck-characteristics').rows
  assert.equal(10*light.toe.infantry+15*medium.toe.infantry,20)
  assert.equal(foot.reduce((a,p)=>a+Math.ceil(p.toe/heavy.toe.infantry),0),18)
  assert.equal(medium.supply_points.ammo*13,52)
  assert.equal(Object.entries({fuel:300,stores:40,water:280}).reduce((a,[k,n])=>a+Math.ceil(n/light.supply_points[k]),0),20)
  assert.deepEqual([light,medium,heavy].map(x=>[x.fuel_capacity,x.fuel_consumption,x.bar]),[[8,1,'2L'],[6,1,'2L'],[6,1,'2L']])
  const type=data('tables/weapon-systems').rows.find(x=>x.id==='weapon:it:cv-33-l3-35')
  assert.deepEqual([type.cpa,type.bar,type.fuel_rate,type.anti_armour,type.armour_protection],[25,'2R',1,0,1])
  // Table read at the video's chosen dice. This does not force the game RNG.
  const b=data('tables/breakdown'), bp=2*terrain('clear').breakdown/2
  assert.equal(bp,4)
  const column=b.columns[b.columns.findIndex(x=>x.min<=bp&&x.max>=bp)+2].id
  assert.equal(b.rows.find(x=>x.column===column&&x.dice.from<=33&&x.dice.to>=33).percent,10)
  assert.equal(Math.max(...data('tables/vehicle-repair').rows.filter(x=>x.temporary_facility_percent>10).map(x=>x.die.to)),4)
})

test('R · designate, release, flip and reopen movement', t=>{
  const g=open(t), a='unit:it:1st-libyan-artillery-regt',b='unit:it:1st-libyan-anti-tank-coy'
  let sent=false
  for(let n=0;n<80;n++){
    const v=read(g)
    if(!sent&&!v.support&&v.clock.phase==='reserve-designation'){
      play(g,v,{'designate-reserve':{pieces:[a,b]}})
      assert.equal(read(g).pieces[a].reserve,'I')
      sent=true
    }else if(v.clock.segment==='reserve-release'&&!v.support){
      play(g,v,{'release-reserve':{pieces:[a]}})
      play(g,read(g),'end-segment')
      const next=read(g)
      assert.equal(next.clock.segment,'movement')
      assert.equal(next.pieces[a].released,'I')
      assert.equal(next.pieces[b].reserve,'II')
      return
    }else play(g,v)
  }
  assert.fail('Did not reach release')
})

test('C · live combined moves, breakdown, combat and prisoners', t=>{
  const g=open(t,23n), events=[],segments=[]
  // The recorded battle of seed 23; the computer goes on from there.
  const battle=JSON.parse(readFileSync(new URL('../theatre3d/test-field-battle.json',import.meta.url)))
  const marched=[]
  let march=false, gunsForward=false, retreated=false
  for(let n=0;n<100;n++){
    const v=read(g), segment=v.pending?.sealed?.step||v.clock.segment
    if(segment&&!segments.includes(segment))segments.push(segment)
    if(segment==='gun-positions'&&v.to_act==='axis'&&!gunsForward){
      const order={'gun-positions':{forward:['unit:it:1st-libyan-regt-hq']}}
      const branch=g.fork()
      try { assert.ok(JSON.parse(branch.apply(v.to_act,JSON.stringify(order))).ok) }
      finally { branch.free() }
      gunsForward=true
    }
    if(!battle[n]&&['air-plan','strategic-air','air'].includes(v.support?.phase)){play(g,v,{campaign:'end'});continue}
    const forced=v.pending?.['forced-retreat']
    if(forced?.hexes===1&&forced?.pieces.includes('unit:cw:1-krrc')){
      // Standing in a fork costs 10% of the raw points for the one hex (§15.73, §15.82).
      const branch=g.fork()
      try {
        assert.equal(forced.raw,30)
        // The dice are read, then its owner divides the loss (§15.83).
        const stood=play(branch,v,'pass')
        assert.ok(stood.some(e=>e['losses-due']))
        stood.push(...play(branch,read(branch),'pass'))
        assert.ok(stood.some(e=>e['retreat-bought-out']?.short===1))
        const after=read(branch)
        assert.equal(after.pending,null)
        for(const id of forced.pieces){
          assert.deepEqual(after.pieces[id].location,v.pieces[id].location)
        }
        const toe=view=>forced.pieces.reduce((sum,id)=>sum+view.pieces[id].toe,0)
        assert.ok(toe(after)<toe(v))
      } finally { branch.free() }
    }
    const es=play(g,v,...(battle[n]?[battle[n]]:[]))
    if(es.some(e=>e.assault?.target==='C3922')){
      const a=es.find(e=>e.assault).assault
      const id='unit:it:ix-libyan-bn'
      assert.ok(a.attackers.includes(id))
      assert.equal(v.pieces[id].cohesion.level,0)
      // Equal battalions average their morale; the roll names the first (§15.64).
      assert.ok(es.some(e=>e['die-rolled']?.purpose==='morale of unit:cw:1-krrc'))
      assert.equal(a.defender.retreat,1)
    }
    if(forced?.hexes===1&&forced?.pieces.includes('unit:cw:1-krrc')){
      assert.ok(es.some(e=>e.moved?.from==='C3922'))
      // The victors of a vacated hex earn three points (§6.24).
      assert.equal(read(g).pieces['unit:it:ix-libyan-bn'].cohesion.level,3)
      retreated=true
    }
    events.push(...es)
    if(!march&&marched.length<2){
      marched.push(...es.filter(e=>e.moved).map(e=>e.moved))
      if(marched.length===2){
        // The 1st Libyan Division fills the road in the first hex (§9.33).
        assert.deepEqual(marched.map(m=>[m.from,m.to,m.cost]),[['C3920','C4020',2],['C4020','C4021',1]])
        assert.ok(es.some(e=>e['reaction-offered']))
        march=true
      }
    }
  }
  assert.ok(march&&gunsForward&&retreated)
  // On other dice both sides hold their ground, and a zone is declared.
  const other=open(t,25n)
  for(let n=0;n<60;n++){
    const v=read(other)
    events.push(...(['air-plan','strategic-air','air'].includes(v.support?.phase)?play(other,v,{campaign:'end'}):play(other,v)).filter(e=>e.engaged||e['zoc-declared']))
  }
  const chain=['movement','gun-positions','barrage','retreat-before-assault','assign-forces','close-assault','reserve-release']
  assert.deepEqual(segments.filter(s=>chain.includes(s)),chain)
  for(const tag of ['sealed','gun-positions-set','barrage-plotted','barrage','forces-assigned','assault','disorganised','engaged','retreat-ordered','prisoners-taken','prisoners-escaped','combat-cp-refunded','zoc-declared']) assert.ok(events.some(e=>e[tag]),tag)
  assert.ok(events.some(e=>e['broke-down']?.weapon==='CV33'&&e['broke-down'].points>0))
  assert.ok(events.some(e=>e.barrage?.target.startsWith('blind:')))
  assert.ok(events.some(e=>e['prisoners-escaped']?.rejoined===1))
})
test('B · combat roster, ammo, illustrative rolls and raw strengths', t=>{
  const g=open(t), p=read(g).pieces
  const batteries=[
    ['cw:7-med',6,'60-pounder',24],['cw:4-rha',6,'18/25-pounders',24],['cw:3-rha',6,'2-pounders',18],
    ['it:1st-libyan-artillery-regt',6,'75/27 Gun',24],['it:1st-libyan-anti-tank-coy',2,'47/32 Gun',6],
    ['it:1st-libyan-regt-hq',1,'65/17 Gun',4],['it:2nd-libyan-regt-hq',1,'65/17 Gun',4]
  ]
  for(const [key,points,weapon,ammo] of batteries){
    const piece=p['unit:'+key]
    assert.deepEqual(piece.weapons,[{points,weapon}])
    assert.equal(g.state.logistics[piece.side].units[piece.id].ammo,ammo,key)
  }
  // The pricing function can price the hypothetical guns even where the plot is illegal.
  const ctx=g.ctx({side:'axis'})
  const bill=(id,n,role='close_assault')=>globalThis.SandLogistics.fireCost(ctx,['unit:it:'+id],{[role]:{points:n}})
  const arty='1st-libyan-artillery-regt',hq1='1st-libyan-regt-hq',hq2='2nd-libyan-regt-hq'
  const guns=role=>bill(arty,6,role)+bill(hq1,1,role)+bill(hq2,1,role)
  assert.equal(guns('barrage'),32)
  assert.equal(guns('close_assault'),16)
  assert.equal(bill('ix-libyan-bn',5)*5+guns('close_assault')+bill('xxil-tank-bn',5),51)
  assert.equal(bill('1st-libyan-anti-tank-coy',2,'anti_armour'),6)
  const table=name=>data('tables/'+name).rows
  const w=id=>table('weapon-systems').find(o=>o.id==='weapon:'+id)
  const [med,rha,at,it,hq,atIt,a9,cv,m14]=['cw:60-pounder-gun','cw:18-25-pounder-gun','cw:2-pounder','it:75-27-gun','it:65-17-gun','it:47-32-mod-37','cw:a9-cruiser','it:cv-33-l3-35','it:m14-41'].map(w)
  assert.deepEqual([med,rha,at,it,hq,atIt].map(w=>w.barrage),[12,8,null,6,5,null])
  assert.deepEqual([it.before,it.anti_armour,hq.anti_armour],[{game_turn:63,anti_armour:0},'2**',0])
  assert.deepEqual([a9,cv,at,atIt,m14].map(w=>[w.armour_protection,w.anti_armour]),[[1,3],[1,0],[null,4],[null,4],[3,3]])
  assert.deepEqual([a9,cv].map(w=>[w.close_assault_offence,w.close_assault_defence]),[[3,3],[1,2]])
  const unit=(nation,id)=>table('unit-characteristics').find(o=>o.nation===nation&&o.id_code===id)
  assert.deepEqual([unit('it','jj').max_toe,unit('it','x').max_toe,unit('cw','p').max_toe],[12,5,6])
  // Conditional calculations at the video's strength and dice, independent of deployment.
  const raw=[6*it.barrage,6*it.barrage+2*hq.barrage,6*med.barrage,6*rha.barrage,
    6*at.anti_armour,2*atIt.anti_armour,
    25*unit('it','x').close_assault_offence+6*it.close_assault_offence+2*hq.close_assault_offence+5*cv.close_assault_offence,
    6*unit('cw','p').close_assault_defence+7*a9.close_assault_defence]
  assert.deepEqual(raw,[36,46,72,48,24,8,38,33])
  assert.deepEqual(raw.map(n=>Math.round(n/10)),[4,5,7,5,2,1,4,3])
  const hit=(column,roll)=>table('barrage-results').find(o=>o.class==='infantry'&&o.column===column&&o.dice.from<=roll&&o.dice.to>=roll).result
  assert.deepEqual([hit('5-6',62),hit('7-8',46),hit('5-6',32)],['pinned','pinned','no-effect'])
  const damage=(col,dice)=>table('anti-armour-results').findLast(o=>Number(o.dice)<=dice).damage[col]
  assert.deepEqual([damage(2,42),damage(1,24)],[3,null])
})

test('D · opening morale, default rulings and close assault at +2',t=>{
  const g=open(t),s=JSON.parse(g.save()),v=read(g)
  assert.deepEqual([s.ruleset['R-011'],s.ruleset['R-012'],s.modules.destroyed_tanks],[1,2,true])
  const ids=['it:1st-libyan-infantry-hq','it:xxil-tank-bn','cw:3-cldgds','cw:1-rtr']
  const troops=ids.map(id=>v.pieces['unit:'+id])
  assert.deepEqual(troops.map(p=>p.morale),[-2,0,1,2])
  assert.ok(troops.every(p=>p.cohesion.level===0))
  const zero=data('tables/morale-modifier').rows.find(r=>r.level===0).modifier
  assert.deepEqual([zero['+1'],zero[0],zero['-1']],[{from:11,to:11},{from:12,to:65},{from:66,to:66}])
  assert.equal(data('tables/assault-size-shifts').rows.find(r=>r.larger==='division'&&r.smaller==='battalion').shift,4)
  const {losses,sums}=data('tables/close-assault-results')
  const pct=(side,dice)=>Number(Object.entries(losses[side]).find(([,row])=>row['+2']?.from<=dice&&row['+2'].to>=dice)[0])
  assert.deepEqual([pct('attacker',34),pct('defender',42),pct('defender',11)],[5,5,25])
  assert.deepEqual(sums.engaged['+2'],[9,10,11,12])
  assert.deepEqual(sums.capture_defender['+2'],[2])
  assert.deepEqual(sums.retreat_1['+2'],[5,6,7])
})

