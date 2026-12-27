import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Game,LandOrders} from './land-runtime.mjs'
const p=globalThis.SandProduction,v=globalThis.SandConvoys
function ctx(overrides={}){
  const c={scenario:'campaign-game',group:1,turn:1,stage:1,phase:'production',side:'axis',
    view:{pieces:{},replacement_room:{}},roll:()=>1,events:[],effects:[],...overrides}
  c.emit=x=>c.events.push(x)
  c.effect=x=>c.effects.push(x)
  c.convoys=v.create(c)
  c.production=p.create(c)
  // The two Autoblinda 40 points of 60.31 have a test of their own.
  c.production.axis.stocks=[]
  return c
}
function order(c,...ids){
  for(const id of ids){
    const old=JSON.stringify(c.production)
    const options=p.options(c)
    assert.equal(new Set(options.map(x=>x.id)).size,options.length)
    assert.equal(JSON.stringify(c.production),old)
    assert.ok(options.some(x=>x.id===id),'Missing '+id+' among '+options.map(x=>x.id).join(', '))
    p.act(c,id)
    assert.equal(p.validate(structuredClone(c.production)),true)
  }
}
const records=['logistics','air','convoys','production','training']
// A campaign rolls its own dice for the records it keeps. Copies of the
// records can be edited and take the dice of the test.
function copies(c,roll=c.roll){
  for(const k of records)if(c[k])c[k]=structuredClone(c[k])
  return Object.assign(c,{roll})
}
const keep=(game,c)=>{for(const k of records)if(c[k])game.state[k]=c[k]}
// A ledger without its starting supplies and trucks.
function empty(c){
  c.logistics=SandLogistics.create(c)
  for(const side of ['axis','cw'])Object.assign(c.logistics[side],{dumps:{},trucks:[],dummies:[]})
  return c
}
const landed=(c,side)=>c.logistics[side].trucks.map(t=>[t.hex,t.type,t.count])
test('All 67 production chart rows and native weapon aliases resolve by nation',()=>{
  const native=JSON.parse(readFileSync(new URL('./vendor/cna/data/tables/weapon-systems.json',import.meta.url)))
  let total=0
  for(const nation of ['cw','de','it'])for(let i=0;i<24;i++){
    const r=p.product(nation+i)
    if(!r)continue
    total++
    if(!r.weapon)continue
    const id=native.oa_names[nation][r.weapon]
    const weapon=native.rows.find(w=>w.nation===nation&&(id?w.id===id:w.weapon===r.weapon))
    assert.ok(weapon,r.weapon+' missing from '+nation)
    assert.equal(weapon.class,r.stats.class)
  }
  assert.equal(total,67)
})
test('Campaign balances, finite pools and score all change with purchase',()=>{
  const c=ctx({turn:3})
  const short=ctx({scenario:'short-campaign-game',turn:26,group:2})
  assert.deepEqual([p.score(c),p.score({...c,side:'cw'})],[2493,958])
  assert.deepEqual([p.score(short),p.score({...short,side:'cw'})],[2401,878])
  assert.equal(p.score({...short,scenario:'rommels-arrival'}),0)
  assert.equal(p.product('it16').reduced,60)
  assert.equal(p.product('cw3').reduced,230)
  p.begin(c);order(c,'buy-it16-5')
  assert.equal(p.score(c),2488)
  assert.throws(()=>p.act(c,'buy-it16-1'))
  const x=structuredClone(c.production)
  x.axis.orders.it16[3]=6
  assert.throws(()=>p.validate(x))
  const y=structuredClone(c.production)
  y.axis.incoming[0].n=9
  assert.throws(()=>p.validate(y))
})
test('Planning turn controls calendar, fortnight and turn maxima and chart expiry',()=>{
  const c=ctx({turn:31,side:'cw'})
  p.begin(c);order(c,'buy-cw15-5');p.finish(c)
  assert.equal(p.score(c),953)
  c.turn=34;p.begin(c)
  assert.throws(()=>p.act(c,'buy-cw15-1'))
  c.turn=35;p.begin(c);order(c,'buy-cw15-1')
  c.turn=77;p.begin(c)
  assert.throws(()=>p.act(c,'buy-cw15-1'))
  const d=ctx({turn:47})
  p.begin(d);order(d,'buy-de1-2')
  d.turn=48;p.begin(d)
  assert.throws(()=>p.act(d,'buy-de1-1'))
  d.turn=49;p.begin(d);order(d,'buy-de1-2')
  const f=ctx({turn:39})
  p.begin(f);order(f,'buy-it14-2')
  assert.equal(f.production.axis.stocks[0].hex,'Tunisia')
  assert.equal(f.production.axis.incoming.length,0)
})
test('Short campaign staff orders opening deficiencies within a finite budget and leaves other choices manual',()=>{
  const game=Game.combinedGame('short-campaign-game',7n)
  try{
    LandOrders.deploy(game)
    const side=game.ctx({side:'cw'}),before=p.score(side)
    const requested=[]
    for(let i=0;i<35;i++){
      const v=JSON.parse(game.view()),pick=LandOrders.candidates(game,v)[0]
      if(v.support?.phase==='convoys')break
      if(v.support?.phase==='production'){
        if(v.to_act==='axis')assert.match(pick.order.campaign,/^(end|buy-it16-5)$/,'Only the tankettes of I(L) and II(L) are below strength and available.')
        else requested.push(pick.order.campaign)
      }
      assert.ok(JSON.parse(game.apply(v.to_act,JSON.stringify(pick.order))).ok)
    }
    assert.deepEqual(requested,[],'§61.38: the Commonwealth plans no points before play.')
    assert.equal(p.score(side),before)
    const next=game.ctx({phase:'production',side:'cw',turn:27,stage:1})
    p.begin(next)
    assert.ok(p.options(next).some(x=>x.id==='buy-cw18-1'&&!x.priority))
    assert.equal(next.production.cw.need.cw12,8,'The empty 1 RTR requests A9 cruisers.')
    for(let i=0;i<9;i++){
      const pick=p.options(next).filter(x=>x.priority>0).sort((a,b)=>b.priority-a.priority)[0]
      if(!pick)break
      requested.push(pick.id);p.act(next,pick.id)
    }
    assert.deepEqual(requested,['buy-cw0-2','buy-cw3-4'])
    assert.equal(before-p.score(next),6)
    p.begin(next)
    assert.ok(!p.options(next).some(x=>x.id.startsWith('buy-cw3-')&&x.priority>0),'Guns in transit cover existing demand.')
  }finally{game.free()}
})
test('Staff accounts for shipments at sea, future orders, truck lift and manual purchases',()=>{
  const c=ctx({turn:11})
  p.begin(c);order(c,'buy-it0-1');p.finish(c)
  c.turn=12;p.begin(c);order(c,'buy-it0-1','buy-it0-1');p.finish(c)
  c.phase='convoys';v.begin(c);v.finish(c)
  assert.equal(c.convoys.scheduled[13].orders[0].cargo.it0,1)
  c.view.pieces.i={id:'i',side:'axis',kind:'combat',nation:'it',unit_type:'Infantry Bn-Eq',toe:1,location:{hex:'C4807'}}
  c.view.replacement_room.i=5
  c.turn=13;c.phase='production';p.begin(c)
  const automatic=()=>p.options(c).filter(x=>x.priority>0).map(x=>x.id)
  assert.deepEqual(automatic(),['buy-it0-2'])
  order(c,'buy-it0-1')
  assert.deepEqual(automatic(),['buy-it0-1'])
  c.convoys.production.push({due:15,kind:'medium',count:50},{due:15,kind:'heavy',count:8})
  assert.deepEqual(v.forecast(c,15),{minimum:9000,truckCount:58,truckTons:5200})
  assert.deepEqual(automatic(),[])
  order(c,'buy-it0-1')
})
test('A stocked Nofilia enables one automatic onward leg for a Tripoli replacement',()=>{
  const game=Game.combinedGame('short-campaign-game',7n)
  try{
    LandOrders.deploy(game)
    const c=copies(game.ctx({phase:'replacement',side:'axis',turn:43,stage:1}))
    c.production.axis.orders.de16={41:1}
    p.land(c,'Tripoli',{de16:1})
    c.turn=45;p.begin(c);p.finish(c)
    c.phase='drafts';p.begin(c)
    const route=()=>p.options(c).find(o=>o.id==='move-1-A2703')
    assert.equal(route(),undefined)
    SandLogistics.deposit(c,'A2703',{water:10,stores:10,fuel:30})
    assert.ok(route()?.priority>0)
    order(c,'move-1-A2703')
    assert.equal(c.production.axis.stocks[0].hex,'A2703')
    assert.ok(c.production.axis.stocks[0].transit)
    assert.equal(route(),undefined)
  }finally{game.free()}
})
test('An eligible on-map zero-strength 1 RTR can absorb its first trained A9',()=>{
  const game=Game.combinedGame('short-campaign-game',7n)
  try{
    LandOrders.deploy(game)
    const id='unit:cw:1-rtr'
    assert.equal(game.board.pieces[id].toe,0)
    // Seed one earlier planning round to have the trained point ready now.
    const c=game.ctx({phase:'production',side:'cw',turn:20,stage:1})
    p.begin(c);order(c,'destination','city-E3613','buy-cw12-1');p.finish(c)
    for(const stage of [1,2,3])p.arrivals({...c,turn:24,stage})
    for(let i=0;i<35;i++){
      const v=JSON.parse(game.view())
      const rebuild=v.support?.commands.find(x=>x.id==='attach-cw12-'+id+'-1')
      const pick=rebuild?{campaign:rebuild.id}:LandOrders.candidates(game,v)[0].order
      assert.ok(JSON.parse(game.apply(v.to_act,JSON.stringify(pick))).ok)
      if(rebuild)break
    }
    assert.equal(game.board.pieces[id].toe,1)
    assert.ok(game.board.pieces[id].weapons.some(w=>w.weapon==='A9'&&w.points===1))
  }finally{game.free()}
})
test('Priority reservations reduce actual lift, land once, train for three stages, then absorb locally',()=>{
  const c=empty(ctx({turn:5}))
  p.begin(c);order(c,'destination','port-6-1','buy-it0-5');p.finish(c)
  c.turn=6;c.phase='convoys';v.begin(c)
  const plan=c.convoys.scheduled[7]
  assert.deepEqual(plan.orders,[{lane:6,stage:1,cargo:{it0:5}}])
  v.act(c,'dispatch-7-rear');v.act(c,'clear-7')
  assert.deepEqual(plan.orders,[{lane:6,stage:1,cargo:{it0:5}}])
  v.act(c,'dispatch-7-rear');v.finish(c)
  c.turn=7;v.begin(c);v.finish(c)
  c.phase='arrivals';v.begin(c);v.begin(c)
  assert.deepEqual(Object.keys(c.logistics.axis.dumps),['Tripoli'])
  const {ammo,fuel,stores}=c.logistics.axis.dumps.Tripoli
  assert.equal(4*ammo+fuel/8+stores,9000-5*30)
  assert.equal(c.production.axis.stocks[0].n,5)
  const unit={id:'I',side:'axis',nation:'it',kind:'combat',unit_type:'Infantry Bn-Eq',name:'Bersaglieri',location:{hex:'C4807'},toe:3}
  c.view.pieces.I=unit;c.view.replacement_room.I=3
  c.phase='replacement';c.stage=3;p.begin(c)
  assert.equal(p.options(c).length,0)
  c.turn=8;c.stage=1;p.begin(c)
  order(c,'attach-it0-I-2')
  assert.equal(c.effects[0].amount,2)
  assert.equal(c.production.axis.stocks[0].n,1)
  assert.throws(()=>p.act(c,'attach-it0-I-1'))
  assert.equal(p.options(c).length,0,'Never recommend a zero-point rebuild')
})
test('A naval raid rounds replacement losses by nationality and type and never refunds points',()=>{
  const c=ctx({turn:59,roll:()=>6})
  c.air=SandAir.create(c)
  Object.assign(c.air.cw.squadrons.find(q=>q.id==='C17'),{model:24,qty:18,ready:18,fuelled:18,armed:18})
  p.begin(c);order(c,'buy-it18-1','buy-it19-1','buy-de17-1');p.finish(c)
  c.phase='convoys';c.turn=60;v.begin(c);v.finish(c)
  c.turn=61;v.begin(c);v.finish(c)
  c.side='cw';for(const q of c.air.cw.squadrons)q.assigned=c.turn
  v.begin(c)
  v.act(c,'recon-2-C3-8');v.finish(c)
  c.phase='lanes';v.begin(c);v.act(c,'strike-2-C17-0')
  v.finish(c)
  assert.ok(c.events.some(x=>x.includes('444 bomb points')&&x.includes('40% loss')))
  c.side='axis';c.phase='arrivals';v.begin(c)
  const lots=c.production.axis.stocks
  assert.equal(lots.length,1)
  assert.equal(lots[0].id,'it19')
  assert.equal(lots[0].ready,(61-1)*3+7)
  assert.equal(p.score(c),2490)
})
test('CW four-turn delay, even stage distribution, one infantry city and restricted Alexandria truck share',()=>{
  const c=empty(ctx({turn:11,side:'cw',roll:()=>6}))
  p.begin(c);order(c,'trucks','destination','city-E3714','buy-cw3-4')
  p.finish(c);p.finish(c)
  const a=c.production.cw
  assert.ok(a.incoming.every(x=>x.due===15))
  const totals=[1,2,3].map(i=>a.incoming.filter(x=>x.stage===i).reduce((n,x)=>n+x.n,0))
  assert.ok(Math.max(...totals)-Math.min(...totals)<=1)
  c.turn=15
  for(const stage of [1,2,3]){c.stage=stage;p.arrivals(c);p.arrivals(c)}
  const trucks={}
  for(const [h,,n] of landed(c,'cw'))trucks[h]=(trucks[h]||0)+n
  assert.deepEqual(trucks,{E1730:22,E3613:7})
  assert.ok(a.stocks.filter(x=>x.id==='cwInf').every(x=>x.hex==='E3714'))
  assert.equal(a.stocks.filter(x=>x.id==='cwInf').reduce((n,x)=>n+x.n,0),20)
  assert.equal(p.score(c),954)
  assert.ok(p.validate(c.production))
})
test('Combined short campaign restores two TOE to an actual unit, charges native CP and reloads exactly',()=>{
  const game=Game.combinedGame('short-campaign-game',7n)
  try{
    LandOrders.deploy(game)
    // Seed an earlier order with the real production, arrivals and truck code.
    const c=game.ctx({turn:21,stage:1,side:'cw',phase:'production'})
    copies(c,()=>6)
    p.begin(c);p.finish(c)
    for(let stage=1;stage<=3;stage++)p.arrivals({...c,turn:25,stage,phase:'arrivals'})
    keep(game,c)
    const victim=game.board.pieces['unit:cw:1-essex']
    assert.equal(victim.location.hex,'E1730')
    game.raw.resolveSupport(JSON.stringify([{kind:'loss',piece:victim.id,amount:2}]))
    game._view=null
    let rebuilt=false
    for(let i=0;i<60;i++){
      const view=JSON.parse(game.view())
      const attach=view.support?.commands.find(x=>x.id==='attach-cwInf-'+victim.id+'-2')
      const earmark=view.support?.phase==='replacement'&&view.to_act==='cw'&&
        view.support.commands.find(x=>x.id==='assign-1-'+victim.id+'-2'||x.id==='assign-1')
      const cmd=attach||earmark?{campaign:(attach||earmark).id}:LandOrders.candidates(game,view)[0].order
      const result=JSON.parse(game.apply(view.to_act,JSON.stringify(cmd)))
      assert.equal(result.illegal,undefined)
      if(attach){rebuilt=true;break}
    }
    assert.ok(rebuilt)
    assert.equal(game.board.pieces[victim.id].toe,victim.toe)
    assert.equal(game.board.pieces[victim.id].cp_spent,1)
    assert.equal(game.state.production.cw.stocks.reduce((n,x)=>n+x.n,0),18)
    const copy=Game.load(game.save())
    try{assert.ok(copy.save()===game.save())}finally{copy.free()}
  }finally{game.free()}
})
test('A trained infantry draft occupies actual trucks and cannot redeploy twice in one stage',()=>{
  const game=Game.combinedGame('campaign-game',7n)
  try{
    LandOrders.deploy(game)
    const c=game.ctx({phase:'drafts',turn:12,side:'cw',stage:1})
    p.land(c,'E1730',{cwInf:6})
    c.turn=13;p.begin(c)
    const local=()=>c.logistics.cw.trucks.filter(t=>t.hex==='E1730').reduce((n,t)=>n+t.count,0)
    const before=local()
    order(c,'route-1','move-1-E1830')
    const lot=c.production.cw.stocks[0]
    assert.equal(before-local(),6)
    assert.equal(lot.n,6)
    assert.equal(lot.hex,'E1830')
    assert.equal(p.options(c).length,0)
    assert.ok(SandLogistics.validate(c.logistics))
    assert.throws(()=>p.act(c,'move-1-E1830'))
  }finally{game.free()}
})
test('Draft convoys may enter declared enemy control only with a friendly combat unit present',()=>{
  const game=Game.combinedGame('campaign-game',7n)
  try{
    LandOrders.deploy(game)
    const c=game.ctx({phase:'drafts',turn:12,side:'cw',stage:1})
    p.land(c,'E1730',{cwInf:6})
    c.turn=13;p.begin(c)
    order(c,'route-1')
    assert.ok(p.options(c).some(o=>o.id==='move-1-E1830'))
    c.view={...c.view,campaign_zoc:{cw:['E1829','E1830'],axis:[]}}
    assert.throws(()=>p.act(c,'move-1-E1830'))
    const unit=Object.values(c.view.pieces).find(x=>x.kind==='combat'&&x.side==='cw'&&x.toe>0&&x.location?.hex==='E1829')
    c.view.pieces={...c.view.pieces,[unit.id]:{...unit,location:{hex:'E1830'}}}
    order(c,'move-1-E1830')
    assert.equal(c.production.cw.stocks[0].hex,'E1830')
    assert.deepEqual(c.view.campaign_zoc.cw,['E1829','E1830'])
  }finally{game.free()}
})
test('Trained gun crews move over the actual Commonwealth railroad and reserve westbound capacity',()=>{
  const game=Game.combinedGame('short-campaign-game',7n)
  try{
    LandOrders.deploy(game)
    const c=game.ctx({phase:'production',turn:31,stage:1,side:'cw'})
    copies(c,()=>1)
    p.begin(c);order(c,'destination','city-E3613','buy-cw3-4');p.finish(c)
    for(let stage=1;stage<=3;stage++)p.arrivals({...c,turn:35,stage})
    c.turn=36;c.phase='drafts'
    SandLogistics.begin({...c,phase:'logistics'})
    p.begin(c)
    order(c,'route-1','train-1-D3714')
    assert.deepEqual(c.logistics.cw.troops,['west'])
    assert.equal(SandLogistics.railHop(c,'E3613','D3714',1),null)
    assert.equal(c.production.cw.stocks[0].hex,'D3714')
    assert.equal(c.production.cw.stocks[0].n,4)
    assert.equal(c.production.cw.stocks[0].fed,36)
    assert.equal(p.options(c).length,0)
    assert.ok(SandLogistics.validate(c.logistics))
  }finally{game.free()}
})
test('Earmarking preserves assignment on split, responds to withdrawal, and captures untrained points',()=>{
  const c=ctx({side:'cw',turn:87})
  const p1={id:'first',nation:'cw',side:'cw',kind:'combat',unit_type:'Infantry Bn-Eq',toe:4,location:{hex:'E1730'},id_code:'p',name:'First'}
  const p2={...p1,id:'second',name:'Second'}
  c.view.pieces={first:p1,second:p2}
  p.land(c,'E1730',{cwInf:8})
  const a=c.production.cw
  assert.equal(a.stocks[0].recipient,'first')
  c.stage=2;c.phase='replacement';p.begin(c)
  order(c,'assign-1','assign-1-second-4')
  assert.deepEqual(a.stocks.map(x=>[x.recipient,x.n]),[['first',4],['second',4]])
  p1.location={withdrawn:true};c.phase='drafts';p.begin(c)
  assert.ok(a.stocks.every(x=>x.recipient==='second'))
  c.stage=3;c.phase='replacement'
  c.view.pieces.enemy={...p2,id:'enemy',side:'axis'}
  p.begin(c)
  assert.equal(a.stocks.length,0)
})
test('§20.77 limits a whole-unit training waiver to July 1942 and eligible 1/2 infantry',()=>{
  const c=ctx({side:'cw',turn:86,phase:'replacement'})
  const unit={id:'inf',name:'Infantry',kind:'combat',nation:'cw',side:'cw',toe:5,location:{hex:'E1730'},id_code:'p',unit_type:'Infantry Bn-Eq'}
  c.view.pieces.inf=unit
  p.land(c,'E1730',{cwInf:4})
  p.begin(c)
  assert.throws(()=>p.act(c,'upgrade-infantry-inf'))
  c.turn=87;p.begin(c)
  assert.throws(()=>p.act(c,'upgrade-infantry-inf'))
  p.land(c,'E1730',{cwInf:1})
  unit.id_code='m'
  assert.throws(()=>p.act(c,'upgrade-infantry-inf'))
  unit.id_code='p'
  order(c,'upgrade-infantry-inf')
  assert.deepEqual(c.effects,[{kind:'infantry-upgrade',piece:'inf',amount:5}])
  assert.equal(c.production.cw.stocks.length,0)
  c.view.campaign_upgrades={inf:{infantry:true}}
  p.land(c,'E1730',{cwInf:5})
  assert.throws(()=>p.act(c,'upgrade-infantry-inf'))
})
test('Recce upgrades reject CW infantry divisions, non-armoured reconnaissance and engineers',()=>{
  for(const [nation,id_code,item,turn] of [['cw','ll','cw20',35],['de','ff','de16',41],['it','ww','it17',33]]){
    const side=nation==='cw'?'cw':'axis',h=side==='axis'?'Tripoli':'E1730'
    const c=ctx({side,turn,phase:'production'})
    const u={id:'car',nation,name:'Armoured car',side,kind:'combat',unit_type:'Reconnaissance Battalion-Eq',
      id_code,vehicle:'armoured-car',location:{hex:h},toe:2,parent:'hq'}
    c.view.pieces.car=u
    c.view.pieces.hq={id:'hq',name:'7th Armoured Div HQ',kind:'hq',side,nation,location:{hex:h},toe:1}
    p.begin(c);order(c,'buy-'+item+'-1');p.finish(c)
    c.production[side].incoming=c.production[side].incoming.filter(x=>x.id!==item)
    c.turn+=4;c.phase='replacement'
    p.land(c,h,{[item]:1})
    const key='upgrade-recce-'+item+'-car'
    p.begin(c)
    assert.throws(()=>p.act(c,key))
    c.turn+=2;p.begin(c)
    if(side==='cw'){
      c.view.pieces.hq.name='4th Indian Div HQ'
      assert.throws(()=>p.act(c,key))
      c.view.pieces.hq.name='18th Australian Brigade'
      assert.throws(()=>p.act(c,key))
      c.view.pieces.hq.name='7th Armoured Div HQ'
    }
    u.vehicle='truck'
    assert.throws(()=>p.act(c,key))
    u.vehicle='armoured-car';u.unit_type='Engineer Bn/Coy-Eq'
    assert.throws(()=>p.act(c,key))
    u.unit_type='Reconnaissance Battalion-Eq'
    // §20.55: no upgrade before game-turn 39.
    const now=c.turn
    c.turn=38
    assert.throws(()=>p.act(c,key))
    c.turn=now
    order(c,key)
    assert.deepEqual(c.effects,[{kind:'recce-upgrade',piece:'car',amount:1}])
    assert.equal(c.production[side].stocks.length,0)
  }
})
test('Real Alexandria units consume Stuarts and July infantry and retain native ratings through a save',()=>{
  const game=Game.combinedGame('short-campaign-game',7n)
  try{
    LandOrders.deploy(game)
    for(let i=0;i<65&&game.board.clock.phase!=='organisation';i++){
      const view=JSON.parse(game.view())
      const cmd=LandOrders.candidates(game,view)[0].order
      const result=JSON.parse(game.apply(view.to_act,JSON.stringify(cmd)))
      assert.equal(result.illegal,undefined)
    }
    assert.equal(game.board.clock.phase,'organisation')
    const context=(turn,stage,phase)=>{
      const c=game.ctx({side:'cw',turn,stage,phase})
      c.roll=()=>6
      return c
    }
    // Advance the production ledger independently of board movement so both
    // printed units remain together at their historical Alexandria location.
    const place='E3613',car='unit:cw:11-hus',inf='unit:cw:1-buffs'
    assert.equal(game.board.pieces[car].vehicle,'armoured-car')
    const purchase=context(35,1,'production')
    p.begin(purchase)
    order(purchase,'destination','city-'+place,'buy-cw20-1','buy-cw20-1','buy-cw20-1')
    p.finish(purchase)
    for(const stage of [1,2,3])p.arrivals(context(39,stage,'arrivals'))
    const c=context(41,3,'replacement')
    p.begin(c)
    const tank=c.production.cw.stocks.find(x=>x.id==='cw20')
    if(tank.recipient!==car)order(c,'assign-'+tank.uid,'assign-'+tank.uid+'-'+car+'-3')
    assert.equal(game.board.replacement_room[car],2)
    for(let i=1;i<=3;i++){
      order(context(41,3,'replacement'),'upgrade-recce-cw20-'+car)
      game.flush()
      assert.equal(game.board.campaign_upgrades[car].recce,i)
      assert.equal(game.board.pieces[car].toe,Math.min(8,6+i))
    }
    const june=context(83,1,'production')
    p.begin(june);p.finish(june)
    for(const stage of [1,2])p.arrivals(context(87,stage,'arrivals'))
    const july=context(87,3,'replacement')
    p.begin(july)
    for(const lot of july.production.cw.stocks.filter(x=>x.id==='cwInf'&&x.hex===place&&x.ready>259))
      if(lot.recipient!==inf)order(july,'assign-'+lot.uid,'assign-'+lot.uid+'-'+inf+'-'+lot.n)
    order(july,'upgrade-infantry-'+inf)
    game.flush()
    assert.equal(game.board.pieces[inf].toe,6)
    assert.ok(game.board.campaign_upgrades[inf].infantry)
    const copy=Game.load(game.save())
    try{
      assert.deepEqual(copy.board.campaign_upgrades,game.board.campaign_upgrades)
      assert.ok(copy.save()===game.save())
    }finally{copy.free()}
  }finally{game.free()}
})
test('Malta accepts trained AA stock once and leaves production already spent',()=>{
  const c=empty(ctx({side:'cw',turn:11}))
  p.begin(c);order(c,'buy-cw1-1','buy-cw2-1');p.finish(c)
  const score=p.score(c)
  c.turn=15
  p.arrivals(c)
  assert.deepEqual(p.maltaAA(c),[])
  c.stage=2;p.arrivals(c)
  const light=p.maltaAA(c)[0]
  assert.equal(p.sendMaltaAA(c,light.uid),1)
  assert.throws(()=>p.sendMaltaAA(c,light.uid))
  c.stage=3
  const heavy=p.maltaAA(c)[0]
  assert.equal(p.sendMaltaAA(c,heavy.uid),4)
  assert.equal(p.score(c),score)
  assert.ok(p.validate(c.production))
})
test('Scheduled trucks arrive once per side even without a production phase',()=>{
  const c=empty(ctx({training:{},scenario:'rommels-arrival',group:2,turn:27,stage:3}))
  delete c.production
  p.arrivals(c);p.arrivals(c)
  assert.deepEqual(landed(c,'axis'),[['Tripoli','medium',40]])
  c.turn=28;c.side='cw'
  p.arrivals(c);p.arrivals(c)
  assert.deepEqual(landed(c,'cw'),[['E1730','light',30],['E1730','medium',74],['E1730','heavy',16]])
  assert.equal(landed(c,'axis').length,1)
  assert.ok(p.validateTraining(c.training))
})
test('Tiger convoy provides 47 additional specified tanks without charging production or duplicating landings',()=>{
  const c=ctx({training:{},side:'cw',turn:32,stage:3})
  const balance=p.score(c)
  p.arrivals(c);p.arrivals(c)
  const a=c.production.cw
  assert.deepEqual(Object.fromEntries(a.stocks.map(x=>[x.id,x.n])),{cw11:4,cw15:13,cw18:27,cw14:3})
  assert.ok(a.stocks.every(x=>x.hex==='E3613'&&x.ready===102))
  assert.equal(p.score(c),balance)
  assert.ok(p.validate(c.production))
  a.stocks[0].n++
  assert.throws(()=>p.validate(c.production))
})
test('SAS receives one TOE only after training three assigned points for twelve quiet stages',()=>{
  const c=ctx({turn:7,side:'cw',phase:'replacement',training:{}})
  const sas=c.view.pieces.sas={kind:'combat',name:'Special Air Service Bde',abbreviation:'SAS',id:'sas',
    id_code:'j',nation:'cw',side:'cw',unit_type:'Infantry Bn-Eq',location:{hex:'E1730'},toe:4}
  c.view.replacement_room.sas=1
  p.land(c,'E1730',{cwInf:3})
  const a=c.production.cw
  for(let i=0;i<13;i++){
    c.turn=7+Math.floor(i/3);c.stage=1+i%3
    sas.cp_spent=i===5?1:0
    p.begin(c)
    assert.throws(()=>p.act(c,'attach-cwInf-sas-1'))
    p.closeStage(c);p.closeStage(c)
    assert.equal(a.stocks[0].drills,i<5?i+1:i)
  }
  c.stage=2
  p.begin(c);order(c,'attach-cwInf-sas-1')
  assert.equal(a.stocks.length,0)
  assert.equal(c.effects[0].amount,1)
})
test('§§60.47, 61.38, 62.47, 63.38, 63.47: replacement points in the shorter scenarios',()=>{
  const total=(o,id)=>{
    const c=ctx(o);p.begin(c)
    const n=p.options(c).map(x=>x.id.match(new RegExp('^buy-'+id+'-(\\d+)$'))).filter(Boolean).map(m=>+m[1])
    return n.length?Math.max(...n):0
  }
  assert.equal(total({scenario:'operation-crusader',side:'cw',turn:58},'cw0')>0,true)
  assert.equal(total({scenario:'grazianis-offensive',side:'cw',turn:2},'cw0'),0,'60.47: none before November 1940')
  assert.equal(total({scenario:'italian-campaign',side:'cw',turn:2},'cw0'),0)
  assert.ok(total({scenario:'italian-campaign',side:'cw',turn:3},'cw0')>0,'game-turn 7 is the first of November')
  assert.ok(total({scenario:'operation-crusader',side:'axis',turn:56,stage:3},'de0')>0,'62.47')
  assert.equal(total({scenario:'the-last-chance',side:'axis',turn:102},'de0'),0,'63.47 of the last chance')
  const cw=(scenario,id)=>total({scenario,side:'cw',turn:101},id)
  assert.deepEqual(['cw9','cw17','cw22'].map(id=>cw('campaign-game',id)),[3,6,12])
  assert.deepEqual(['cw9','cw17','cw22'].map(id=>cw('the-long-retreat',id)),[1,2,7],'63.38: a tenth, rounded up')
  const axis=(scenario,id)=>total({scenario,turn:102},id)
  assert.deepEqual(['de1','de3','de11','de17'].map(id=>axis('campaign-game',id)),[2,1,3,5])
  assert.deepEqual(['de1','de3','de11','de17'].map(id=>axis('the-long-retreat',id)),[1,0,0,1],'63.47: a twentieth, rounded down')
})
test('§20.3 recognises abbreviated heavy weapons and parent HQs of airborne battalions',()=>{
  function trained(unit,points){
    const c=ctx({turn:98,phase:'replacement'})
    c.view.pieces.unit={kind:'combat',id:'unit',side:'axis',nation:'it',unit_type:'Infantry Bn-Eq',
      location:{hex:'C4807'},toe:3,...unit}
    c.view.replacement_room.unit=2
    for(const [id,n] of Object.entries(points))c.production.axis.orders[id]={96:n}
    p.land(c,'C4807',points)
    c.turn=99;p.begin(c)
    return c
  }
  const heavy=trained({name:'III/65 Heavy Wpns Bn'},{it0:2,it5:1})
  assert.throws(()=>p.act(heavy,'attach-it0-unit-2'))
  order(heavy,'attach-it0-unit-1')
  assert.deepEqual(heavy.production.axis.stocks.map(x=>[x.id,x.n]),[['it0',1]])
  const ramcke=trained({name:'I Bn (Kroh)',parent:'unit:de:ramcke-bde-hq',nation:'de'},{de0:2})
  order(ramcke,'attach-de0-unit-1')
  assert.equal(ramcke.production.axis.stocks.length,0)
  const folgore=trained({name:'V/186 Bn',parent:'unit:it:186th-airborne-regt-hq'},{it0:2})
  order(folgore,'attach-it0-unit-1')
  assert.equal(folgore.production.axis.stocks.length,0)
  const hq=trained({kind:'hq',name:'186th Airborne Regt HQ',unit_type:'Headquarters'},{it5:1})
  order(hq,'attach-it5-unit-1')
  assert.equal(hq.effects[0].weapon,'47/32')
})
test('Morale instruction needs a qualified battalion and six quiet stages, preserving completed work after an interruption',()=>{
  const c=ctx({training:{},side:'cw',phase:'training'})
  const unit={kind:'combat',id:'A',name:'Trainees',nation:'cw',side:'cw',toe:4,location:{hex:'E1730'},unit_type:'Infantry',status:'in-training',morale:0,max_morale:1}
  const instructor={...unit,id:'B',name:'Mentor',toe:1,toe_max:6,status:null,equivalent:'battalion',morale:1}
  c.view.pieces={A:unit,B:instructor}
  assert.throws(()=>p.trainingAct(c,'study-A'))
  // §17.35: a third of its assigned strength teaches.
  instructor.toe=2;instructor.unit_type='Tank Bn-Eq'
  assert.throws(()=>p.trainingAct(c,'study-A'))
  instructor.unit_type='Infantry'
  for(let stage=1;stage<=7;stage++){
    c.turn=Math.floor((stage-1)/3)+1;c.stage=(stage-1)%3+1
    p.trainingAct(c,'study-A')
    assert.throws(()=>p.trainingAct(c,'study-A'))
    assert.ok(p.validateTraining(structuredClone(c.training)))
    instructor.cp_spent=stage===3?1:0
    p.closeStage(c);p.closeStage(c)
    instructor.cp_spent=0
    if(stage===3)assert.equal(c.training.roster.A.completed,2)
    if(stage<7)assert.equal(c.effects.length,0)
  }
  assert.deepEqual(c.effects.map(x=>x.kind),['morale','release-training'])
  assert.throws(()=>p.validateTraining({roster:{A:{completed:6}}}))
})
test('Combined Graziani offers actual instructors and supports early release in native saves',()=>{
  const game=Game.combinedGame('grazianis-offensive',7n)
  try{
    LandOrders.deploy(game)
    const id='unit:cw:2-3-aus'
    for(let i=0;i<40&&game.current?.phase!=='training';i++){
      const view=JSON.parse(game.view())
      const order=LandOrders.candidates(game,view)[0].order
      assert.equal(JSON.parse(game.apply(view.to_act,JSON.stringify(order))).illegal,undefined)
    }
    assert.equal(game.current.phase,'training')
    assert.equal(game.board.pieces[id].morale,-3)
    assert.equal(game.board.pieces[id].max_morale,1)
    assert.equal(JSON.parse(game.apply('cw',JSON.stringify({campaign:'study-all'}))).illegal,undefined)
    assert.equal(game.state.training.roster[id].hex,'E1730')
    const copy=Game.load(game.save())
    try{
      assert.ok(copy.save()===game.save())
      assert.equal(JSON.parse(copy.apply('cw',JSON.stringify({campaign:'release-'+id}))).illegal,undefined)
      assert.notEqual(copy.board.pieces[id].status,'in-training')
      assert.equal(copy.board.pieces[id].morale,-3)
    }finally{copy.free()}
  }finally{game.free()}
})

