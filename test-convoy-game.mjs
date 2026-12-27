import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import './sim-data.js'
import './land-runtime.mjs'

const api=globalThis.SandConvoys
const hexes=JSON.parse(readFileSync(new URL('./vendor/cna/data/map/hexes.json',import.meta.url))).hexes
function game(options={}){
  const ctx={scenario:'campaign-game',group:1,turn:1,stage:1,phase:'convoys',side:'axis',map:{hexes},
    view:{pieces:{}},air:null,messages:[],effects:[],roll:()=>1,...options}
  ctx.effect=x=>ctx.effects.push(x)
  ctx.emit=text=>ctx.messages.push(text)
  ctx.logistics=SandLogistics.create(ctx)
  for(const s of ['axis','cw'])Object.assign(ctx.logistics[s],{dumps:{},trucks:[],dummies:[]})
  ctx.convoys=api.create(ctx)
  return ctx
}
function dice(...rolls){return ()=>{assert.ok(rolls.length,'Unexpected roll');return rolls.shift()}}
// Every squadron is set aside for strategic missions, as in the air planning before the convoys.
function begin(c,phase='convoys',side='axis'){
  Object.assign(c,{phase,side})
  for(const q of c.air?.[side].squadrons||[])q.assigned=c.turn
  api.begin(c)
}
function play(c,...ids){
  for(const id of ids){
    const before=JSON.stringify(c.convoys)
    const choices=api.options(c)
    assert.equal(new Set(choices.map(x=>x.id)).size,choices.length)
    assert.equal(before,JSON.stringify(c.convoys))
    assert.ok(choices.some(x=>x.id===id),'Missing '+id+' among '+choices.map(x=>x.id).join(', '))
    api.act(c,id)
    assert.equal(api.validate(structuredClone(c.convoys)),true)
  }
}
const hull=(c,name)=>c.convoys.ports.find(p=>p.name===name)
const store=(c,h)=>c.logistics[c.side].dumps[h]??={ammo:0,fuel:0,stores:0,water:0}
const seeded=x=>max=>{x=x*48271%2147483647;return x%max+1}
const squad=(c,id)=>[...c.air.axis.squadrons,...c.air.cw.squadrons].find(q=>q.id===id)
// Real squadrons, with twelve Bf. 110 in Sicily.
function fleet(){
  const c=game()
  c.air=SandAir.create(c)
  Object.assign(squad(c,'A1'),{nation:'de',model:68,base:'Sicily'})
  return c
}
test('56.21 reproduces the November example and preplans September with exact chart limits',()=>{
  const c=game({turn:54,roll:dice(5,1,4)})
  begin(c)
  assert.deepEqual(c.convoys.scheduled[55],{turn:55,rate:'E',die:4,tons:21000,sealed:false,orders:[]})
  const d=game({roll:dice(1,5)})
  begin(d);begin(d)
  assert.deepEqual(Object.values(d.convoys.scheduled).map(x=>x.tons),[9000,15000])
  assert.deepEqual(api.lanes(d).map(x=>x.lane),[2,3,6])
  assert.equal(api.ports(d).find(p=>p.name==='Tobruk').level,2)
  play(d,'dispatch-1-front','dispatch-2-rear')
  const before=JSON.stringify(d.convoys)
  assert.throws(()=>api.act(d,'dispatch-1-front'))
  assert.equal(before,JSON.stringify(d.convoys))
  api.finish(d)
  assert.equal(d.convoys.sailing.length,3)
  assert.equal(d.convoys.scheduled[2].sealed,true)
  begin(d,'arrivals')
  assert.deepEqual(store(d,'C4807'),{ammo:85,fuel:1360,water:0,stores:170})
  api.begin(d)
  assert.equal(store(d,'C4807').ammo,85)
  assert.equal(hull(d,'Tobruk').used,24*680)
})
test('55.14, 55.17 and 56.14 handle port degradation, once-per-turn Bizerta checks and Greek lanes',()=>{
  const c=game({group:4,turn:31})
  begin(c)
  assert.deepEqual(api.lanes(c).map(x=>x.lane),[2,3,6])
  assert.deepEqual(api.lanes(c,32).map(x=>x.lane),[2,3,4,5,6])
  play(c,'custom-32','lane-32-3','stage-32-3-3','load-32-3-3-stores-834')
  play(c,'custom-32')
  assert.ok(api.options(c).find(x=>x.id==='lane-32-4').detail.endsWith('/ 0 t remaining per stage'))
  const d=game({turn:35,roll:dice(6,6,6,2)})
  begin(d)
  assert.equal(api.lanes(d).length,6)
  assert.equal(d.convoys.scheduled[36].rate,'G')
  play(d,'dispatch-36-rear')
  assert.equal(d.convoys.scheduled[36].orders[0].cargo.fuel,100000)
  d.turn++;begin(d)
  assert.equal(d.convoys.bizerta,true)
  assert.equal(d.convoys.bizertaRoll,12)
})
test('Optional 56.29 calendar preserves letter counts and all known die rolls',()=>{
  const c=game({roll:dice(2,4,6)})
  begin(c)
  const planned=structuredClone(c.convoys.scheduled)
  assert.equal(api.options(c).find(x=>x.id==='calendar').priority,0)
  play(c,'calendar')
  assert.throws(()=>api.act(c,'calendar-0')) // September is already rolled.
  play(c,'calendar-1','swap-1-9')
  assert.deepEqual(c.convoys.scheduled,planned)
  assert.equal(c.convoys.rates[1],'G')
  assert.equal(c.convoys.rates[9],'B')
  play(c,'calendar','calendar-2')
  assert.throws(()=>api.act(c,'swap-2-19')) // would repeat level G.
  play(c,'back')
  api.finish(c)
  c.turn=2
  begin(c)
  assert.equal(c.convoys.scheduled[3].rate,'G')
  assert.equal(c.convoys.scheduled[3].tons,50000)
  play(c,'calendar')
  assert.throws(()=>api.act(c,'calendar-1'))
  const altered=structuredClone(c.convoys)
  altered.rates[9]='F'
  assert.throws(()=>api.validate(altered),/calendar/)
  const short=game({scenario:'grazianis-offensive'})
  begin(short)
  assert.ok(!api.options(short).some(x=>x.id==='calendar'))
})
test('56.15 and 56.25 prevent rerouting, cancel lost ports and unload in the selected stage',()=>{
  const c=game()
  begin(c)
  play(c,'custom-1','lane-1-6','stage-1-6-2','load-1-6-2-fuel-10','load-1-6-2-stores-1','back','dispatch-2-front')
  api.finish(c)
  begin(c,'arrivals');assert.deepEqual(c.logistics.axis.dumps,{})
  c.stage=2;begin(c,'arrivals')
  assert.deepEqual(store(c,'C4807'),{ammo:0,fuel:10,stores:1,water:0})
  c.turn=2;c.stage=1;c.view.pieces.x={id:'x',side:'cw',kind:'combat',toe:1,location:{hex:'C4807'}}
  begin(c)
  assert.ok(c.messages.some(x=>x.includes('Lane 6 cancelled')))
  assert.ok(!c.convoys.sailing.some(x=>x.lane===6))
  assert.ok(!api.options(c).some(x=>x.id==='custom-2'))
})
test('Group 2 starts without a convoy and January 1943 has no fabricated shipping rate',()=>{
  const c=game({group:2,scenario:'rommels-arrival',turn:26,stage:3})
  begin(c)
  assert.deepEqual(Object.keys(c.convoys.scheduled),['27','28'])
  assert.equal(c.convoys.sailing.length,0)
  assert.equal(hull(c,'Benghazi').owner,'cw')
  const end=game({turn:110})
  begin(end)
  assert.equal(Object.keys(end.convoys.scheduled).length,0)
})
test('Operation Crusader closes after stage 1 of turn 65 for split and preset shipments',()=>{
  const c=game({scenario:'operation-crusader',group:3,turn:64,roll:()=>5})
  begin(c)
  play(c,'custom-65','lane-65-2')
  assert.throws(()=>api.act(c,'stage-65-2-2'))
  play(c,'back','dispatch-65-front')
  assert.ok(c.convoys.scheduled[65].orders.length>0)
  assert.ok(c.convoys.scheduled[65].orders.every(x=>x.stage===1))
})
test('Controlled port engineering spends supplies once, keeps mines and delays recovery after bombing',()=>{
  const p={id:'eng',kind:'combat',equivalent:'battalion',unit_type:'Engineer Battalion',toe:1,cp_spent:0,side:'axis',location:{hex:'C4807'}}
  const c=game({view:{pieces:{eng:p}}})
  Object.assign(store(c,'C4807'),{ammo:200,stores:100})
  begin(c,'arrivals')
  play(c,'unblock-C4807')
  assert.equal(hull(c,'Tobruk').blocked,2)
  assert.deepEqual(store(c,'C4807'),{ammo:175,fuel:0,stores:90,water:0})
  assert.throws(()=>api.act(c,'unblock-C4807'))
  api.damage(c,'C4807',4,'mine')
  assert.equal(hull(c,'Tobruk').mines,3)
  api.damage(c,'A4827',1)
  begin(c,'arrivals','cw');api.finish(c)
  assert.equal(hull(c,'Benghazi').damage,1)
  c.stage++;c.roll=dice(1,4,3);begin(c,'arrivals')
  play(c,'sweep-C4807')
  assert.equal(hull(c,'Tobruk').mines,1)
  begin(c,'arrivals','cw');api.finish(c)
  assert.equal(hull(c,'Benghazi').damage,0)
})
test('Commonwealth engineer headquarters clear Tobruk level by level and then the San Giorgio is gone (55.26, 30.17)',()=>{
  for(const [side,gone] of [['cw',true],['axis',false]]){
    const eng=side==='cw'
      ?{id:'eng',kind:'hq',name:'2nd NZ Div ^E',engineering:true,toe:0,cp_spent:0,side,location:{hex:'C4807'}}
      :{id:'eng',kind:'combat',equivalent:'battalion',unit_type:'Engineer Battalion',toe:1,cp_spent:0,side,location:{hex:'C4807'}}
    const wreck={id:'wreck',kind:'blockship',nation:'it',toe:0,cp_spent:0,side:'axis',location:{hex:'C4807'}}
    const c=game({view:{pieces:{eng,wreck}}})
    begin(c,'arrivals',side)
    hull(c,'Tobruk').owner=side
    for(let left=3;left--;c.stage++){
      assert.equal(c.effects.length,0)
      Object.assign(store(c,'C4807'),{ammo:25,stores:10})
      begin(c,'arrivals',side)
      play(c,'unblock-C4807')
      assert.equal(hull(c,'Tobruk').blocked,left)
    }
    assert.deepEqual(c.effects.map(x=>[x.kind,x.piece]),gone?[['wreck','wreck']]:[])
  }
})
test('Coastal ship receives one type, spends load, transit and discharge CP and observes both port limits',()=>{
  const c=game();begin(c,'arrivals')
  store(c,'Tripoli').ammo=300
  store(c,'Tripoli').fuel=2000
  play(c,'ship-A','embark-A-ammo-250')
  assert.equal(store(c,'Tripoli').ammo,50)
  assert.equal(c.convoys.ships[0].cp,45)
  assert.throws(()=>api.act(c,'embark-A-fuel-1'))
  play(c,'sail-A-A2703','discharge-A')
  assert.equal(c.convoys.ships[0].cp,15)
  assert.equal(store(c,'A2703').ammo,25)
  assert.equal(c.convoys.ships[0].amount,225)
  assert.throws(()=>api.act(c,'discharge-A'))
  assert.equal(hull(c,'Nofilia').used,100*24)
  assert.equal(hull(c,'Tripoli').used,1000*24)
  c.stage++
  begin(c,'arrivals')
  play(c,'ship-A','sail-A-C4807')
  assert.ok(c.convoys.ships[0].remaining>0)
  assert.equal(c.convoys.ships[0].cp,0)
})
test('A marked Commonwealth divisional HQ can block a harbour, an unmarked HQ cannot',()=>{
  const hq={kind:'hq',id:'hq',name:'Unmarked HQ',side:'cw',unit_type:'Headquarters',location:{hex:'D3714'},cp_spent:0}
  const c=game({shippingWindows:true,view:{pieces:{hq}}})
  begin(c,'harbour','cw')
  Object.assign(store(c,'D3714'),{ammo:25,stores:10})
  assert.throws(()=>api.act(c,'block-D3714'))
  hq.name='7th Armored Div HQ^E'
  c.busy=[hq.id]
  assert.throws(()=>api.act(c,'block-D3714'))
  c.busy=[]
  play(c,'block-D3714')
  assert.deepEqual(api.builders(c),[hq.id])
  assert.deepEqual(api.builders({...c,stage:2}),[])
  assert.equal(hull(c,'Mersa Matruh').blocked,1)
  assert.equal(store(c,'D3714').ammo,0)
  assert.equal(store(c,'D3714').stores,0)
})
test('Partial coastal loads, split deliveries and same-type top ups conserve supplies and CP',()=>{
  const c=game()
  begin(c,'arrivals')
  store(c,'Tripoli').ammo=200
  play(c,'ship-A','hold-embark-A-ammo','hold-add-100','hold-add-10','hold-add-1')
  const ship=c.convoys.ships[0]
  assert.equal(ship.cp,50)
  assert.equal(store(c,'Tripoli').ammo,200)
  assert.throws(()=>api.act(c,'sail-A-A2703'))
  play(c,'hold-confirm','sail-A-A2703','hold-discharge-A-ammo','hold-add-10','hold-add-1','hold-confirm')
  assert.equal(ship.cp,15)
  assert.equal(ship.amount,100)
  assert.equal(store(c,'A2703').ammo,11)
  assert.equal(store(c,'Tripoli').ammo,89)
  c.stage++;begin(c,'arrivals')
  store(c,'A2703').fuel=10
  play(c,'ship-A')
  assert.throws(()=>api.act(c,'embark-A-fuel-10'))
  play(c,'embark-A-ammo-11')
  assert.equal(ship.amount,111)
  assert.equal(ship.cp,45)
  assert.equal(store(c,'A2703').ammo,0)
  assert.equal(hull(c,'Nofilia').used,44*24)
})
test('Turn-limited truck orders reserve convoy tonnage two weeks in advance, then enter the logistics pool',()=>{
  const c=game({turn:6})
  begin(c,'arrivals')
  play(c,'order-medium-20')
  assert.throws(()=>api.act(c,'order-medium-1'))
  c.turn=7
  begin(c)
  const plan=c.convoys.scheduled[8]
  assert.equal(plan.orders[0].cargo.medium,20)
  play(c,'dispatch-8-rear')
  assert.equal(plan.orders[0].cargo.fuel,14800)
  api.finish(c)
  c.turn=8
  begin(c)
  api.finish(c);begin(c,'arrivals')
  assert.deepEqual(c.logistics.axis.trucks.map(t=>[t.hex,t.type,t.count]),[['Tripoli','medium',20]])
  assert.equal(hull(c,'Tripoli').used,7400*24)
})
test('Naval reconnaissance enables an attack by the production air squadrons with live range and readiness',async ()=>{
  const c=game()
  c.air=SandAir.create(c)
  begin(c)
  play(c,'dispatch-1-front')
  api.finish(c)
  begin(c,'convoys','cw')
  assert.ok(!api.options(c).some(x=>x.id.startsWith('strike')))
  const search=api.options(c).find(x=>x.id.startsWith('recon-6-')&&x.id.endsWith('-8')&&x.detail.includes('Sunderland'))
  assert.ok(search,'Sunderland must be able to search lane 6')
  play(c,search.id)
  assert.ok(!api.options(c).some(x=>x.id.startsWith('strike')),'41.65: every lane is searched before aircraft are assigned')
  api.finish(c)
  begin(c,'lanes','axis');api.finish(c)
  begin(c,'lanes','cw')
  play(c,'strike-all-6')
  assert.throws(()=>api.act(c,'strike-all-6'))
  const sorties=c.air.cw.sorties
  api.finish(c)
  assert.ok(c.air.cw.sorties>sorties)
  assert.ok(c.air.cw.sorties>8)
  assert.ok(c.messages.some(s=>s.includes('bomb points')))
  assert.ok(SandAir.validate(c.air))
  const cargo=c.convoys.sailing.find(x=>x.lane===6).cargo
  assert.ok(cargo.ammo<85&&cargo.fuel<1360&&cargo.stores<170)
  assert.equal(api.airDistance('Malta',2),35)
  assert.equal(api.airDistance('C4807',6),59) // 21 hexes via Derna plus 38, beating Tobruk’s direct 60.
  assert.equal(api.airDistance('Crete',1),Infinity)
})
test('Convoy CAP, flak, torpedo adjustment and cumulative type rounding apply once per lane',()=>{
  const c=fleet()
  begin(c)
  for(const stage of [1,2])
    play(c,'custom-1','lane-1-2','stage-1-2-'+stage,'load-1-2-'+stage+'-stores-1000','load-1-2-'+stage+'-ammo-1','back')
  assert.throws(()=>api.act(c,'cap-2-A1'),'Cover waits for the search, 41.65')
  api.finish(c)
  begin(c,'convoys','cw')
  play(c,'recon-2-C3-8')
  api.finish(c)
  begin(c,'lanes','axis')
  play(c,'cap-2-A1','release-2-A1','cap-2-A1')
  assert.equal(api.options(c).filter(o=>o.id.includes('cap-')).length,0)
  api.finish(c)
  begin(c,'lanes','cw')
  c.roll=seeded(27)
  play(c,'strike-2-C17-1')
  assert.ok(!c.messages.some(x=>x.includes('bomb points')),'Nothing resolves before both sides finish')
  api.finish(c)
  assert.ok(c.messages.some(x=>x.includes('1 Axis fighters down · 2 AA (0 suppressed) · 5 Commonwealth aircraft lost · 0 aborted')))
  assert.ok(c.messages.some(x=>x.includes('40 bomb points')&&x.includes('5% loss')))
  assert.deepEqual([squad(c,'A1').qty,squad(c,'A1').fuelled,squad(c,'C17').qty],[11,0,7])
  assert.deepEqual(c.convoys.sailing.map(x=>x.cargo.ammo),[0,1])
  assert.deepEqual(c.convoys.sailing.map(x=>x.cargo.stores),[950,950])
})
test('Reconnaissance can pool several short squadrons into one guaranteed search',()=>{
  const c=fleet(),{model,base}=squad(c,'C3')
  for(const [id,n] of [['C3',4],['C14',3],['C2',2]]){
    const q=squad(c,id)
    Object.assign(q,{model,base,qty:n,ready:n,fuelled:n,armed:n,pilots:q.pilots.slice(0,n)})
  }
  begin(c);play(c,'dispatch-1-rear');api.finish(c)
  begin(c,'convoys','cw')
  play(c,'recon-2-group')
  assert.deepEqual(['C3','C14','C2'].map(id=>[squad(c,id).qty,squad(c,id).fuelled]),[[4,0],[3,0],[2,1]])
  assert.equal(c.convoys.reports[2],'medium')
  assert.throws(()=>api.act(c,'recon-2-group'))
})
test('CW fighter cover and suppression share a strike with live squadrons and cannot fly twice',async()=>{
  const c=game()
  c.air=SandAir.create(c)
  begin(c)
  play(c,'dispatch-1-front');api.finish(c)
  begin(c,'convoys','cw')
  assert.throws(()=>api.act(c,'support-2'))
  play(c,'recon-2-C3-8');api.finish(c)
  begin(c,'lanes','cw')
  play(c,'support-2','escort-2-C16','suppress-2-C18')
  assert.throws(()=>api.act(c,'escort-2-C18'))
  const forged=structuredClone(c.convoys)
  forged.escorts[2].push(forged.escorts[2][0])
  assert.throws(()=>api.validate(forged),/fighter assignment/)
  play(c,'release-2-C18','suppress-2-C18','strike-2-C17-1')
  api.finish(c)
  assert.deepEqual(c.convoys.escorts,{})
  assert.equal(c.convoys.menu,null)
  assert.equal(c.air.cw.sorties,32)
  assert.ok(c.messages.some(x=>x.includes('4 AA (1 suppressed)')))
  assert.ok(SandAir.validate(c.air))
  assert.throws(()=>api.act(c,'strike-2-C17-1'))
})
test('A fighter sweep resolves combat before suppression and ship flak, leaves cargo intact',()=>{
  const c=fleet()
  begin(c)
  play(c,'dispatch-1-rear');api.finish(c)
  const cargo=structuredClone(c.convoys.sailing)
  begin(c,'convoys','cw')
  play(c,'recon-2-C3-8');api.finish(c)
  begin(c,'lanes','axis');play(c,'cap-2-A1');api.finish(c)
  begin(c,'lanes','cw')
  play(c,'support-2','escort-2-C16','suppress-2-C18')
  c.roll=seeded(4)
  api.finish(c)
  assert.ok(c.messages.some(x=>x.includes('5 Axis fighters down · 8 AA (1 suppressed) · 0 Commonwealth aircraft lost · 0 aborted')))
  assert.deepEqual(['A1','C16','C18'].map(id=>squad(c,id).qty),[7,15,3])
  assert.deepEqual(['A1','C16','C18'].map(id=>squad(c,id).fuelled),[0,3,0])
  assert.deepEqual(c.convoys.sailing,cargo)
  const d=fleet()
  begin(d)
  play(d,'dispatch-1-rear');api.finish(d)
  begin(d,'convoys','cw')
  const before=structuredClone(d.air)
  api.finish(d)
  for(const side of ['axis','cw']){
    begin(d,'lanes',side)
    assert.equal(api.options(d).length,0)
    api.finish(d)
  }
  assert.deepEqual(d.air,before,'Unlocated convoys require no readying')
})
test('Refuse forged port, truck and manifest values',()=>{
  const c=game()
  begin(c);play(c,'dispatch-1-front')
  for(const change of [
    s=>s.ports[0].owner='other',s=>s.ports[0].damage=99,s=>s.ships[0].cp=55,
    s=>s.scheduled[1].orders[0].cargo.fuel=1e7,s=>s.scheduled[1].orders[0].cargo.water=300,
    s=>s.scheduled[1].orders[0].cargo.stores=-1,s=>s.scheduled[1].tons+=1,s=>s.truckTotal.light=-2]){
    const copy=structuredClone(c.convoys)
    change(copy)
    assert.throws(()=>api.validate(copy))
  }
})
test('Four scenario groups dispatch and land supplies in the real logistics and air modules',async t=>{
  const {Game, LandOrders}=await import('./land-runtime.mjs')
  const read=key=>JSON.parse(readFileSync(new URL('./vendor/cna/data/map/'+key+'.json',import.meta.url)))[key]
  const map={hexes,edges:read('hexsides'),places:read('places')}
  await t.test('Combined game schedules both sides and saves after coastal shipping',()=>{
    const g=Game.combinedGame('grazianis-offensive',7n)
    try{
      LandOrders.deploy(g)
      for(let i=0;i<150&&!g.state.convoys.stamps['end-coastal-axis'];i++){
        const v=JSON.parse(g.view()),o=LandOrders.candidates(g,v)[0]
        assert.ok(o)
        const result=JSON.parse(g.apply(v.to_act,JSON.stringify(o.order)))
        assert.equal(result.illegal,undefined)
      }
      const naval=g.state.convoys
      assert.ok(naval.lastUnloaded.length)
      for(const phase of ['convoys','lanes','harbour','arrivals','coastal'])
        for(const side of phase==='coastal'?['axis']:['axis','cw'])
          for(const prefix of ['','end-'])assert.equal(naval.stamps[prefix+phase+'-'+side],4)
      const copy=Game.load(g.save())
      try{assert.ok(copy.save()===g.save())}finally{copy.free()}
    }finally{g.free()}
  })
  const scenarios=['grazianis-offensive','rommels-arrival','operation-crusader','the-long-retreat']
  for(const [i,scenario] of scenarios.entries()){
    const g=Game.newGame(scenario,7n)
    try{
      const {view}=LandOrders.deploy(g)
      const c=game({scenario,group:i+1,view,map,turn:view.clock.game_turn,stage:view.clock.stage})
      c.air=SandAir.create(c)
      c.logistics=SandLogistics.create(c)
      const before=SandLogistics.available(c,'Tripoli','fuel')
      for(let next=0;next<2;next++){
        if(next){c.turn++;c.stage=1}
        for(const phase of ['convoys','lanes','arrivals'])for(const side of ['axis','cw']){
          begin(c,phase,side)
          let n=0
          for(;n<60;n++){
            const option=api.options(c).sort((a,b)=>b.priority-a.priority)[0]
            if(!(option?.priority>0))break
            api.act(c,option.id)
          }
          assert.ok(n<60,'Automatic choices must converge')
          api.finish(c)
          assert.equal(api.validate(c.convoys),true)
          assert.equal(SandAir.validate(c.air),true)
          assert.equal(SandLogistics.validate(c.logistics),true)
        }
      }
      c.side='axis'
      assert.ok(SandLogistics.available(c,'Tripoli','fuel')>before)
    }finally{g.free()}
  }
})
test('Separate construction, arrival and coastal windows never double-count a landing or reset ship CP',()=>{
  const eng={id:'eng',side:'axis',kind:'combat',unit_type:'Engineer Battalion',equivalent:'battalion',cp_spent:0,toe:1,location:{hex:'C4807'}}
  const c=game({shippingWindows:true,view:{pieces:{eng}}})
  Object.assign(store(c,'C4807'),{ammo:100,stores:100})
  begin(c)
  play(c,'dispatch-1-front')
  api.finish(c)
  begin(c,'harbour')
  assert.throws(()=>api.act(c,'ship-A'))
  play(c,'unblock-C4807')
  api.finish(c)
  begin(c,'arrivals')
  assert.equal(store(c,'C4807').ammo,160)
  assert.throws(()=>api.act(c,'ship-A'))
  assert.throws(()=>api.act(c,'unblock-C4807'))
  api.finish(c)
  begin(c,'arrivals','cw')
  api.finish(c)
  begin(c,'coastal')
  assert.throws(()=>api.act(c,'unblock-C4807'))
  play(c,'ship-A','embark-A-ammo-250')
  api.finish(c)
  begin(c,'coastal');begin(c,'arrivals')
  assert.equal(c.convoys.ships[0].cp,45)
  assert.equal(store(c,'C4807').ammo,160)
  assert.equal(store(c,'Tripoli').ammo,477)
})
test('§55.18 recovers at the end of a quiet stage, after the last possible air attacks',()=>{
  const c=game({shippingWindows:true,group:4})
  begin(c,'arrivals');api.finish(c)
  begin(c,'arrivals','cw');api.finish(c)
  assert.equal(hull(c,'Benghazi').damage,2)
  api.damage(c,'A4827',1)
  api.closeStage({...c,side:'axis'});api.closeStage(c)
  assert.equal(hull(c,'Benghazi').damage,3)
  c.stage++
  api.closeStage({...c,side:'axis'});api.closeStage(c);api.closeStage(c)
  assert.equal(hull(c,'Benghazi').damage,2)
  assert.ok(api.validate(c.convoys))
})
test('30.5 Commonwealth troops sail once a stage between two open friendly ports within the smaller capacity',()=>{
  const at=(id,h,extra={})=>({id,name:id,side:'cw',kind:'combat',equivalent:'battalion',cp_spent:0,toe:5,location:{hex:h},...extra})
  const alex='E3613',size={big:2,none:0}
  const pieces={a:at('a',alex),b:at('b',alex),big:at('big',alex),none:at('none',alex),spent:at('spent',alex,{cp_spent:1}),held:at('held',alex,{attached_to:'a'})}
  const c=game({group:3,shippingWindows:true,view:{pieces},seaLandable:id=>id==='spent'?-1:size[id]??1})
  for(const p of c.convoys.ports)Object.assign(p,{blocked:0,damage:0,mines:0})
  const go=()=>api.options(c).filter(o=>o.id.startsWith('passage-'))
  const to=name=>go().filter(o=>o.title.endsWith(' to '+name)).map(o=>o.piece).sort()
  begin(c,'coastal','cw')
  assert.deepEqual(to('Tobruk'),['a','b','none'])
  assert.deepEqual(to('Mersa Matruh'),['a','b','none'])
  assert.deepEqual([to('Derna'),to('Benghazi')],[[],[]])
  hull(c,'Tobruk').blocked=1
  assert.deepEqual(to('Tobruk'),['a','b','none'])
  hull(c,'Tobruk').blocked=2
  assert.deepEqual(to('Tobruk'),[])
  hull(c,'Tobruk').blocked=0
  const tobruk=hull(c,'Tobruk').hex
  play(c,go().find(o=>o.piece==='a'&&o.title.endsWith('Tobruk')).id)
  assert.deepEqual(c.effects,[{kind:'sealift',piece:'a',hex:tobruk,amount:1}])
  assert.deepEqual(c.convoys.passages.map(({from,to,size})=>({from,to,size})),[{from:'Alexandria',to:'Tobruk',size:1}])
  assert.deepEqual(new Set(go().map(o=>o.piece)),new Set(['none']))
  assert.deepEqual(to('Mersa Matruh'),[])
  api.finish(c)
  c.stage=2
  begin(c,'coastal','cw')
  assert.deepEqual(to('Tobruk'),['a','b','none'])
  begin(c,'coastal','axis')
  assert.deepEqual(go(),[])
})

