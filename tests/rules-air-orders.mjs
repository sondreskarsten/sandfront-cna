import {test} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {Game,LandOrders} from '../land-runtime.mjs'
import {view,issue,reopen,campaign,roundTrip} from './video-tools.mjs'

const r = {
  aim:['ok','41.34','41.12'], standby:[8,0,8], cap:['ok','37.15','37.24','37.24','40.32'],
  cross:[5,1,5], split:Array.from({length:2},()=>({planes:[[5,5,5,5],[5,0,0,5],[2,0,0,2]],excess:'37.15'})), order:['ok','41.44'], refit:9, ethiopia:'62.33',
  room:[1,0], full:[false,true], ship:['30.16','30.16','ok','ok','30.25']
}
const rules=process.env.SANDFRONT_RULES
if(rules)test('R 3a7317f | reproduce air and fleet decisions',()=>{
  const git=(...args)=>execFileSync('git',['-C',rules,...args],{encoding:'utf8'}).trim()
  assert.equal(git('rev-parse','HEAD'),'3a7317f801a2e5466500f9679fcfa5083a1d14fc')
  assert.equal(git('status','--porcelain','--','R','NAMESPACE','data','inst/variants'),'')
  const script=fileURLToPath(new URL('../audit/2026-12-28-air-orders/oracle.R',import.meta.url))
  const output=execFileSync(process.env.RSCRIPT||'Rscript',['--vanilla',script,rules],{encoding:'utf8'})
  assert.deepEqual(JSON.parse(output),r)
})
const ok=code=>code==='ok'
const {SandAir:air,SandConvoys:sea}=globalThis
const choices=c=>air.options(c).map(o=>o.id)
function orders(c,...ids){
  for(const id of ids){
    assert.ok(choices(c).includes(id),'Unavailable order '+id)
    air.act(c,id)
  }
}

// Two stocked fields, deterministic dice, no flak. See video-air-orders.mjs.
const area='C4409'
function desk(){
  const c={scenario:'operation-crusader',group:3,phase:'air',turn:57,stage:3,
    side:'axis',logs:[],effects:[],view:{weather:'normal',initiative:'cw',pieces:{}},
    roll:max=>max,emit:x=>c.logs.push(x),effect:x=>c.effects.push(x)}
  c.air=air.create(c)
  c.air.start--
  const squad=(side,i,nation,model,base,qty)=>Object.assign(c.air[side].squadrons[i],{
    nation,model,base,qty,armed:qty,ready:qty,fuelled:qty,pilots:[]
  })
  c.air.axis.squadrons=[
    squad('axis',0,'de',65,'C4414',12),
    squad('axis',1,'it',45,'C4414',9),
    squad('axis',2,'de',75,'C4414',9),
    // §43 allocation. Keep three bomber units off map, two on Crete.
    squad('axis',3,'de',77,'Crete',12),squad('axis',4,'de',77,'Crete',12),
    squad('axis',5,'de',77,'Sicily',12)
  ]
  c.air.cw.squadrons=[squad('cw',0,'cw',5,'C4807',12),squad('cw',1,'cw',5,'C4807',12)]
  const stock=base=>({dumps:{[base]:{fuel:100,ammo:100,stores:100,water:100}},units:{},pipe:{},trucks:[],dummies:[]})
  c.logistics={axis:stock('C4414'),cw:stock('C4807')}
  const piece=(id,side,hex,toe,weapon)=>({id,side,nation:side==='cw'?'cw':'de',kind:'combat',toe,
    location:{hex},unit_type:weapon?'Tank Bn-Eq':'Infantry Bn-Eq',weapons:weapon?[{weapon,points:toe}]:[]})
  c.view.pieces={
    target:piece('target','cw','C4029',6),
    foot:piece('foot','cw',area,6),
    armor:piece('armor','cw',area,3,'Matilda'),
    axisTank:piece('axisTank','axis','C4028',8,'Pz IIIH')
  }
  assert.ok(air.validate(c.air))
  return c
}

