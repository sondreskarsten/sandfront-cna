import test from 'node:test'
import assert from 'node:assert/strict'
import {LandOrders} from './land-runtime.mjs'
import {campaign,issue,reopen,view} from './tests/video-tools.mjs'

// Isolate the empty front and Bardia battery with ordinary opening
// counters. The campaign checkpoint itself is not part of the tests.
test('A covered garrison can reinforce a silent line and fire on armour',t=>{
  const cover='unit:it:10th-gaf-s-di-c-arty-regt', gun='unit:it:30-gaf-antitank-bn'
  const empty='unit:it:xxi-corps-artillery-regt', target='unit:cw:1-rtr'
  const s=JSON.parse(campaign(t,'campaign-game',19n).save())
  s.clock={game_turn:1,stage:1,phase:'movement-combat',half:'A',segment:'movement'}
  s.initiative=s.player_a='axis'
  s.pending=null
  s.sandfront.queue=[]
  const locations={[gun]:'C4321',[cover]:'C4321',[empty]:'C3426',[target]:'C3427'}
  s.pieces=Object.fromEntries(Object.entries(s.pieces).filter(([id])=>locations[id]))
  for(const p of Object.values(s.pieces)){
    p.location={hex:locations[p.id]}
    p.parent=null
    delete p.attached_to
  }
  const {axis}=s.sandfront.logistics
  axis.units[empty].ammo=0
  axis.units[gun].short=25
  axis.dumps={}
  const g=reopen(t,JSON.stringify(s)), before=g.save()
  const pick=LandOrders.candidates(g)[0]
  assert.ok(g.save()===before)
  assert.deepEqual(pick.order.move?.pieces,[gun])
  assert.equal(pick.order.move.path.at(-1),'C3426')
  const events=issue(g,'axis',pick.order)
  assert.equal(events.reduce((n,e)=>n+(e.moved?.cost||0),0),11)
  assert.ok(events.some(e=>e.campaign?.includes('18 fuel for 11 movement CP')))
  const after=view(g)
  assert.equal(after.pieces[cover].location.hex,'C4321')
  assert.equal(after.pieces[gun].location.hex,'C3426')
  let attacked=false
  for(let n=0;n<16 && !attacked;n++){
    const v=view(g),{order}=LandOrders.candidates(g,v)[0]
    const out=issue(g,v.to_act,order)
    if(order.assault){
      assert.equal(order.assault.target,'C3427')
      assert.equal(v.field.units[gun].ammo,6)
      assert.ok(out.some(e=>e['losses-due']?.side==='axis'))
      attacked=true
    }
  }
  assert.ok(attacked)
})

// A second fixture exercises the ordinary probe limit and the separate
// case where arrivals from the boxes have used the entire movement budget.
function choose({count=5,guard=false,absent=false,near=false,blocked=false,
    held=false,unarmed=false,dry=false,empty=false,stock=false,missing=false,
    enemy='Tank Bn-Eq',dp=0,interrupt=false,pin=false,cycle=0,away=false,
    withdrawing=false,ordinary=false,offTarget=false,already=false,loaded=false,distant=false}={}){
  const piece=(id,hex='C4321')=>({id,kind:'combat',side:'axis',toe:3,location:{hex},cpa:'15'})
  const pieces={
    gun:{...piece('gun'),unit_type:'Anti-tank Bn-Eq',garrison_of:'C4321'},
    cover:{...piece('cover'),unit_type:guard?'Infantry guard':'Infantry',garrison_of:'C4321'},
    line:piece('line','C3426'),
    foe:{...piece('foe',near?'C4322':'C3427'),unit_type:enemy,side:'cw'}
  }
  if(distant)pieces.gun.cpa='1'
  if(absent)delete pieces.cover
  if(away)pieces.sent={...piece('sent','C4221'),garrison_of:'C4321'}
  const moved=already?['gun']:[]
  for(let i=0;i<16;i++){
    const id='r'+i
    pieces[id]=piece(id,'A2704')
    if(i<count)moved.push(id)
  }
  const units=Object.fromEntries(Object.keys(pieces).map(id=>[id,{ammo:8,dry:0}]))
  if(unarmed)units.cover.ammo=0
  if(dry)units.gun.dry=1
  if(empty)units.gun.ammo=0
  if(missing)delete units.line
  else units.line.ammo=loaded?1:0
  const v={to_act:'axis',scenario:'campaign-game',combined:true,pieces,moved,cycle,
    withdrawals_due:withdrawing?{gun:true}:{},
    clock:{phase:'movement-combat',segment:'movement',game_turn:30,stage:3},
    field:{units,pins:pin?['gun']:[],markers:stock?[{hex:'C3426',ammo:1}]:[]}}
  const probes=[],ok='{"ok":[]}',illegal='{"illegal":{"reason":"C3426 stacking"}}'
  const model={
    reachable(side,raw){
      const [id]=JSON.parse(raw)
      probes.push(id)
      if(held)return illegal
      if(id!=='gun' && !ordinary)return ok
      const hex=id!=='gun'?'B5925':offTarget?'C3527':'C3426'
      return JSON.stringify({ok:[{hex,path:[hex],cp:11,dp,may_be_interrupted:interrupt}]})
    },
    preview:()=>ok,apply:()=>blocked?illegal:ok,free(){},fork:()=>model
  }
  const pick=LandOrders.candidates(model,v)[0]
  return {move:pick.order.move?.pieces[0],probes}
}

test('One battery check after arrivals or within the eleven ordinary probes',()=>{
  assert.deepEqual(choose(),{move:'gun',probes:['gun']})
  const open=choose({count:0})
  assert.equal(open.move,'gun')
  assert.equal(open.probes.length,11)
  assert.equal(open.probes.at(-1),'gun')
  const regular=choose({count:0,ordinary:true})
  assert.ok(regular.move.startsWith('r'))
  assert.ok(!regular.probes.includes('gun'))
})