test('30.57 supplies already landed leave a port less room for troops, and troops take a tenth of its tonnage',()=>{
  const at=id=>({id,name:id,side:'cw',kind:'combat',equivalent:'battalion',cp_spent:0,toe:5,location:{hex:'E3613'}})
  const c=game({group:3,shippingWindows:true,view:{pieces:{a:at('a'),b:at('b'),d:at('d')}},seaLandable:()=>1})
  for(const p of c.convoys.ports)Object.assign(p,{owner:'cw',blocked:0,damage:0,mines:0})
  const to=name=>api.options(c).filter(o=>o.id.startsWith('passage-')&&o.title.endsWith(' to '+name))
  const room=name=>+(to(name)[0]?.detail.match(/ of ([\d.]+) stacking/)?.[1]??0)
  begin(c,'harbour','cw')
  begin(c,'coastal','cw')
  const tobruk=hull(c,'Tobruk'),benghazi=hull(c,'Benghazi')
  const whole=room('Benghazi')
  assert.ok(whole>1&&room('Tobruk')===1)
  benghazi.supplied=12*benghazi.tons
  assert.equal(room('Benghazi'),Math.floor(whole*2/3))
  tobruk.supplied=21*tobruk.tons
  assert.equal(room('Tobruk'),1)
  tobruk.supplied=22*tobruk.tons
  assert.equal(room('Tobruk'),0)
  tobruk.supplied=0
  play(c,to('Tobruk')[0].id)
  assert.equal(tobruk.used,24*Math.ceil(tobruk.tons/10))
})

