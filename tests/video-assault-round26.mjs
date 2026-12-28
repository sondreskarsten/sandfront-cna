import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Game,LandOrders} from '../land-runtime.mjs'
import {view,issue,reopen,roundTrip,movement} from './video-tools.mjs'

const data=name=>JSON.parse(readFileSync(new URL('../vendor/cna/data/'+name+'.json',import.meta.url)))
const cw=['1-krrc','3-cldgds','4-rha','7-med','3-rha','1-rtr'].map(x=>'unit:cw:'+x)
const hq='unit:it:1st-libyan-infantry-hq',tank='unit:it:xxil-tank-bn'
const arty='unit:it:1st-libyan-artillery-regt',at='unit:it:1st-libyan-anti-tank-coy'
const regs=['unit:it:1st-libyan-regt-hq','unit:it:2nd-libyan-regt-hq']
const division=data('oa/it').formations.find(f=>f.id==='1st-libyan-infantry-div-sibille')
const foot=division.units.filter(u=>u.id_code==='x').map(u=>u.id)
const stock=ammo=>({ammo,water:0,stores:0,fuel:0})

// Same controlled deployment and supply choices as video-ground.mjs,
// supplyPosition / place. Keep the moves and combat orders executable.
function position(){
  const g=Game.combinedGame('grazianis-offensive',9n)
  let s
  try{
    LandOrders.deploy(g)
    for(let i=0;i<12;i++){
      const v=view(g)
      if(v.support?.phase==='logistics'&&v.to_act==='axis')break
      issue(g,v.to_act,v.support?{campaign:'end'}:{'declare-initiative':{player_a:'axis'}})
    }
    s=JSON.parse(g.save())
  }finally{g.free()}
  const {axis,cw:brit}=s.sandfront.logistics
  for(const id of [...division.units.map(u=>u.id),tank])s.pieces[id].location={hex:'C3922'}
  s.pieces[tank].attached_to=hq
  for(const id of cw)Object.assign(s.pieces[id],{location:{hex:'C3824'},off_road:true})
  s.weather='normal'
  const [light,medium]=axis.trucks.filter(t=>t.attached===hq)
  Object.assign(light,{hex:'C3922',count:20,fuel:160,cargo:{ammo:0,fuel:300,stores:40,water:280}})
  Object.assign(medium,{hex:'C3922',count:15,fuel:90,cargo:stock(60)})
  const heavy={...light,id:'T'+(++axis.serial),count:15,type:'heavy',fuel:90,cargo:stock(0)}
  axis.trucks.push(heavy)
  axis.dumps.C3922={...stock(4),water:140}
  axis.units[tank].fuel=45
  for(const t of brit.trucks)if(cw.includes(t.attached))t.hex='C3824'
  const med=brit.trucks.find(t=>t.attached===cw[0]&&t.type==='medium')
  const other=brit.trucks.find(t=>t.attached===cw[0]&&t.type==='heavy')
  med.cargo.water=0
  med.fuel=90
  Object.assign(other,{attached:cw[1],fuel:30})
  return {s,heavy,med,other}
}
const supply=position()
function mounted({s,heavy,med,other}){
  const start=Game.load(JSON.stringify(s))
  try{
    issue(start,'axis',{campaign:'source-C3922'})
    for(const id of foot)issue(start,'axis',{campaign:'mount-'+id+'-'+heavy.id})
    issue(start,'axis',{campaign:'end'})
    issue(start,'cw',{campaign:'mount-'+cw[0]+'-'+med.id})
    issue(start,'cw',{campaign:'mount-'+cw[1]+'-'+other.id})
    for(let i=0;i<16;i++){
      const v=view(start)
      if(!v.support&&v.clock.segment==='movement')return start.save()
      issue(start,v.to_act,v.support?{campaign:'end'}:'pass')
    }
    assert.fail('Movement never opened')
  }finally{start.free()}
}
const opening=mounted(supply)
const march=(...path)=>({move:{pieces:[hq],path}})
function road(g){
  const first=issue(g,'axis',march('C3822','C3823')).filter(e=>e.moved)
  assert.deepEqual(first.map(e=>[e.moved.from,e.moved.to,e.moved.cost]),[['C3922','C3822',1]])
  assert.deepEqual(view(g).pending['declare-zoc'].hexes,['C3824'])
  issue(g,'cw',{'declare-zoc':{exerting:['C3824']}})
  const second=issue(g,'axis',march('C3823')).find(e=>e.moved).moved
  assert.deepEqual([second.from,second.to,second.cost],['C3822','C3823',1])
  const v=view(g)
  assert.deepEqual([...v.pending.reaction.eligible].sort(),[...cw].sort())
  assert.equal(v.pieces[tank].cp_spent,2)
  assert.equal(v.pieces[tank].breakdown_halves,8)
}