test('anti-tank guns are offered to an infantry headquarters and to no more than it may hold',()=>{
  const c=ctx({phase:'replacement'})
  const hq={id:'hq',side:'axis',nation:'de',kind:'hq',name:'155th Schutzen Regt HQ',abbreviation:'155',id_code:'b',
    unit_type:'Headquarters',toe:0,location:{hex:'C4807'},weapons:[]}
  c.view.pieces.hq=hq
  c.view.gun_room={hq:{least:3,most:6}}
  const now=(c.turn-1)*3+c.stage
  c.production.axis.stocks=[{uid:1,id:'de12',n:4,hex:'C4807',ready:now,recipient:'hq'}]
  const guns=()=>p.options(c).map(x=>x.id).filter(x=>x.startsWith('guns-'))
  assert.deepEqual(guns(),['guns-de12-hq-4','guns-de12-hq-3'])
  p.act(c,'guns-de12-hq-4')
  assert.deepEqual(c.effects,[{kind:'anti-tank-guns',piece:'hq',amount:4,weapon:'5cm'}])
  assert.equal(c.production.axis.stocks.length,0)
  c.production.axis.stocks=[{uid:2,id:'de12',n:2,hex:'C4807',ready:now,recipient:'hq'}]
  assert.deepEqual(guns(),[])
  c.view.gun_room={hq:{least:1,most:2,weapon:'Pzjg1'}}
  assert.deepEqual(guns(),[])
  c.view.gun_room={}
  assert.deepEqual(guns(),[])
})
test('4.46: a unit takes the weapons of its line on the unit chart, and no more points of each',()=>{
  const offers=(unit,item,n=4)=>{
    const c=ctx({side:'cw',turn:98,phase:'replacement'})
    c.view.pieces.unit={kind:'combat',id:'unit',side:'cw',nation:'cw',location:{hex:'E3613'},toe:1,...unit}
    c.view.replacement_room.unit=12
    c.production.cw.stocks=[{uid:1,id:item,n,hex:'E3613',ready:0,recipient:'unit'}]
    return p.options(c).map(x=>x.id).filter(x=>x.startsWith('attach-'+item)).map(x=>+x.split('-').at(-1)).sort()
  }
  const item=name=>[...Array(24).keys()].map(i=>'cw'+i).find(id=>p.product(id)?.stats?.name.startsWith(name))
  const mixed=(guns,field)=>({id_code:'z',unit_type:'Anti-tank Bn-Eq',weapons:[{weapon:'2-pounder',points:guns},{weapon:'18-pounder',points:field}]})
  assert.deepEqual(offers(mixed(8,1),item('25-pounder')),[1,2],'three artillery points at most')
  assert.deepEqual(offers(mixed(8,3),item('25-pounder')),[])
  assert.deepEqual(offers(mixed(6,3),item('6-pounder')),[1,2],'eight anti-tank points at most')
  const hq=(id_code,weapons)=>({kind:'hq',id_code,unit_type:'Headquarters',weapons})
  assert.deepEqual(offers(hq('b',[]),item('Crusader')),[1],'one tank point')
  assert.deepEqual(offers(hq('b',[{weapon:'Stuart',points:1}]),item('Crusader')),[])
  assert.deepEqual(offers(hq('c',[{weapon:'4.5" Howitzer',points:1}]),item('25-pounder')),[1,2])
  assert.deepEqual(offers(hq('a',[]),item('25-pounder')),[])
})