test('48.0 the Commonwealth ships supplies between its ports in the tactical shipping segment, within the tonnage of both',()=>{
  const c=game({shippingWindows:true})
  for(const p of c.convoys.ports)Object.assign(p,{blocked:0,damage:0,mines:0})
  const alex=hull(c,'Alexandria').hex,matruh=hull(c,'Mersa Matruh').hex
  const tobruk=hull(c,'Tobruk')
  tobruk.owner='cw'
  begin(c,'harbour','cw')
  c.logistics.cw.dumps={[alex]:{ammo:100,fuel:0,stores:0,water:50},[matruh]:{ammo:1,fuel:0,stores:0,water:0}}
  assert.deepEqual(api.options(c).filter(o=>o.id.startsWith('cargo-')).map(o=>o.id),['cargo-'+alex,'cargo-'+matruh,'cargo-'+tobruk.hex])
  play(c,'cargo-'+alex,'back','cargo-'+alex)
  const sent=api.options(c).filter(o=>o.id.startsWith(`cargo-${alex}-${matruh}-ammo-`))
  assert.ok(sent.length)
  play(c,sent[1].id)
  const n=+sent[1].id.split('-').pop()
  assert.equal(store(c,matruh).ammo,n+1)
  assert.equal(hull(c,'Mersa Matruh').used,96*n)
  assert.equal(hull(c,'Alexandria').used,96*n)
  play(c,'cargo-'+matruh,`cargo-${matruh}-${tobruk.hex}-ammo-1`)
  assert.equal(store(c,tobruk.hex).ammo,1)
  assert.equal(store(c,matruh).ammo,n)
  begin(c,'arrivals','cw')
  assert.equal(hull(c,'Mersa Matruh').used,96*n+96)
  c.stage=2
  begin(c,'harbour','cw')
  assert.equal(hull(c,'Mersa Matruh').used,0)
  begin(c,'harbour','axis')
  assert.ok(!api.options(c).some(o=>o.id.startsWith('cargo-')))
})