test('4:46:17 | the slope, escarpment and two-step contact from C3922',t=>{
  const {hexsides}=data('map/hexsides')
  const up=to=>hexsides.find(e=>e.key===to+'|C3922'&&e.up===to)
  assert.deepEqual(up('C3821').features,['slope','track'])
  assert.deepEqual(up('C3921').features,['escarpment'])
  const g=reopen(t,opening)
  const forbidden=JSON.stringify(march('C3921'))
  const before=g.save()
  const denied=JSON.parse(g.apply('axis',forbidden))
  assert.equal(denied.illegal.case,'8.4x')
  assert.match(denied.illegal.reason,/escarpment upward/)
  assert.ok(g.save()===before)
  const uphill=issue(g,'axis',march('C3821')).find(e=>e.moved).moved
  assert.deepEqual([uphill.from,uphill.to,uphill.cost],['C3922','C3821',3])
  assert.equal(view(g).pieces[tank].breakdown_halves,6)
  roundTrip(g)
  const alternative=reopen(t,opening)
  road(alternative)
  roundTrip(alternative)
})

function assaultPosition(t){
  const approach=reopen(t,opening)
  road(approach)
  issue(approach,'cw','pass')
  issue(approach,'axis','end-segment')
  // Reproduce the separate roll windows of video-ground salvo and antiArmour.
  const s=JSON.parse(approach.save())
  s.rng.draws=109696
  for(const id of regs)s.sandfront.logistics.axis.units[id].ammo=4
  const guns=reopen(t,JSON.stringify(s))
  issue(guns,'axis',{'gun-positions':{forward:[arty,at,...regs]}})
  issue(guns,'cw',{'gun-positions':{forward:[cw[4]]}})
  const shot=(piece,points,target)=>({piece,points,target})
  const krrc='blind:C3824:infantry:1'
  issue(guns,'axis',{barrage:{fires:[shot(arty,6,krrc),...regs.map(id=>shot(id,1,krrc))]}})
  issue(guns,'cw',{barrage:{fires:[shot(cw[3],6,'blind:C3823:infantry:2'),shot(cw[2],6,'blind:C3823:infantry:4')]}})
  issue(guns,'cw','pass')
  const a=JSON.parse(guns.save()),ix='unit:it:ix-libyan-bn'
  assert.deepEqual(a.combat.pinned,[cw[0],ix])
  a.rng.draws=496
  a.sandfront.logistics.axis.dumps.C3823=stock(16)
  const g=reopen(t,JSON.stringify(a))
  const role=(piece,points,action='close_assault')=>({
    piece,[action]:[{points,...(cw.includes(piece)?{}:{target:'C3824'})}]
  })
  issue(g,'axis',{'assign-forces':{assignments:[
    ...foot.filter(id=>id!==ix).map(id=>role(id,5)),role(tank,8),role(arty,6),
    ...regs.map(id=>role(id,1)),role(at,2,'anti_armour')
  ]}})
  issue(g,'cw',{'assign-forces':{assignments:[role(cw[1],6),role(cw[5],7),role(cw[4],6,'anti_armour')]}})
  const base=JSON.parse(g.save())
  assert.equal(base.pieces[tank].toe,5)
  base.sandfront.logistics.cw.dumps.C3824=stock(48)
  return base
}

test('6:15:29 | +2 defender 11 inflicts 25% and rolls for capture',t=>{
  const s=assaultPosition(t)
  const resolve=(draws,infantry)=>{
    s.rng.draws=draws
    const g=reopen(t,JSON.stringify(s))
    issue(g,'axis',{assault:{target:'C3824'}})
    issue(g,'axis','pass')
    const ask=view(g).pending.losses.ask
    const choice=ask.options.find(o=>o.piece===cw[1])
    assert.equal(ask.needed,draws===77?2:11)
    assert.equal(choice.rate,2)
    issue(g,'cw',infantry?{'take-losses':{losses:[{...choice,points:6}]}}:'pass')
    roundTrip(g)
    const events=issue(g,'axis','pass')
    const a=events.find(e=>e.assault).assault
    assert.deepEqual([a.attacker_raw,a.defender_raw,a.column,a.attacker.pct],[38,33,'+2',5])
    roundTrip(g)
    return {events,a,v:view(g)}
  }
  const original=resolve(77,false)
  assert.deepEqual([original.a.defender.reading,original.a.defender.pct,original.a.defender.captured],[42,5,false])
  assert.equal(original.v.pending['forced-retreat'].raw,45)
  assert.ok(!original.events.some(e=>e.prisoners))
  for(const infantry of [true,false]){
    const {events,a,v}=resolve(191,infantry)
    assert.deepEqual(events.filter(e=>e['die-rolled']).map(e=>e['die-rolled'].value),[51,53,44,11,4])
    assert.deepEqual([a.defender.pct,a.defender.raw_lost,a.defender.captured,a.defender.retreat],[25,11,true,0])
    assert.equal(a.defender.raw_lost,Math.floor(45*0.25))
    assert.equal(a.defender.toe_lost,infantry?9:7)
    assert.equal(v.pieces[cw[4]].toe,3)
    if(infantry){
      assert.equal(v.pieces[cw[1]].toe,0)
      assert.deepEqual(events.find(e=>e['prisoners-taken'])['prisoners-taken'],{hex:'C3823',side:'axis',points:5})
      assert.equal(v.prisoners.axis.C3823,5)
      assert.ok(!events.some(e=>e['equipment-captured']))
    }else{
      assert.deepEqual(events.find(e=>e.prisoners).prisoners,{side:'cw',points:0})
      assert.deepEqual(events.find(e=>e['equipment-captured'])['equipment-captured'],
        {hex:'C3823',side:'axis',points:3,weapon:'captured tank'})
    }
  }
})

