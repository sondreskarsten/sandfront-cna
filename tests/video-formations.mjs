import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Game,LandOrders} from '../land-runtime.mjs'
import {issue,movement,reopen,roundTrip,view} from './video-tools.mjs'

const italian=name=>'unit:it:'+name
const division=italian('1st-ccnn-div-hq')
const legion=italian('219th-legion-hq')
const infantry=italian('129th-infantry-bn')
const tank=italian('im-tank-bn')
const move=(pieces,...path)=>({move:{pieces,path}})
const detach=piece=>({detach:{piece}})
const attach=(piece,to)=>({attach:{piece,to}})

function reject(g,side,order,rule){
  const before=g.save(),display=g.view()
  const result=JSON.parse(g.apply(side,JSON.stringify(order)))
  assert.equal(result.illegal?.case,rule,JSON.stringify({order,result}))
  assert.ok(before===g.save()&&display===g.view(),'Rejected order changed the save or the view')
  return result.illegal.reason
}

test('2:56:16 | a seventh battalion can pass through but cannot finish in a full clear hex',t=>{
  const state=movement('cw')
  const ids=['1-krrc','2-rflbde','1-rfslr','2-qns','2-leicst','2-cmrn','1-a-s'].map(n=>'unit:cw:'+n)
  const last=ids.at(-1)
  // Place six single battalions on clear terrain and one beside them.
  // After setup every move and refusal is a live engine decision.
  for(const id of ids){
    const p=state.pieces[id]
    assert.equal(p.equivalent,'battalion')
    p.location={hex:id===last?'C2021':'C2020'}
    delete p.attached_to
  }
  const g=reopen(t,JSON.stringify(state))
  const travel=(from,to)=>{
    const events=issue(g,'cw',move([last],to))
    assert.deepEqual(events.find(e=>e.moved).moved,{from,to,cost:2,pieces:[last]})
  }
  travel('C2021','C2020')
  roundTrip(g)
  for(const close of ['end-segment','pass'])
    assert.match(reject(g,'cw',close,'9.14'),/C2020 holds 7 SP, over the clear ceiling of 6/)
  travel('C2020','C2019')
  const p=view(g).pieces
  assert.ok(ids.slice(0,-1).every(id=>p[id].location.hex==='C2020'&&p[id].cp_spent===0))
  assert.equal(p[last].cp_spent,4)
  issue(g,'cw','end-segment')
  assert.notEqual(view(g).clock.segment,'movement')
  roundTrip(g)
})

function opening(t){
  const g=Game.newGame('campaign-game',5n)
  t.after(()=>g.free())
  LandOrders.deploy(g)
  issue(g,'axis',{'declare-initiative':{player_a:'axis'}})
  assert.equal(view(g).clock.phase,'organisation')
  return g
}

test('2:47:28 | missing regular units do not make room for more outside attachments',t=>{
  const state=JSON.parse(opening(t).save())
  const [regular,first,second]=['201st','202nd','203rd'].map(x=>italian(x+'-engineer-bn'))
  // Co-locate two outside battalions. Keep both permanent assignments.
  for(const id of [first,second]){
    const p=state.pieces[id]
    assert.notEqual(p.parent,division)
    p.location={hex:'C4218'}
    delete p.attached_to
  }
  const g=reopen(t,JSON.stringify(state))
  for(const id of [legion,regular])issue(g,'axis',detach(id))
  // The I(M) is the first extra. One more engineer fits, a third extra cannot.
  issue(g,'axis',attach(first,division))
  assert.match(reject(g,'axis',attach(second,division),'19.5'),/would carry 3 unit/)
  // Neither normal attachment consumes an additional slot.
  for(const id of [legion,regular])issue(g,'axis',attach(id,division))
  const {pieces:p}=view(g)
  for(const id of [legion,regular,tank,first])assert.equal(p[id].attached_to,division)
  assert.equal(p[first].parent,state.pieces[first].parent)
  assert.ok(!p[second].attached_to)
  reject(g,'axis',attach(second,division),'19.5')
  issue(g,'axis',detach(first))
  issue(g,'axis',attach(second,division))
  assert.equal(view(g).pieces[second].attached_to,division)
  roundTrip(g)
})