test('20.15 one battalion or two companies of the reinforcements land at Benghazi with ten of their truck points',()=>{
  const unit=(id,equivalent)=>({id,name:id,side:'axis',kind:'combat',equivalent,cp_spent:0,toe:5,location:{box:'tripoli'}})
  const pieces={a:unit('a','battalion'),b:unit('b','company'),d:unit('d','company'),e:unit('e','brigade')}
  const c=game({group:3,turn:28,stage:2,shippingWindows:true,view:{pieces},seaLandable:()=>1})
  Object.assign(hull(c,'Benghazi'),{owner:'axis',blocked:0,damage:0,mines:0})
  c.logistics.axis.trucks.push({id:'T1',hex:'Tripoli',type:'light',count:40,fuel:0,cp:0,bp:0})
  const go=()=>api.options(c).filter(o=>o.id.startsWith('divert-')).map(o=>o.id).sort()
  begin(c,'arrivals')
  assert.deepEqual(go(),['divert-a','divert-b','divert-d'])
  play(c,'divert-b')
  assert.ok(!go().includes('divert-a'))
  assert.deepEqual(c.effects.at(-1),{kind:'divert',piece:'b',hex:'A4827',amount:1})
  play(c,'divert-light-10')
  assert.ok(!go().some(id=>id.includes('light')))
  assert.deepEqual(c.logistics.axis.trucks.map(t=>[t.hex,t.count]),[['Tripoli',30],['A4827',10]])
  play(c,'divert-d')
  assert.deepEqual(go().filter(id=>/^divert-[abde]$/.test(id)),[])
  assert.equal(hull(c,'Benghazi').used,2500*24/5)
  begin(c,'convoys')
  begin(c,'coastal')
  assert.deepEqual(go(),[])
  c.stage=c.stage%3+1
  begin(c,'arrivals')
  hull(c,'Benghazi').damage=9
  assert.deepEqual(go(),[])
})