test('3:25:36 | five infantry TOE require ten light, five medium or three heavy points',t=>{
  const unit=foot[0]
  for(const [type,count,fuel,water] of [['light',10,8,40],['medium',5,6,100],['heavy',3,6,200]]){
    // One point's engine fuel and cargo space have distinct limits.
    const full=structuredClone(supply.s)
    const single=full.sandfront.logistics.axis.trucks.find(q=>q.id===supply.heavy.id)
    Object.assign(single,{type,count:1,fuel,cargo:{...stock(0),water}})
    roundTrip(reopen(t,JSON.stringify(full)))
    single.fuel++
    assert.throws(()=>Game.load(JSON.stringify(full)),/Invalid truck fuel or movement/)
    single.fuel--
    single.cargo.water++
    assert.throws(()=>Game.load(JSON.stringify(full)),/Cargo exceeds truck capacity/)
    for(const n of [count-1,count]){
      const s=structuredClone(supply.s),truck=s.sandfront.logistics.axis.trucks.find(q=>q.id===supply.heavy.id)
      Object.assign(truck,{type,count:n,fuel:n*fuel})
      const g=reopen(t,JSON.stringify(s))
      issue(g,'axis',{campaign:'source-C3922'})
      const order={campaign:'mount-'+unit+'-'+truck.id}
      if(n<count){
        const before=g.save()
        assert.ok(JSON.parse(g.apply('axis',JSON.stringify(order))).illegal)
        assert.ok(g.save()===before)
      }else{
        issue(g,'axis',order)
        const p=view(g).pieces[unit],a=g.state.logistics.axis
        assert.equal(p.motorised,5)
        const rider=a.trucks.find(q=>q.rider===unit)
        assert.deepEqual([rider.type,rider.count],[type,count])
        roundTrip(g)
      }
    }
  }
  const g=reopen(t,opening)
  const distribution=()=>['light','medium','heavy'].map(type=>{
    const fleet=g.state.logistics.axis.trucks.filter(q=>q.type===type&&[hq,...foot].includes(q.attached))
    return [type,fleet.reduce((n,q)=>n+q.count,0),[...new Set(fleet.map(q=>q.bp))]]
  })
  assert.deepEqual(distribution(),[['light',20,[0]],['medium',15,[0]],['heavy',15,[0]]])
  issue(g,'axis',march('C3821'))
  assert.deepEqual(distribution(),[['light',20,[5]],['medium',15,[3]],['heavy',15,[3]]])
  const flat=reopen(t,opening)
  road(flat)
  for(const q of flat.state.logistics.axis.trucks.filter(q=>[hq,...foot].includes(q.attached)))
    assert.equal(q.bp,q.type==='light'?6:4)
})

test('2:52:13 | 129th Infantry contributes five raw points on either side of an assault',t=>{
  const it='unit:it:129th-infantry-bn',unit={axis:it,cw:cw[1]},hex={axis:'C3823',cw:'C3824'}
  for(const side of ['axis','cw']){
    const s=movement(side),other=side==='axis'?'cw':'axis'
    // Two controlled detached battalions and their existing supply units.
    for(const x of [side,other]){
      const p=s.pieces[unit[x]]
      p.location={hex:hex[x]}
      delete p.attached_to
      s.pieces['supply:'+x+':1'].location={hex:hex[x]}
    }
    const g=reopen(t,JSON.stringify(s)),p=view(g).pieces[it]
    assert.deepEqual([p.id_code,p.equivalent,p.toe,p.cpa],['x','battalion',5,'10'])
    issue(g,side,'end-segment')
    for(const x of [side,other])issue(g,x,{'gun-positions':{forward:[]}})
    for(const x of [side,other])issue(g,x,{barrage:{fires:[]}})
    issue(g,other,'pass')
    for(const x of [side,other]){
      const points=s.pieces[unit[x]].toe
      const close_assault=[{points,...(x===side?{target:hex[other]}:{})}]
      issue(g,x,{'assign-forces':{assignments:[{piece:unit[x],close_assault}]}})
    }
    let events=issue(g,side,{assault:{target:hex[other]}})
    for(let i=0;i<4&&view(g).pending?.losses;i++)events=issue(g,view(g).to_act,'pass')
    const a=events.find(e=>e.assault).assault
    assert.deepEqual(a.attackers,[unit[side]])
    assert.deepEqual([a.attacker_raw,a.defender_raw],side==='axis'?[5,12]:[6,5])
    roundTrip(g)
  }
})
