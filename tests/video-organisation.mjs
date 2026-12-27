import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Game,LandOrders} from '../land-runtime.mjs'
import {campaign,issue,movement,reopen,roundTrip,view} from './video-tools.mjs'

const read=f=>JSON.parse(readFileSync(new URL('../vendor/cna/data/'+f+'.json',import.meta.url)))
const {formations}=read('oa/it')
const ccnn=formations.find(f=>f.id==='1st-ccnn-23rd-march-div')
const division='unit:it:1st-ccnn-div-hq'
const legion='unit:it:219th-legion-hq'
const tank='unit:it:im-tank-bn'
const detach=piece=>({detach:{piece}})
const attach=(piece,to)=>({attach:{piece,to}})
function opening(t){
  const g=Game.newGame('campaign-game',5n)
  t.after(()=>g.free())
  LandOrders.deploy(g)
  issue(g,'axis',{'declare-initiative':{player_a:'axis'}})
  assert.equal(view(g).clock.phase,'organisation')
  return g
}

test('2:35:59–2:40:38 | first CCNN, its two legions and the I(M) tank cross-reference',t=>{
  const g=campaign(t)
  const {pieces}=view(g)
  assert.equal(ccnn.basic_morale,0)
  assert.equal(ccnn.units.length,13)
  for(const unit of ccnn.units){
    const p=pieces[unit.id]
    assert.equal(unit.arrives,'deployed')
    assert.equal(p.location.hex,'C4218')
    assert.equal(p.id_code,unit.id_code)
    assert.equal(p.abbreviation,unit.abbreviation)
    assert.equal(p.parent??null,unit.parent)
    assert.equal(p.attached_to??null,unit.parent)
    if(unit.toe.length)assert.deepEqual(p.weapons,unit.toe)
  }
  const children=id=>ccnn.units.filter(u=>u.parent===id)
  assert.deepEqual(children(legion).map(u=>u.abbreviation),['129','133','146'])
  assert.deepEqual(children('unit:it:233rd-legion-hq').map(u=>u.abbreviation),['114','116','118'])

  // §4.22 has a separate regiment symbol. §9.22 uses the formation's
  // stacking class even where the name on the counter says "Regt".
  const rules=JSON.parse(readFileSync(new URL('../sandfront-rules/sandfront_rules_01-04.json',import.meta.url)))
  const marks=rules.rules.find(r=>r.id==='4.22').params.organization_size
  assert.deepEqual([marks.XX,marks.X,marks.III,marks.II],['division','brigade','regiment','battalion'])
  const stacks=read('tables/stacking-point-values').rows
  const points=level=>stacks.find(r=>r.equivalent===level)?.sp
  assert.deepEqual([points(marks.XX),points(marks.X),points(marks.II)],[5,2,1])
  assert.equal(points(marks.III),undefined)
  const chart=read('tables/formation-organisation').rows.find(r=>r.nation==='it'&&r.parent==='infantry-regiment')
  assert.equal(chart.sp,points(marks.X))
  assert.deepEqual(chart.components.map(r=>[r.unit,r.count]),[['infantry-battalion',3]])
  const it=formations.flatMap(f=>f.units)
  for(const [id,parent,hex,code,name] of [
    [legion,division,'C4218','g','219th Legion HQ'],
    ['unit:it:1st-libyan-regt-hq','unit:it:1st-libyan-infantry-hq','C4020','h','1st Libyan Regt HQ']
  ]){
    const row=it.find(u=>u.id===id)
    assert.equal(row.name,name)
    assert.deepEqual([row.organisation,row.echelon,it.find(u=>u.id===parent).echelon],
      [chart.parent,marks.X,marks.XX])
    const h=pieces[id]
    assert.deepEqual([h.kind,h.id_code,h.parent,h.attached_to,h.location.hex],['hq',code,parent,parent,hex])
    const battalions=Object.values(pieces).filter(p=>p.parent===id)
    assert.equal(battalions.length,chart.components[0].count)
    assert.ok(battalions.every(p=>p.attached_to===id&&p.equivalent===marks.II&&p.location.hex===hex))
  }
  // Inspect the saved British roster separately from the Axis commander's view.
  const british=read('oa/cw').formations.flatMap(f=>f.units).find(u=>u.id==='unit:cw:7-med')
  const medium=JSON.parse(g.save()).pieces[british.id]
  assert.equal(british.name,'7th Medium Artillery Regt')
  assert.deepEqual([medium.kind,medium.id_code,medium.equivalent,medium.toe,medium.location.hex],
    ['combat','x',marks.II,6,'C3922'])
  assert.deepEqual(medium.weapons,british.toe)

  const all=[...ccnn.units.map(u=>u.id),tank].map(id=>pieces[id])
  assert.equal(all.reduce((n,p)=>n+p.toe,0),55)
  assert.equal(pieces['unit:it:129th-infantry-bn'].toe,5)
  const home=formations.filter(f=>f.units.some(u=>u.id===tank))
  assert.deepEqual(home.map(f=>f.id),['the-libyan-tank-command-babini-gruppo-corazzato'])
  assert.equal(ccnn.attached.length,1)
  assert.equal(ccnn.attached[0].unit,tank)
  assert.equal(ccnn.attached[0].to,division)
  const p=pieces[tank]
  assert.equal(p.parent,'unit:it:aresca-1st-regt-hq')
  assert.equal(pieces[p.parent].parent,'unit:it:libyan-tank-command-hq')
  assert.equal(p.attached_to,division)
  assert.equal(p.location.hex,'C4218')
  assert.deepEqual(p.weapons,[{weapon:'M11/39',points:7}])
  roundTrip(g)
})