test('Replacements cut the tonnage of their port by a tenth for each five points, 30.57 as corrected in 1979',()=>{
  const c=game({view:{pieces:{},replacement_room:{}}})
  c.production=SandProduction.create(c)
  const infantry='de0'
  begin(c)
  Object.assign(hull(c,'Tobruk'),{damage:0,blocked:0,mines:0})
  c.convoys.sailing=[{lane:6,stage:1,cargo:{[infantry]:5,stores:1700}}]
  begin(c,'arrivals')
  assert.equal(store(c,'C4807').stores,1530)
  assert.equal(c.convoys.sailing[0].cargo.stores,170)
  c.stage=2;begin(c,'arrivals')
  assert.equal(store(c,'C4807').stores,1700)
})

test('A port the enemy takes after the convoy sailed loses the cargo that was still to land, 56.15',()=>{
  const c=game()
  begin(c)
  play(c,'custom-1','lane-1-6','stage-1-6-2','load-1-6-2-fuel-10','back','dispatch-2-front')
  api.finish(c)
  begin(c,'arrivals')
  c.view.pieces.x={id:'x',side:'cw',kind:'combat',toe:1,location:{hex:'C4807'}}
  c.stage=2;begin(c,'arrivals')
  assert.ok(c.messages.some(x=>x.includes('Tobruk captured')))
  assert.deepEqual(c.convoys.sailing,[])
  delete c.view.pieces.x
  c.stage=3;begin(c,'arrivals')
  assert.equal(c.logistics.axis.dumps.C4807?.fuel??0,0)
})