function plan(c,side,...ids){
  c.side=side
  c.lastSide=side==='cw'
  air.begin(c)
  orders(c,...ids)
  air.finish(c)
  if(c.air.joined&&c.lastSide)settle(c)
}
// The planes that meet are paired as printed: neither side gives an order.
function settle(c){
  const phase=c.phase
  c.phase='scramble'
  for(const side of ['axis','cw']){
    Object.assign(c,{side,lastSide:side==='cw'})
    air.finish(c)
  }
  c.phase=phase
}
function resolve(c,...responses){
  assert.ok(c.air.placed)
  c.phase='scramble'
  plan(c,'axis')
  plan(c,'cw',...responses)
}
test('37.15, 37.24, 40.32 | eight waiting fighters consume readiness and one facility slot',()=>{
  const c=desk()
  c.air.cw.bases.C4807.capacity=1
  plan(c,'axis','sector.'+area,'A3.pin.day.'+area)
  c.side='cw'
  c.lastSide=true
  air.begin(c)
  const response='scramble.C1.'+area
  const premature=choices(c).includes(response)
  orders(c,'sector.'+area,'size.8','C1.scramble.day.'+area+'.8','sector.'+area)
  const wing=c.air.cw
  const waiting=wing.squadrons[0].flying
  const available=choices(c)
  const one=wing.orders.length
  const capacity=available.includes('C1.cap.day.'+area) ? air.ready(c,wing.squadrons[0]) : 0
  assert.deepEqual([capacity>=4,capacity>=5,available.includes('C2.cap.day.'+area),
    available.includes('C2.scramble.day.'+area),premature],r.cap.map(ok))
  assert.equal(one,1)
  assert.equal(wing.sorties,0)
  air.finish(c)
  c.roll=()=>1
  resolve(c,response)
  assert.ok(c.logs.some(line=>line.includes('scramble succeeds')))
  assert.deepEqual([waiting,wing.squadrons[0].flying,wing.sorties],r.standby)
})

test('41.12, 41.34 | no bombing of coastal shipping or invented targets',()=>{
  const c=desk()
  c.convoys=sea.create(c)
  c.side='cw'
  c.air.cw.squadrons[0].model=31
  c.convoys.ships[0].hex='C4321'
  air.begin(c)
  orders(c,'sector.C4321')
  const ids=choices(c)
  assert.deepEqual(['port','fleet','unknown'].map(kind=>ids.includes('C1.'+kind+'.day.C4321')),r.aim.map(ok))
})

test('40.27, 42.12 | a patrol intercepts a detachment en route and leaves the home planes alone',()=>{
  const c=desk()
  plan(c,'axis','sector.'+area,'via.'+area,'sector.C4108','size.5','A1.transfer.day.C4108.5')
  const sent=c.air.axis.orders[0].count
  plan(c,'cw','sector.'+area,'C1.cap.day.'+area)
  const at=h=>c.air.axis.squadrons.find(q=>q.base===h&&q.model===65).qty
  assert.deepEqual([sent,c.logs.filter(x=>x.includes('CAP intercepted flights to C4108')).length,at('C4108')],r.cross)
  assert.equal(at('C4414'),7)
})

test('42.11–12 | two detachments share fuelled strength and preserve separate servicing bills',()=>{
  for(const [i,h] of ['C4218','C4108'].entries()){
    const c=desk(), a=c.air.axis, q=a.squadrons[0]
    q.pilots=[2,2,2,3,3,1,1,1]
    a.bases.C4108.capacity=a.bases.C4108.maximum=2
    air.begin(c)
    orders(c,'sector.C4108','size.5','A1.transfer.day.C4108.5','sector.'+h,'size.2')
    const second='A1.transfer.day.'+h+'.2'
    assert.ok(choices(c).includes(second),second)
    orders(c,second)
    assert.equal(q.flying,7)
    assert.ok(air.validate(c.air))
    orders(c,'sector.C4108')
    assert.equal(choices(c).includes('A1.transfer.day.C4108'),h!=='C4108')
    orders(c,'size.6')
    assert.equal(choices(c).includes('A1.transfer.day.C4108.6'),ok(r.split[i].excess))
    air.finish(c)
    plan(c,'cw')
    const split=a.squadrons.filter(x=>x.model===65)
    assert.deepEqual(split.map(x=>[x.qty,x.fuelled,x.ready,x.armed]),r.split[i].planes)
    assert.deepEqual(split.map(x=>[x.base,x.flying,x.fuelDebt.length,x.pilots.length]),[
      ['C4414',0,0,1],['C4108',0,5,5],[h,0,2,2]])
    assert.equal(a.sorties,7)
    assert.ok(air.validate(c.air))
  }
})

test('41.44 | night order placed first, day dump strike resolved first',()=>{
  const c=desk()
  c.convoys=sea.create(c)
  c.air.cw.squadrons[0].model=43
  c.air.cw.squadrons[1].model=31
  c.logistics.axis.dumps.C4321={fuel:20,ammo:20,stores:20,water:20}
  plan(c,'axis')
  plan(c,'cw','sector.C4321','C1.fort.night.C4321','sector.C4321','C2.dump.day.C4321')
  const day=c.logs.findIndex(x=>x.includes('Commonwealth Bomb dump'))
  const night=c.logs.findIndex(x=>x.includes('Commonwealth Bomb fortifications'))
  assert.ok(day>=0 && night>=0)
  assert.deepEqual([day<night,night<day],r.order.map(ok))
  assert.equal(c.logistics.axis.dumps.C4321.ammo,18)
})