test('2:41:20–2:41:52 | detach 219th Legion without changing its assignment or its three battalions',t=>{
  const g=opening(t)
  const [event]=issue(g,'axis',detach(legion))
  assert.deepEqual(event,{detached:{piece:legion,from:division}})
  const {pieces:p}=view(g)
  assert.equal(p[legion].parent,division)
  assert.ok(!p[legion].attached_to)
  assert.equal(p[legion].cp_spent,1)
  assert.equal(p[division].cp_spent,1)
  const children=Object.values(p).filter(x=>x.attached_to===legion)
  assert.deepEqual(children.map(x=>x.abbreviation).sort(),['129','133','146'])
  assert.ok(children.every(x=>x.parent===legion&&x.location.hex==='C4218'))
  assert.equal(p[tank].attached_to,division)
  roundTrip(g)
  assert.deepEqual(issue(g,'axis',attach(legion,division))[0],{attached:{piece:legion,to:division}})
  const after=view(g).pieces
  assert.equal(after[legion].attached_to,division)
  assert.equal(after[legion].cp_spent,2)
  assert.equal(after[division].cp_spent,2)
  roundTrip(g)
})

test('2:43:47–2:44:18 | 4 RHA and 1 RTR have distinct immediate assignments within 7th Armoured',t=>{
  const p=view(opening(t)).pieces
  for(const [id,h,hq,weapon,points] of [
    ['unit:cw:4-rha','C3922','unit:cw:7-spt-hq','18/25-pounders',6],
    ['unit:cw:1-rtr','C3520','unit:cw:7th-armored-bde-hq','A9',7]
  ]){
    assert.equal(p[id].location.hex,h)
    assert.equal(p[id].parent,hq)
    assert.equal(p[p[hq].parent].abbreviation,'7')
    assert.deepEqual(p[id].weapons,[{weapon,points}])
  }
})