test('Every open lane may be searched, whether or not a convoy sails, 41.65',()=>{
  const c=fleet()
  begin(c);api.finish(c)
  assert.deepEqual(c.convoys.sailing,[])
  begin(c,'convoys','cw')
  assert.deepEqual([...new Set(api.options(c).filter(x=>x.id.startsWith('recon-')).map(x=>x.id.split('-')[1]))].sort(),['2','3','6'])
})

test('A scenario that starts in the third stage only plans its next convoys, 48.0, 61.44 and 62.47',async()=>{
  const {Game,LandOrders}=await import('./land-runtime.mjs')
  for(const [slug,turns] of [['operation-crusader',['58']],['rommels-arrival',['27','28']]]){
    const g=Game.combinedGame(slug,3n)
    try{
      LandOrders.deploy(g)
      const phases=new Set()
      let planned
      for(let n=0;n<60;n++){
        const v=JSON.parse(g.view())
        if(v.support){
          phases.add(v.support.phase)
          if(v.support.phase==='convoys')planned=Object.keys(g.state.convoys.scheduled)
          else if(v.support.phase==='air')break
        }
        g.apply(v.to_act,JSON.stringify(LandOrders.candidates(g,v)[0].order))
      }
      assert.deepEqual(planned,turns,slug)
      assert.ok(phases.has('logistics')&&!['air-plan','strategic-air','lanes','stores'].some(x=>phases.has(x)),slug+' '+[...phases])
    }finally{g.free()}
  }
})

test('§39.16 a squadron divides its planes over the lanes and one lane adds them up',()=>{
  const c=fleet()
  begin(c)
  for(const stage of [1,2])play(c,'custom-1','lane-1-'+(stage+1),'stage-1-'+(stage+1)+'-'+stage,'load-1-'+(stage+1)+'-'+stage+'-stores-1000','back')
  api.finish(c)
  begin(c,'convoys','cw')
  play(c,'recon-2-C3-8','recon-3-C3-3')
  api.finish(c)
  begin(c,'lanes','axis')
  play(c,'cap-2-A1-part-6','cap-2-A1-part-1')
  assert.deepEqual(c.convoys.patrols[2].map(f=>[f.id,f.count]),[['A1',7]])
  const other=api.options(c).map(o=>o.id).find(id=>/^cap-[^2]-A1$/.test(id))
  play(c,other)
  assert.equal(c.convoys.patrols[other.split('-')[1]][0].count,5)
  assert.equal(api.options(c).filter(o=>o.id.includes('cap-')).length,0)
})