test('2:40:45–2:40:54 | I(M) follows its host, a detached legion carries its own battalions',t=>{
  const g=reopen(t,JSON.stringify(movement('axis')))
  const travel=id=>move([id],'C4118')
  const parent=italian('aresca-1st-regt-hq')
  const p=view(g).pieces
  assert.equal(p[tank].parent,parent)
  assert.equal(p[tank].attached_to,division)
  assert.equal(p[infantry].attached_to,legion)
  assert.equal(p[legion].attached_to,division)
  for(const id of [tank,legion,infantry])reject(g,'axis',travel(id),'19.4x')

  const joined=reopen(t,g.save())
  const party=issue(joined,'axis',travel(division)).find(e=>e.moved).moved
  assert.equal(party.pieces.length,14)
  for(const id of [division,tank,legion,infantry])assert.ok(party.pieces.includes(id))
  assert.ok(!party.pieces.includes(parent))
  roundTrip(joined)

  issue(g,'axis',detach(legion))
  const own=[legion,infantry,italian('133rd-infantry-bn'),italian('146th-infantry-bn')]
  const split=issue(g,'axis',travel(legion)).find(e=>e.moved).moved
  assert.deepEqual(split,{from:'C4218',to:'C4118',cost:1,pieces:own})
  const q=view(g).pieces
  assert.ok(!q[legion].attached_to)
  assert.equal(q[legion].parent,division)
  for(const id of own){
    assert.equal(q[id].location.hex,'C4118')
    if(id!==legion)assert.equal(q[id].attached_to,legion)
  }
  for(const id of [division,tank])assert.equal(q[id].location.hex,'C4218')
  assert.equal(q[legion].cp_spent,2)
  assert.equal(q[infantry].cp_spent,1)
  // The legion is assigned to the division, so its leaving stops neither (19.43).
  assert.ok(issue(g,'axis',travel(division)).some(e=>e.moved?.pieces.includes(tank)))
  roundTrip(g)
})

const read=path=>JSON.parse(readFileSync(new URL('../vendor/cna/data/'+path+'.json',import.meta.url)))
const oa=read('oa/it').formations

test('2:50:20–2:51:49 | a breakdown changes I(M) on the field, preserving its original listing',t=>{
  const record=()=>oa.flatMap(f=>f.units).find(u=>u.id===tank)
  const g=reopen(t,JSON.stringify(movement('axis')))
  const original=[{weapon:'M11/39',points:7}]
  assert.deepEqual(record().toe,original)
  assert.deepEqual(view(g).pieces[tank].weapons,original)
  // A separate seeded loss drills the bookkeeping with the same tank.
  const events=issue(g,'axis',move([division],'C4118','C4017'))
  const breakdown=events.find(e=>e['broke-down']?.piece===tank)['broke-down']
  assert.deepEqual(breakdown,{piece:tank,reading:64,percent:25,points:2,weapon:'M11/39'})
  assert.equal(breakdown.points,Math.ceil(7*breakdown.percent/100))
  const p=view(g).pieces[tank]
  assert.equal(p.toe,5)
  assert.deepEqual(p.weapons,[{weapon:'M11/39',points:5}])
  assert.equal(p.attached_to,division)
  assert.equal(p.parent,record().parent)
  const wreck=JSON.parse(g.save()).broken_down.C4017
  assert.deepEqual(wreck,[{side:'axis',nation:'it',weapon:'M11/39',points:2,this_stage:2}])
  assert.equal(p.toe+wreck[0].points,record().toe[0].points)
  roundTrip(g)
})

const libya=italian('1st-libyan-infantry-hq')
const tanks=italian('xxil-tank-bn')
const regulars=oa.find(f=>f.id==='1st-libyan-infantry-div-sibille').units
const battalions=regulars.filter(u=>u.id_code==='x').map(u=>u.id)
const force=[...regulars.map(u=>u.id),tanks]
function distribution(t){
  const g=Game.combinedGame('grazianis-offensive',9n)
  t.after(()=>g.free())
  LandOrders.deploy(g)
  for(let i=0;i<12;i++){
    const v=view(g)
    if(v.support?.phase==='logistics'&&v.to_act==='axis')return g
    issue(g,v.to_act,v.support?{campaign:'end'}:{'declare-initiative':{player_a:'axis'}})
  }
  assert.fail('Distribution did not open')
}

function beginMovement(g){
  for(let i=0;i<16;i++){
    const v=view(g)
    if(!v.support&&v.clock.segment==='movement')return
    issue(g,v.to_act,v.support?{campaign:'end'}:'pass')
  }
  assert.fail('Expected Axis movement')
}