test('2:45:31–2:47:45 | first CCNN slots and the shared extra infantry or tank limit',t=>{
  const type=ccnn.units.find(u=>u.id===division).organisation
  const formation=read('tables/formation-organisation').rows.find(r=>r.nation==='it'&&r.parent===type)
  assert.equal(formation.sp,5)
  const direct=ccnn.units.filter(u=>u.parent===division)
  const matches=slot=>direct.filter(u=>u.fills.some(x=>(slot.any_of??[slot.unit]).includes(x)))
  assert.deepEqual(formation.components.map(r=>[r.count,matches(r).length]),[[2,2],[1,0],[1,1],[1,1],[1,1],[1,1]])
  assert.deepEqual(formation.components[1].any_of,['anti-tank-battalion','anti-tank-company'])
  const limits=read('tables/max-attachments').rows.find(r=>r.nation==='it'&&r.parent==='infantry-division')
  assert.equal(limits.max_units,2)
  assert.equal(limits.restriction_mode,'combined')
  assert.deepEqual(limits.restrictions,{infantry:1,tank:1})
  // 129th is already assigned through the legion. It is not an outside addition.
  const start=opening(t),local='unit:it:129th-infantry-bn'
  const saved=JSON.parse(start.save())
  issue(start,'axis',detach(local))
  issue(start,'axis',attach(local,division))
  assert.equal(view(start).pieces[local].parent,legion)

  // Control position. Co-locate an outside battalion to isolate the §19.5 limit.
  const bn='unit:it:viii-libyan-bn'
  saved.pieces[bn].location={hex:'C4218'}
  delete saved.pieces[bn].attached_to
  const g=reopen(t,JSON.stringify(saved))
  const before=g.save()
  const result=JSON.parse(g.apply('axis',JSON.stringify(attach(bn,division))))
  assert.equal(result.illegal?.case,'19.5',JSON.stringify(result))
  assert.ok(g.save()===before)
  issue(g,'axis',detach(tank))
  issue(g,'axis',attach(bn,division))
  const p=view(g).pieces
  assert.equal(p[bn].parent,'unit:it:1st-libyan-regt-hq')
  assert.equal(p[bn].attached_to,division)
  assert.equal(p[tank].parent,'unit:it:aresca-1st-regt-hq')
  assert.ok(!p[tank].attached_to)
  roundTrip(g)
})

test('2:52:41–2:53:03 | 129th Infantry maps from OA code x to the Italian full-strength row',()=>{
  const unit=ccnn.units.find(u=>u.abbreviation==='129')
  assert.equal(unit.id_code,'x')
  const row=read('tables/unit-characteristics').rows.find(x=>x.nation==='it'&&x.id_code===unit.id_code)
  assert.deepEqual([row.unit_type,row.equivalent,row.cpa,row.max_toe],['Infantry Bn-Eq','battalion',10,5])
  assert.deepEqual([row.close_assault_offence,row.close_assault_defence],[1,1])
  assert.deepEqual([row.barrage,row.anti_air,row.anti_armour,row.armour_protection],[null,null,null,null])
})

// Start an ordinary first movement segment. Place detached test infantry
// beside the specified terrain, then use real movement and end orders.
function testStack(t,opening,side,ids,from,to,cost,ceiling,terrain){
  const s=structuredClone(opening)
  // Keep the starting stack legal. Only the last two battalions must walk in.
  for(const [i,id] of ids.entries()){
    const p=s.pieces[id]
    assert.equal(p.side,side)
    assert.equal(p.equivalent,'battalion')
    p.location={hex:i<ids.length-2?to:from}
    delete p.attached_to
  }
  const g=reopen(t,JSON.stringify(s))
  const move=id=>{
    const order={move:{pieces:[id],path:[to]}}
    const events=issue(g,side,order)
    assert.deepEqual(events.find(e=>e.moved).moved,{from,to,cost,pieces:[id]})
  }
  move(ids.at(-2))
  const atLimit=reopen(t,g.save())
  issue(atLimit,side,'end-segment')
  roundTrip(atLimit)
  move(ids.at(-1))
  const full=g.save()
  for(const close of ['end-segment','pass']){
    const result=JSON.parse(g.apply(side,JSON.stringify(close)))
    assert.equal(result.illegal?.case,'9.14',JSON.stringify(result))
    assert.equal(result.illegal.reason,to+' holds '+(ceiling+1)+' SP, over the '+terrain+' ceiling of '+ceiling)
    assert.ok(g.save()===full)
  }
}