test('38.35 | captured German planes use their own refit modifier with Commonwealth ground support',()=>{
  const c=desk(), guest=c.air.cw.squadrons[1]
  c.stage=2
  c.air.start--
  c.roll=()=>1
  Object.assign(guest,{model:65,make:'de',ready:0,fuelled:0})
  plan(c,'axis')
  plan(c,'cw')
  assert.equal(guest.ready,r.refit)
})

test('62.33, 34.82 | the last Crusader slot opens extra Commonwealth ground support',()=>{
  const c=desk(), a=c.air.cw
  c.side='cw'
  c.phase='arrivals'
  c.air.crews=true
  c.convoys=sea.create(c)
  // Saturate printed counters, while keeping the allowance by aircraft count open.
  const add=(base,crew)=>a.squadrons.push({...a.squadrons[0],id:'C'+(1000+a.squadrons.length),base,crew})
  for(let i=1;i<=53;i++){
    const id='unit:cw:sgsu-'+i
    c.view.pieces[id]={id,side:'cw',nation:'cw',kind:'combat',toe:1,location:{hex:'C4807'},unit_type:'SGSU'}
    add('C4807',id)
  }
  for(const h of ['Kabrit','Fayid','Port Said'])
    for(let i=0;i<a.bases[h].maximum;i++)add(h)
  const extra=()=>sea.options(c).some(o=>o.id==='crew.C1.E3613')
  const room=()=>a.bases['Abu Seier'].capacity-a.squadrons.filter(q=>q.base==='Abu Seier').length
  const before=[room(),extra()]
  add('Abu Seier')
  assert.deepEqual([before[0],room()],r.room)
  assert.deepEqual([before[1],extra()],r.full)
  assert.equal(Boolean(a.bases.Ethiopia),ok(r.ethiopia))
})

test('30.16, 30.25, 30.36 | half guns after repair and port time after firing',t=>{
  const ship='ship:cw:valiant'
  const g=Game.newGame('grazianis-offensive',7n)
  t.after(()=>g.free())
  LandOrders.deploy(g)
  issue(g,view(g).to_act,{'declare-initiative':{player_a:'axis'}})
  issue(g,'axis','pass')
  issue(g,'cw','pass')
  const s=JSON.parse(g.save())
  assert.equal(s.clock.phase,'cw-fleet')
  s.clock.game_turn=2
  function sail(damage,crippled,owed=0){
    Object.assign(s.fleet[ship],{damage,crippled,owed,recalled:owed>0})
    const a=reopen(t,JSON.stringify(s))
    issue(a,'axis','pass')
    const before=a.save()
    const result=JSON.parse(a.apply('cw',JSON.stringify({station:{ship,hex:'C4807'}})))
    if(result.illegal){
      assert.equal(result.illegal.case,crippled?'30.3x':'30.1x')
      assert.ok(before===a.save())
    }else assert.equal(view(a).pieces[ship].location.hex,'C4807')
    return !!result.ok
  }
  assert.deepEqual([sail(4,true),sail(3,true),sail(3,false),sail(2,false),sail(0,false,1)],r.ship.map(ok))
})

test('42.12 | both human seats can split through campaign commands and reload before resolution',t=>{
  const g=campaign(t,'operation-crusader',7n)
  for(let i=0;i<60;i++){
    const v=view(g)
    if(v.support?.phase==='air')break
    if(v.support){issue(g,v.to_act,{campaign:'end'});continue}
    const pass=JSON.parse(g.apply(v.to_act,JSON.stringify('pass')))
    if(!pass.ok){
      const orders=LandOrders.candidates(g,v)
      issue(g,v.to_act,(orders.find(c=>['back','hold','decline','end','pass'].includes(c.id))??orders[0]).order)
    }
  }
  const flights=[['axis','A1','A4829'],['cw','C1','E1730']]
  const before={}
  for(const [side,id,h] of flights){
    assert.equal(view(g).support.phase,'air')
    assert.deepEqual(view(g).support.routes,[])
    before[side]=g.state.air[side].squadrons.map(q=>q.id)
    for(const n of [5,2]){
      for(const key of ['sector.'+h,'size.'+n,id+'.transfer.day.'+h+'.'+n]){
        const cmd=view(g).support.commands.find(o=>o.id===key)
        assert.equal(cmd?.hex,h,key)
        issue(g,side,{campaign:key})
      }
    }
    assert.deepEqual(view(g).support.routes.map(r=>r.to),[h,h])
    roundTrip(g)
    issue(g,side,{campaign:'end'})
  }
  for(const [side,,h] of flights){
    const added=g.state.air[side].squadrons.filter(q=>!before[side].includes(q.id))
    assert.deepEqual(added.map(q=>[q.base,q.qty,q.fuelled,q.fuelDebt.length]),[[h,5,0,5],[h,2,0,2]])
  }
})