test('3:24:08 | released first-line trucks stay behind and appear at a separate location on the map',t=>{
  const g=distribution(t)
  const parked=()=>g.state.logistics.axis.trucks
  const light=parked().find(tr=>tr.attached===libya&&tr.type==='light')
  const medium=parked().find(tr=>tr.attached===libya&&tr.type==='medium')
  const marker=hex=>Object.values(view(g).field.markers).find(m=>m.hex===hex)?.truck??0
  const orders=()=>view(g).support.commands.map(x=>x.id)
  assert.deepEqual([light.count,medium.count,marker('C4020')],[10,15,25])
  issue(g,'axis',{campaign:'source-C4020'})
  const release='detach-'+light.id
  assert.ok(orders().includes(release))
  issue(g,'axis',{campaign:release})
  assert.ok(!orders().includes(release))
  assert.ok(orders().includes('detach-'+medium.id))
  reject(g,'axis',{campaign:'attach-'+light.id},'48.0')
  // Release changes the task, leaving the physical count unchanged.
  assert.equal(marker('C4020'),25)
  beginMovement(g)
  const already=marker('C3921')
  issue(g,'axis',move([libya],'C3921'))
  // The intervening reaction passes the private map to the Commonwealth.
  assert.equal(view(g).pending.reaction.side,'cw')
  issue(g,'cw','pass')
  assert.equal(view(g).to_act,'axis')
  const truck=id=>parked().find(tr=>tr.id===id)
  const summary=id=>{
    const {attached,hex,count,cp}=truck(id)
    return [attached,hex,count,cp]
  }
  assert.deepEqual(summary(light.id),[null,'C4020',10,0])
  assert.deepEqual(summary(medium.id),[libya,'C3921',15,1])
  assert.equal(view(g).pieces[libya].location.hex,'C3921')
  assert.deepEqual([marker('C4020'),marker('C3921')-already],[10,15])
  issue(g,'axis','end-segment')
  roundTrip(g)
})

// Control the opposing positions, supply and weather as in the two-step demo.
// Keep both runs identical until the choice to put the six battalions on trucks.
function approach(t){
  const s=JSON.parse(distribution(t).save())
  const defenders=['1-krrc','3-cldgds','4-rha','7-med','3-rha','1-rtr'].map(n=>'unit:cw:'+n)
  s.weather='normal'
  for(const id of force)s.pieces[id].location={hex:'C3922'}
  s.pieces[tanks].attached_to=libya
  for(const id of defenders)s.pieces[id].location={hex:'C3824'}
  const {axis,cw}=s.sandfront.logistics
  for(const tr of cw.trucks)if(defenders.includes(tr.attached))tr.hex='C3824'
  const light=axis.trucks.find(tr=>tr.attached===libya&&tr.type==='light')
  const medium=axis.trucks.find(tr=>tr.attached===libya&&tr.type==='medium')
  Object.assign(light,{hex:'C3922',count:20,fuel:160,cargo:{ammo:0,fuel:300,stores:40,water:280}})
  Object.assign(medium,{hex:'C3922',count:15,fuel:90,cargo:{ammo:60,fuel:0,stores:0,water:0}})
  const heavy={...light,id:'T'+(++axis.serial),count:15,type:'heavy',fuel:90,cargo:{ammo:0,fuel:0,stores:0,water:0}}
  axis.trucks.push(heavy)
  axis.dumps.C3922={fuel:0,ammo:4,stores:0,water:140}
  axis.units[tanks].fuel=45
  return {save:JSON.stringify(s),carrier:heavy.id}
}

function prepare(t,{save,carrier},mounted){
  const g=reopen(t,save)
  issue(g,'axis',{campaign:'source-C3922'})
  if(mounted)for(const id of battalions)issue(g,'axis',{campaign:'mount-'+id+'-'+carrier})
  beginMovement(g)
  return g
}

function takeRoad(g,party){
  const first=issue(g,'axis',move(party,'C3822','C3823'))
  assert.deepEqual(view(g).pending['declare-zoc'].hexes,['C3824'])
  issue(g,'cw',{'declare-zoc':{exerting:['C3824']}})
  const second=issue(g,'axis',move(party,'C3823'))
  const travelled=[...first,...second].map(e=>e.moved).filter(Boolean)
  assert.deepEqual(travelled.map(e=>[e.from,e.to,e.cost]),[['C3922','C3822',1],['C3822','C3823',1]])
}