test('2:55:48–2:56:32 | six detached British battalions on clear ground, three in mountains',t=>{
  const cw=movement('cw')
  const ids=['1-krrc','2-rflbde','1-rfslr','2-qns','2-leicst','2-cmrn','1-a-s'].map(x=>'unit:cw:'+x)
  testStack(t,cw,'cw',ids,'C2021','C2020',2,6,'clear')
  testStack(t,cw,'cw',ids.slice(0,4),'A0624','A0623',4,3,'mountain')
})

test('2:56:32–2:56:56 | Italian 1 CCNN plus one extra detached infantry battalion fits on clear ground',t=>{
  const axis=movement('axis')
  const hex=Object.values(axis.pieces).filter(p=>p.location?.hex==='C4218')
  assert.equal(hex.filter(p=>p.id.startsWith('supply:axis:dummy-')).length,3)
  const at=hex.filter(p=>p.id.startsWith('unit:'))
  assert.deepEqual(at.map(p=>p.id).sort(),[...ccnn.units.map(x=>x.id),tank].sort())
  assert.equal(at.filter(p=>p.kind==='hq').length,3)
  assert.equal(at.filter(p=>!p.attached_to).length,1)
  assert.equal(axis.pieces['unit:it:201st-artillery-regt'].toe,9)
  testStack(t,axis,'axis',['unit:it:viii-libyan-bn','unit:it:ix-libyan-bn'],'C4219','C4218',1,6,'clear')
})

test('1:03:06 | six battalions can end movement together with 30 first-line trucks attached or detached',t=>{
  const start=campaign(t)
  for(let i=0;i<60;i++){
    const v=view(start)
    if(!v.support&&v.clock.segment==='movement')break
    const order=!v.support&&v.clock.phase==='initiative-declaration'
      ?{'declare-initiative':{player_a:'cw'}}:LandOrders.candidates(start,v)[0].order
    issue(start,v.to_act,order)
  }
  assert.equal(view(start).clock.segment,'movement')
  issue(start,'axis',{'declare-zoc':{exerting:[]}})
  const ids=['1-krrc','2-rflbde','1-rfslr','2-qns','2-leicst','2-cmrn','1-a-s'].map(x=>'unit:cw:'+x)
  for(const attached of [true,false]){
    const s=JSON.parse(start.save())
    for(const [n,id] of ids.entries()){
      const p=s.pieces[id]
      delete p.attached_to
      p.location.hex=n<5?'C2020':'C2021'
    }
    const trucks=s.sandfront.logistics.cw.trucks.filter(t=>ids.includes(t.attached))
    assert.deepEqual(trucks.map(t=>t.count).sort((a,b)=>a-b),[5,10,15])
    for(const tr of trucks){
      if(attached)tr.hex=s.pieces[tr.attached].location.hex
      else tr.attached=null
    }
    const g=reopen(t,JSON.stringify(s))
    const move=piece=>issue(g,'cw',{move:{pieces:[piece],path:['C2020']}})
    move(ids[5])
    const six=reopen(t,g.save())
    issue(six,'cw','end-segment')
    roundTrip(six)
    move(ids[6])
    const before=g.save()
    const result=JSON.parse(g.apply('cw','"end-segment"'))
    assert.equal(result.illegal?.case,'9.14')
    assert.match(result.illegal.reason,/7 SP, over the clear ceiling of 6/)
    assert.ok(g.save()===before)
  }
})