test('Preserve cover, visible contact, supply, movement rules and stacking',()=>{
  for(const key of ['guard','absent','near','blocked','held','unarmed','dry','empty','stock',
      'missing','dp','interrupt','pin','cycle','away','withdrawing','offTarget','already','loaded','distant']){
    const r=choose({[key]:true})
    assert.equal(r.move,undefined,key)
    assert.ok(r.probes.length<=1,key)
  }
  assert.equal(choose({enemy:'Infantry'}).move,undefined)
})

// An independent Fort Maddalena control. Use the campaign air window
// with a mobile squadron but no ready strike aircraft. An ordinary
// Hussars move tests the same unoccupied field after both air orders.
test('One transfer protects fuelled aircraft before a ground overrun',t=>{
  const start=campaign(t,'campaign-game',19n)
  let s
  for(let i=0;i<120;i++){
    const v=view(start)
    if(v.to_act==='axis' && v.support?.phase==='air'){
      s=JSON.parse(start.save())
      break
    }
    issue(start,v.to_act,LandOrders.candidates(start,v)[0].order)
  }
  assert.ok(s)
  s.clock.half='B'
  const base='C3019', rear='B4921', rider='unit:cw:11-hus'
  const defender='unit:it:fort-maddalenna-garrison-bn'
  s.pieces[defender].location={hex:'C3420'}
  s.pieces['unit:cw:1-rtr'].location={hex:'C3520'}
  s.pieces[rider].location={hex:'C3024'}
  for(const p of Object.values(s.pieces)){
    if(p.location?.hex===base && p.kind==='ground-support')p.location={hex:'C3014'}
  }
  for(const side of ['axis','cw']){
    for(const q of s.sandfront.air[side].squadrons){
      q.ready=q.armed=0
      if(q.id!=='A7')q.fuelled=0
    }
  }
  const covered=structuredClone(s)
  covered.pieces['unit:it:sgsu-7'].location={hex:base}
  assert.equal(LandOrders.candidates(reopen(t,JSON.stringify(covered)))[0].order.campaign,'end')
  const routes=[]
  for(const evacuate of [false,true]){
    const g=reopen(t,JSON.stringify(s)),before=g.save()
    const prior=view(g)
    assert.ok(!prior.field.markers.some(m=>m.hex===base && m.air))
    const pick=LandOrders.candidates(g,prior)[0].order
    assert.ok(g.save()===before)
    assert.equal(pick.campaign,'sector.'+rear)
    if(evacuate){
      issue(g,'axis',pick)
      const move=LandOrders.candidates(g)[0].order
      assert.equal(move.campaign,'A7.transfer.day.'+rear)
      issue(g,'axis',move)
      assert.equal(LandOrders.candidates(g)[0].order.campaign,'end')
    }
    issue(g,'axis',{campaign:'end'})
    for(let i=0;i<8;i++){
      const v=view(g)
      if(v.to_act==='cw' && !v.pending && v.clock.segment==='movement')break
      issue(g,v.to_act,LandOrders.candidates(g,v)[0].order)
    }
    const r=JSON.parse(g.reachable('cw',JSON.stringify([rider]),'move')).ok.find(x=>x.hex===base)
    assert.ok(r && !r.dp && !r.may_be_interrupted)
    routes.push(r.path)
    const out=issue(g,'cw',{move:{pieces:[rider],path:r.path}})
    assert.ok(out.some(e=>e.campaign?.includes((evacuate?58:70)+' Axis aircraft lost')))
  }
  assert.deepEqual(routes[0],routes[1])
})

test('Evacuation leaves planned sorties and missing transfers alone',()=>{
  const choose=({busy=false,positive=false,blocked=false,other=false,unavailable=false,
      distant=false,unsafe=false,withdrawn=false,interrupted=false}={})=>{
    const unit=(side,hex,unit_type='Infantry')=>({kind:'combat',side,location:{hex},toe:2,unit_type})
    const base='B4921'
    const pieces={tank:unit('cw','C3520','Tank Bn-Eq'),line:unit('axis',withdrawn?'C3422':'C3420'),
      rear:unit('axis',base)}
    if(unsafe)pieces.foe=unit('cw','B4923')
    const commands=[{id:'sector.'+base,hex:base,title:base,section:'Friendly airfields'}]
    if(positive)commands.unshift({id:'flight',priority:2,title:'Attack'})
    const v={combined:true,clock:{},to_act:'axis',pieces,support:{phase:'air',title:'Air',commands,
      routes:busy?[{mission:'transfer'}]:[],lines:[]}}
    const orders=unavailable?[]:[{id:'A7.transfer.day.'+base,priority:interrupted?2:0}]
    let forks=0,freed=0
    const model={
      situation:()=>({side:other?'cw':'axis',pages:{air:[{id:'A7',hex:distant?'A3019':'C3019'}]}}),
      fork(){
        forks++
        return {apply:()=>blocked?'{"illegal":{}}':'{"ok":[]}',
          view:()=>JSON.stringify({to_act:'axis',support:{phase:'air',target:base,commands:orders}}),
          free(){freed++}}
      }
    }
    const pick=LandOrders.candidates(model,v)[0]
    assert.equal(forks,freed)
    assert.ok(forks<=1)
    return pick.order.campaign
  }
  assert.equal(choose(),'sector.B4921')
  assert.equal(choose({positive:true}),'flight')
  for(const key of ['busy','blocked','other','unavailable','distant','unsafe','withdrawn','interrupted'])
    assert.equal(choose({[key]:true}),'end',key)
})