test('4:50:12–4:51:20 | two points spent by 1st Libyan, then compare the same march on foot and mounted',t=>{
  const position=approach(t)
  assert.equal(battalions.length,6)
  for(const mounted of [false,true]){
    const g=prepare(t,position,mounted)
    const p=view(g).pieces
    assert.equal(p[tanks].cpa,'30')
    for(const id of battalions){
      assert.equal(p[id].cpa,'10')
      assert.equal(p[id].motorised??0,mounted?5:0)
    }

    // Branch before entering the enemy's zone of control. A longer route
    // distinguishes the effective allowance from the printed HQ figure.
    const march=reopen(t,g.save())
    const path=['C3821','C3722','C3621','C3620','C3520','C3419','C3319','C3219']
    const events=issue(march,'axis',move([libya],...path))
    const steps=events.map(e=>e.moved).filter(Boolean)
    assert.deepEqual(steps.map(e=>e.to),path)
    assert.equal(steps.reduce((n,e)=>n+e.cost,0),12)
    const q=view(march).pieces
    for(const id of [libya,...battalions]){
      assert.equal(q[id].cp_spent,12)
      assert.equal(q[id].cohesion.dp_tally,mounted?0:2)
    }
    assert.equal(q[tanks].cohesion.dp_tally,0)
    assert.equal(q[tanks].cp_spent,12)
    roundTrip(march)

    takeRoad(g,[libya])
    const after=view(g).pieces
    for(const id of force){
      assert.equal(after[id].location.hex,'C3823')
      assert.equal(after[id].cp_spent,2)
      assert.equal(after[id].cohesion.dp_tally,0)
    }
    if(!mounted){
      const spent=after[libya].cp_spent
      const allowance=Number(p[battalions[0]].cpa)
      assert.equal(allowance-spent,8)
      assert.equal(spent/allowance,0.2)
    }
    roundTrip(g)
  }
})

// Keep the same eight surviving CV33 points, defending stack and native dice.
// Sending only the tanks into the assault makes the morale source observable.
test('6:10:41–6:11:05 | 1st Libyan leads an attached tank attack, a detached XXI(L) uses its own morale',t=>{
  const position=approach(t)
  const guards='unit:cw:3-cldgds'
  for(const detached of [false,true]){
    const g=prepare(t,position,true)
    if(detached)issue(g,'axis',detach(tanks))
    takeRoad(g,detached?[libya,tanks]:[libya])
    issue(g,'cw','pass')
    issue(g,'axis','end-segment')
    const p=view(g).pieces
    assert.equal(p[tanks].toe,8)
    assert.equal(p[tanks].abbreviation,'XXI(L)')
    assert.equal(p[tanks].attached_to??null,detached?null:libya)
    assert.deepEqual([p[libya].morale,p[tanks].morale],[-2,0])
    assert.deepEqual([p[libya].cohesion.level,p[tanks].cohesion.level],[0,0])
    for(const side of ['axis','cw'])issue(g,side,{'gun-positions':{forward:[]}})
    for(const side of ['axis','cw'])issue(g,side,{barrage:{fires:[]}})
    issue(g,'cw','pass')
    const assign=(side,piece,part)=>issue(g,side,{'assign-forces':{assignments:[{piece,close_assault:[part]}]}})
    assign('axis',tanks,{points:8,target:'C3824'})
    assign('cw',guards,{points:6})
    const events=issue(g,'axis',{assault:{target:'C3824'}})
    if(detached){
      const ask=view(g).pending.losses.ask
      assert.equal(ask.needed,1)
      const option=ask.options.find(o=>o.piece===guards)
      assert.equal(option.rate,2)
      events.push(...issue(g,'cw',{'take-losses':{losses:[{...option,points:1}]}}))
    }
    const dice=events.map(e=>e['die-rolled']).filter(Boolean)
    assert.deepEqual(dice.map(d=>d.value),[65,24,62,22])
    assert.equal(dice[0].purpose,'morale of '+(detached?tanks:libya))
    const result=events.find(e=>e.assault).assault
    assert.deepEqual(result.attackers,[tanks])
    assert.deepEqual([result.attacker_raw,result.defender_raw,result.basic],[8,24,-2])
    assert.equal(result.shifts,detached?-4:-6)
    assert.equal(result.defender.toe_lost,detached?1:0)
    roundTrip(g)
  }
})