test('1:41:59, 2:12:40, 3:09:23 | all three corrected Italian charts and the scheduled Sirte landing',t=>{
  const g=Game.newGame('campaign-game',7n)
  t.after(()=>g.free())
  LandOrders.deploy(g)
  const opening=JSON.parse(g.save())
  const revised=formations.filter(f=>f.notes?.some(n=>n.includes('Omitted from the printed OA sheets')))
  assert.deepEqual(revised.map(f=>[f.id,f.units.length]),[
    ['61-sirte-div',14],['62-marmarica-div',13],['63-cirene-div',14]
  ])
  const [sirte,marmarica,cirene]=revised
  for(const [f,hex] of [[marmarica,'C3918'],[cirene,'C4120']]){
    for(const u of f.units){
      assert.equal(u.arrives,'deployed')
      assert.equal(opening.pieces[u.id].location.hex,hex)
    }
  }
  const ids=sirte.units.map(u=>u.id).sort()
  for(const u of sirte.units){
    assert.deepEqual(u.arrives,{game_turn:10,opstage:3})
    assert.ok(!opening.pieces[u.id])
  }
  // Controlled date. No intervening orders, losses or withdrawals.
  Object.assign(opening.clock,{game_turn:10,stage:3})
  const arrival=reopen(t,JSON.stringify(opening))
  issue(arrival,'axis',{'declare-initiative':{player_a:'axis'}})
  issue(arrival,'axis','pass')
  const events=issue(arrival,'cw','pass')
  const hq='unit:it:61st-sirte-div-hq'
  const landed=events.map(e=>e.arrived).find(a=>a?.pieces.includes(hq))
  assert.deepEqual(landed.at,{box:'tripoli'})
  assert.deepEqual([...landed.pieces].sort(),ids)
  const s=JSON.parse(arrival.save())
  for(const id of ids){
    assert.equal(s.pieces[id].landed,true)
    assert.equal(s.pieces[id].cp_spent,0)
    assert.deepEqual(s.pieces[id].location,{box:'tripoli'})
  }
  roundTrip(arrival)
  for(const side of ['axis','cw','axis'])issue(arrival,side,'pass')
  assert.equal(view(arrival).clock.segment,'movement')
  const move=issue(arrival,'axis',{'move-off-map':{pieces:[hq],to:'tripolitania'}})
  const travellers=move.map(e=>e['moved-off-map']).filter(Boolean)
  assert.deepEqual(travellers.map(x=>x.piece).sort(),ids)
  for(const p of travellers)assert.deepEqual(p.location.transit,{from:'tripoli',to:'tripolitania',done:1})
  assert.equal(JSON.parse(arrival.save()).pieces[hq].cp_spent,8)
  roundTrip(arrival)
})

test('2:42:46–2:43:38 | the enlarged 1 CCNN illustration indicates a division with five SP',()=>{
  // The inset can be read separately from the five physical counters.
  // It does not identify the handwritten change on the leftmost one.
  const unit=ccnn.units.find(u=>u.id===division)
  assert.deepEqual([unit.abbreviation,unit.echelon,unit.organisation],
    ['1 CCNN','division','semi-motorised-infantry-division'])
  const rows=read('tables/stacking-point-values').rows
  assert.equal(rows.find(r=>r.equivalent===unit.echelon).sp,5)
  assert.equal(rows.find(r=>r.shell_of.includes(unit.echelon)).sp,3)
})

test('4:39:48 | the 7th Medium regiment uses the Commonwealth artillery battalion equivalent',()=>{
  const unit=read('oa/cw').formations.flatMap(f=>f.units).find(u=>u.id==='unit:cw:7-med')
  assert.deepEqual([unit.name,unit.abbreviation,unit.id_code],['7th Medium Artillery Regt','7 Med','x'])
  const rows=read('tables/unit-characteristics').rows
  const entry=rows.find(r=>r.nation==='cw'&&r.id_code===unit.id_code)
  assert.deepEqual([entry.unit_type,entry.equivalent,entry.max_toe],['Artillery Battalion-Eq','battalion',6])
  assert.deepEqual(unit.toe,[{weapon:'60-pounder',points:6}])
})

