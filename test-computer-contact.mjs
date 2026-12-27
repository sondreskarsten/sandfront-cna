import {test} from 'node:test'
import assert from 'node:assert/strict'
import {LandOrders} from './land-runtime.mjs'
import {campaign,issue,reopen,view} from './tests/video-tools.mjs'

// A reduced version of the two approaches seen at GT31.1. Use opening
// units so this regression does not depend on a private campaign save.
test('A paid march can reinforce C3427 or engage an unarmed guard at C3821',t=>{
  const donor='unit:it:201st-machinegun-bn', armour='unit:cw:1-rtr', guns='unit:cw:3-rha'
  const enemy='unit:it:xxi-corps-artillery-regt', hq='unit:it:1st-libyan-infantry-hq'
  const start=JSON.parse(campaign(t,'campaign-game',19n).save())
  start.clock.phase='organisation'
  start.player_a=start.initiative='axis'
  start.pending=null
  start.sandfront.queue=[]
  start.pieces[donor].location={hex:'C3821'}
  start.prisoners={axis:{C3821:1},cw:{}}
  const g=reopen(t,JSON.stringify(start))
  issue(g,'axis',{'detail-guards':{piece:donor,points:1}})
  const s=JSON.parse(g.save())
  const guard=Object.keys(s.pieces).find(id=>s.pieces[id].guard===donor)
  assert.ok(guard)
  s.clock={game_turn:1,stage:1,phase:'movement-combat',half:'A',segment:'movement'}
  s.initiative=s.player_a='cw'
  s.pending=null
  s.sandfront.queue=[]
  const locations={[armour]:'D3903',[guard]:'C3821',[guns]:'C3427',[enemy]:'C3426',[hq]:'C4021'}
  s.pieces=Object.fromEntries(Object.entries(s.pieces).filter(([id])=>locations[id]))
  for(const p of Object.values(s.pieces)){
    p.location={hex:locations[p.id]}
    p.parent=null
    delete p.attached_to
  }
  const {cw,axis}=s.sandfront.logistics
  for(const truck of cw.trucks)if(truck.attached===armour)truck.attached=null
  cw.units[guns].fuel=0
  axis.dumps={}
  axis.units[enemy].ammo=0
  axis.units[guard]={fuel:0,ammo:0,water:0,stores:0,dry:0,short:0,half:false,pasta:false,cp:0,issue:0,issueHex:'C3821'}
  // A reported dump can cover all thirteen motorised points in normal
  // weather. At twelve, the ordinary approach remains the first pick.
  assert.equal(s.pieces[armour].toe+s.pieces[guns].toe,13)
  for(const water of [12,13]){
    cw.dumps={C3427:{water,fuel:0,ammo:0,stores:0},C3922:{water:0,fuel:30,ammo:0,stores:0}}
    const b=reopen(t,JSON.stringify(s)), before=b.save(), initial=view(b)
    assert.equal(initial.weather,'normal')
    const {order}=LandOrders.candidates(b,initial)[0]
    assert.ok(b.save()===before)
    assert.deepEqual(order.move.pieces,[armour])
    assert.equal(order.move.path.at(-1),water===13?'C3427':'C3922')
    const moved=issue(b,'cw',order)
    assert.equal(moved.reduce((n,e)=>n+(e.moved?.cost||0),0),water===13?14:15)
    // Separate the movement payment from fuel lost to the A9 breakdown.
    assert.ok(moved.some(e=>e.campaign?.includes('42 fuel for '+(water===13?14:15)+' movement CP')))
    assert.equal(moved.some(e=>e['broke-down']?.piece===armour),water===12)
    assert.equal(JSON.parse(b.save()).sandfront.logistics.cw.units[armour].fuel,water===13?28:24)
    // Let both commanders choose the reaction, gun, commitment and
    // assault orders. Surrender can resolve the order before any roll.
    const target=water===13?'C3426':'C3821'
    let events
    for(let n=0;n<20&&!events;n++){
      const v=view(b),pick=LandOrders.candidates(b,v)[0].order
      const out=issue(b,v.to_act,pick)
      if(pick.assault?.target===target)events=out
    }
    assert.ok(events,'No assault at '+target)
    assert.deepEqual(events.flatMap(e=>e.surrendered?.pieces||[]),[water===13?enemy:guard])
    assert.equal(events.some(e=>e.assault),false)
    if(water===13)assert.deepEqual(events.flatMap(e=>e['combat-cp']?.piece||[]).sort(),[armour,guns].sort())
    else assert.deepEqual(events.find(e=>e['prisoners-taken'])['prisoners-taken'],{side:'cw',hex:'C3922',points:1})
  }
})

