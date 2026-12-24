import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import './sim-data.js'
import './convoy-game.js'

const api=globalThis.SandConvoys
const hexes=JSON.parse(readFileSync(new URL('./vendor/cna/data/map/hexes.json',import.meta.url))).hexes
function game(options={}){
  const ctx={scenario:'campaign-game',group:1,turn:1,stage:1,phase:'convoys',side:'axis',map:{hexes},
    view:{pieces:{}},air:null,logistics:{axis:{},cw:{}},messages:[],roll:()=>1,...options}
  ctx.emit=text=>ctx.messages.push(text)
  ctx.convoys=api.create(ctx)
  return ctx
}
function dice(...rolls){return ()=>{assert.ok(rolls.length,'Unexpected roll');return rolls.shift()}}
function begin(c,phase='convoys',side='axis'){Object.assign(c,{phase,side});api.begin(c)}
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
const store=(c,h)=>c.logistics[c.side][h]??={}
globalThis.SandLogistics={
  available:(c,h,k)=>store(c,h)[k]||0,
  consume(c,h,k,n){assert.ok(this.available(c,h,k)>=n);store(c,h)[k]-=n},
  deposit(c,h,cargo){for(const [k,n] of Object.entries(cargo)){
    if(k==='trucks'){store(c,h).trucks=n;continue}
    store(c,h)[k]=this.available(c,h,k)+n
  }}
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
  begin(c,'arrivals');assert.deepEqual(c.logistics.axis,{})
  c.stage=2;begin(c,'arrivals')
  assert.deepEqual(store(c,'C4807'),{ammo:0,fuel:10,stores:1,water:0})
  c.turn=2;c.stage=1;c.view.pieces.x={side:'cw',kind:'combat',toe:1,location:{hex:'C4807'}}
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
  assert.deepEqual(store(c,'C4807'),{ammo:175,stores:90})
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
  hq.name='7th Armored Div HQ'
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
  assert.deepEqual(store(c,'Tripoli').trucks,{medium:20})
  assert.equal(hull(c,'Tripoli').used,7400*24)
})
test('Naval reconnaissance enables an attack by the production air squadrons with live range and readiness',async ()=>{
  await import('./air-game.js')
  const c=game()
  c.air=SandAir.create(c)
  begin(c)
  play(c,'dispatch-1-front')
  api.finish(c)
  begin(c,'convoys','cw')
  assert.ok(!api.options(c).some(x=>x.id.startsWith('strike')))
  const search=api.options(c).find(x=>x.id.startsWith('recon-6-')&&x.id.endsWith('-8')&&x.detail.includes('Sunderland'))
  assert.ok(search,'Sunderland must be able to search lane 6')
  play(c,search.id,'strike-all-6')
  api.finish(c)
  assert.ok(c.air.cw.sorties>8)
  assert.ok(c.messages.some(s=>s.includes('bomb points')))
  assert.ok(SandAir.validate(c.air))
  const cargo=c.convoys.sailing.find(x=>x.lane===6).cargo
  assert.ok(cargo.ammo<85&&cargo.fuel<1360&&cargo.stores<170)
  assert.equal(api.airDistance('Malta',2),35)
  assert.equal(api.airDistance('C4807',6),59) // 21 hexes via Derna plus 38, beating Tobruk’s direct 60.
  assert.equal(api.airDistance('Crete',1),Infinity)
  assert.throws(()=>api.act(c,'strike-all-6'))
})
test('Convoy CAP, flak, torpedo adjustment and cumulative type rounding apply once per lane',t=>{
  const old=globalThis.SandAir,flights=[]
  t.after(()=>{globalThis.SandAir=old})
  globalThis.SandAir={
    convoyPlanes(c){
      return c.side==='axis'?[{id:'F',fighter:true,name:'F',base:'Sicily',range:100,quantity:14},
        {id:'X',fighter:true,name:'X',base:'Sicily',range:30,reconRange:100,quantity:8}]:[
        {id:'R',recon:true,name:'R',base:'Malta',range:100,quantity:8},
        {id:'T',torpedo:100,name:'T',base:'Malta',range:100,quantity:6}]
    },
    intercept(c,cap,wave){
      assert.equal(cap[0].count,12);assert.equal(wave[0].count,6)
      return {fighters:{F:2},bombers:{T:1}}
    },
    flak(c,aa,n){assert.equal(aa,2);assert.equal(n,5);return {destroyed:0,aborted:1}},
    flyConvoy(c,id,n,lost,recon=false){assert.equal(recon,id==='R');flights.push([c.side,id,n,lost])}
  }
  const c=game({air:{},roll:dice(1,1,6,6,6,6)})
  begin(c)
  for(const stage of [1,2])
    play(c,'custom-1','lane-1-2','stage-1-2-'+stage,'load-1-2-'+stage+'-stores-1000','load-1-2-'+stage+'-ammo-1','back')
  play(c,'cap-2-F')
  assert.equal(api.options(c).filter(o=>o.id.includes('cap-')).length,0)
  api.finish(c)
  begin(c,'convoys','cw')
  play(c,'recon-2-R-8','strike-2-T-1')
  api.finish(c)
  assert.deepEqual(flights,[['cw','R',8,0],['axis','F',12,2],['cw','T',6,1]])
  assert.ok(c.messages.some(x=>x.includes('500 bomb points')&&x.includes('50% loss')))
  assert.deepEqual(c.convoys.sailing.map(x=>x.cargo.ammo),[0,1])
  assert.deepEqual(c.convoys.sailing.map(x=>x.cargo.stores),[500,500])
})
test('Reconnaissance can pool several short squadrons into one guaranteed search',t=>{
  const old=globalThis.SandAir,flights=[]
  t.after(()=>{globalThis.SandAir=old})
  globalThis.SandAir={
    convoyPlanes:c=>c.side==='axis'?[]:[3,4,2].map((quantity,id)=>({id:'R'+id,recon:true,base:'Malta',quantity,range:35})),
    flyConvoy(c,id,n,lost,recon){flights.push([id,n,lost,recon])}
  }
  const c=game({air:{},roll:dice(1,1,6,6)})
  begin(c);play(c,'dispatch-1-rear');api.finish(c)
  begin(c,'convoys','cw')
  play(c,'recon-2-group')
  assert.deepEqual(flights,[['R1',4,0,true],['R0',3,0,true],['R2',1,0,true]])
  assert.equal(c.convoys.reports[2],'medium')
  assert.throws(()=>api.act(c,'recon-2-group'))
})
test('CW fighter cover and suppression share a strike with live squadrons and cannot fly twice',async()=>{
  await import('./air-game.js')
  const c=game()
  c.air=SandAir.create(c)
  begin(c)
  play(c,'dispatch-1-front');api.finish(c)
  begin(c,'convoys','cw')
  assert.throws(()=>api.act(c,'support-2'))
  play(c,'recon-2-C3-8','support-2','escort-2-C16','suppress-2-C18')
  assert.throws(()=>api.act(c,'escort-2-C18'))
  const forged=structuredClone(c.convoys)
  forged.escorts[2].push(forged.escorts[2][0])
  assert.throws(()=>api.validate(forged),/fighter assignment/)
  play(c,'release-2-C18','suppress-2-C18','strike-2-C17-1')
  assert.deepEqual(c.convoys.escorts,{})
  assert.equal(c.convoys.menu,null)
  assert.equal(c.air.cw.sorties,32)
  assert.ok(c.messages.some(x=>x.includes('4 AA (1 suppressed)')))
  assert.ok(SandAir.validate(c.air))
  assert.throws(()=>api.act(c,'strike-2-C17-1'))
})
test('A fighter sweep resolves combat before suppression and ship flak, leaves cargo intact',t=>{
  const old=globalThis.SandAir,events=[]
  t.after(()=>{globalThis.SandAir=old})
  globalThis.SandAir={
    convoyPlanes:c=>c.side==='axis'?[{id:'F',fighter:true,base:'Italy',quantity:9,range:1,capRange:82}]:[
      {id:'R',recon:true,base:'Malta',quantity:8,range:35},
      {id:'P',fighter:true,base:'Malta',quantity:8,range:2,capRange:35},
      {id:'S',fighter:true,base:'Malta',quantity:6,range:2,capRange:36}],
    intercept(c,guards,missions){
      assert.deepEqual(missions.map(p=>p.mission),['cap','suppress'])
      events.push('intercept')
      return {fighters:{F:1},bombers:{S:1}}
    },
    flyConvoy(c,id,n,lost,recon,mission){events.push([id,n,lost,mission])},
    flak(c,aa,n,fighter){events.push(['flak',aa,n,fighter]);return {destroyed:1,aborted:0}}
  }
  const c=game({air:{}})
  begin(c)
  play(c,'dispatch-1-rear','cap-2-F');api.finish(c)
  const cargo=structuredClone(c.convoys.sailing)
  begin(c,'convoys','cw')
  play(c,'recon-2-R-8','support-2','escort-2-P','suppress-2-S','sortie-2')
  api.finish(c)
  assert.deepEqual(events.slice(1),['intercept',['F',9,1,'cap'],['flak',8,8,true],['flak',8,5,true],['P',8,1,'cap'],['S',6,2,'suppress']])
  assert.deepEqual(c.convoys.sailing,cargo)
  assert.throws(()=>api.act(c,'sortie-2'))
  events.length=0
  const d=game({air:{}})
  begin(d)
  play(d,'dispatch-1-rear','cap-2-F');api.finish(d)
  begin(d,'convoys','cw');api.finish(d)
  assert.deepEqual(events,[],'Unlocated convoys require no readying')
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
  const old=globalThis.SandLogistics
  t.after(()=>{globalThis.SandLogistics=old})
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
      for(const phase of ['convoys','harbour','arrivals','coastal'])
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
        for(const phase of ['convoys','arrivals'])for(const side of ['axis','cw']){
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