test('2:53:53 | terrain ceilings also bind at cities, desert, delta and the road into swamp',t=>{
  // Controlled single-step approaches on the printed map. Each branch starts from
  // the same seven (or nine for the city) detached infantry battalions.
  const cw=movement('cw')
  const ids=['1-krrc','2-rflbde','1-rfslr','2-qns','2-leicst','2-cmrn','1-a-s','1-buffs','1-essex'].map(x=>'unit:cw:'+x)
  for(const [from,to,cost,ceiling,terrain] of [
    ['A1327','A1326',2,6,'gravel'],
    ['A0119','A0118',3,6,'salt-marsh'],
    ['A0127','A0128',3,6,'desert'],
    ['A0314','A0313',3,6,'rough'],
    ['A5130','A5131',3,6,'heavy-vegetation'],
    ['E0321','E0322',2,6,'delta'],
    ['E1431','E1430',1,8,'major-city'],
    ['E3212','E3312',1,6,'swamp']
  ]){
    testStack(t,cw,'cw',ids.slice(0,ceiling+1),from,to,cost,ceiling,terrain)
  }
})

test('2:51:49 | 1 CCNN equipment and cargo belong to separate units, trucks and a dump',t=>{
  // The narration identifies the columns but supplies no cargo totals.
  // Reconcile the actual first-turn Graziani roster at the displayed formation.
  const g=campaign(t,'grazianis-offensive',7n)
  const {pieces}=view(g),log=g.state.logistics.axis
  const ids=[...ccnn.units.map(u=>u.id),tank]
  const goods=r=>[r.ammo,r.fuel,r.stores,r.water]
  const totals=ids=>ids.reduce((a,id)=>{
    assert.equal(pieces[id].location.hex,'C4218')
    const row=[pieces[id].toe,...goods(log.units[id])]
    return a.map((n,i)=>n+row[i])
  },[0,0,0,0,0])
  assert.deepEqual(totals(ids),[55,104,99,0,0])
  assert.deepEqual(totals([tank]),[7,14,56,0,0])
  assert.deepEqual(totals(['unit:it:201st-artillery-regt']),[11,44,33,0,0])
  const trucks=log.trucks.filter(x=>ids.includes(x.attached))
  assert.ok(trucks.every(x=>x.attached===division&&x.hex==='C4218'))
  assert.deepEqual(trucks.map(x=>[x.id,x.type,x.count,x.fuel,...goods(x.cargo)]),[
    ['T1','light',10,80,0,0,0,134],
    ['T2','medium',25,150,0,0,0,56],
    ['T3','heavy',10,60,0,0,0,0]
  ])
  assert.deepEqual(goods(log.dumps.C4218),[1046,1532,1504,204])
  roundTrip(g)
})

test('0:38:55, 4:49:04 | foot and motorised costs for mountain, city and two clear steps',t=>{
  // Controlled Land Game placements with the same full supply unit at origin.
  const start=movement('cw'),depot='supply:cw:1'
  for(const [from,path,foot,motor] of [
    ['A0622',['A0623'],[4],[6]],
    ['E1431',['E1430'],[1],[0.5]],
    ['A0121',['A0120','A0119'],[2,2],[2,2]]
  ]){
    for(const [id,costs,fuel] of [['unit:cw:1-krrc',foot,60],['unit:cw:1-rtr',motor,58]]){
      const s=structuredClone(start)
      delete s.pieces[id].attached_to
      for(const k of [id,depot])s.pieces[k].location={hex:from}
      assert.deepEqual(s.pieces[depot].load,{ammo:40,fuel:60})
      const g=reopen(t,JSON.stringify(s))
      const events=issue(g,'cw',{move:{pieces:[id],path}})
      assert.deepEqual(events.filter(e=>e.moved).map(e=>e.moved),path.map((to,i)=>({
        from:i===0?from:path[i-1],to,cost:costs[i],pieces:[id]
      })))
      assert.equal(view(g).pieces[id].cp_spent,costs.reduce((a,b)=>a+b,0))
      assert.deepEqual(JSON.parse(g.save()).pieces[depot].load,{ammo:40,fuel})
      roundTrip(g)
    }
  }
})