// Keep movement and stacking validation separate from the tie-break.
function recommend({water=10,hot=false,dry=0,ammo=4,dp=0,cp=14,fuel=21,guard=false,
    interruption=false,blocked=false,empty=false,objective=false,wet=false,enemy=true,
    sentry=false,thirsty=false,screen=false,guarding=false,missing=false,prisoners=false,
    carrier=0,carrierLimit=0,motorised=false,unknown=false,attached=false,withdrawing=false,alone=false}={}){
  const p=(id,side,hex)=>({id,side,location:{hex},kind:'combat',toe:5})
  const side='cw', normal=objective?'C4021':'C3922'
  const pieces={m:p('m',side,'D3903'),a:p('a',side,'C3427'),
    e:p('e','axis',objective?'C4121':'C3821'),other:p('other','axis','C3426')}
  if(!enemy)pieces.other.kind='hq'
  if(sentry)pieces.other.unit_type='Infantry guard'
  if(guard)pieces.a.unit_type='Infantry guard'
  if(guarding)pieces.a.guard='prisoners'
  if(screen||attached)pieces.h=p('h',side,'C3427')
  if(attached)pieces.h.attached_to='a'
  if(motorised)Object.assign(pieces.m,{motorised:5,toe_max:6})
  const v={to_act:side,combined:true,scenario:'campaign-game',weather:hot?'hot':'normal',
    clock:{phase:'movement-combat',segment:'movement',game_turn:31,stage:1},moved:[],pieces,
    field:{units:{m:{ammo:5,dry:Number(thirsty)},a:{ammo,dry}},markers:[{hex:'C3427',water,dump:water},
      {hex:normal,water:wet?10:0,dump:30,fuel:30}]}}
  if(screen||attached)v.field.units.h={ammo:1,dry:0}
  if(missing)delete v.field.markers
  if(unknown)delete v.field.units.a
  if(prisoners)v.prisoners={cw:{C3427:1}}
  if(withdrawing)v.withdrawals_due={m:true}
  if(alone){
    pieces.m.kind='ground-support'
    v.pending={reaction:{eligible:['m']}}
  }
  // A field report is the only supply information the commander needs.
  const ok='{"ok":[]}', paths=[{hex:normal,path:[normal],cp:15,dp:0,fuel:21,carrier_fuel:carrierLimit}]
  if(!empty)paths.push({hex:'C3427',path:['C3427'],cp,dp,fuel,carrier_fuel:carrier,may_be_interrupted:interruption})
  const model={
    reachable:(_,ids)=>JSON.stringify({ok:JSON.parse(ids)[0]==='m'?paths:[]}),
    fork:()=>model,free(){},preview:()=>ok,
    apply:(_,order)=>blocked&&JSON.parse(order).move?.path.at(-1)==='C3427'?'{"illegal":{"case":"9.14"}}':ok
  }
  const pick=LandOrders.candidates(model,v)[0]
  return (alone?pick.order.react:pick.order.move)?.path.at(-1)
}

test('Reinforcement protects the whole issue, cost ceiling and legal alternatives',()=>{
  assert.equal(recommend(),'C3427')
  assert.equal(recommend({hot:true,water:20}),'C3427')
  assert.equal(recommend({motorised:true,water:18,carrier:5,carrierLimit:5}),'C3427')
  assert.equal(recommend({attached:true,water:15}),'C3427')
  for(const control of [{hot:true,water:19},{water:9},{ammo:0},{dry:1},{guard:true},{enemy:false},
      {sentry:true},{thirsty:true},{screen:true},{guarding:true},
      {missing:true},{unknown:true},{prisoners:true},{attached:true,water:14},
      {motorised:true,water:17},{carrier:1,fuel:20},{carrier:6,carrierLimit:5},
      {blocked:true},{empty:true},{interruption:true},{fuel:22},{cp:16},{dp:1},{wet:true}]){
    assert.equal(recommend(control),'C3922',JSON.stringify(control))
  }
  assert.equal(recommend({objective:true}),'C4021')
  for(const mode of [{withdrawing:true},{alone:true}]){
    const normal=recommend({...mode,water:0})
    assert.ok(normal)
    assert.equal(recommend(mode),normal)
  }
})
