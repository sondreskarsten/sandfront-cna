import test from 'node:test'
import assert from 'node:assert/strict'
import {Game,LandOrders} from './land-runtime.mjs'

const hex='A2703'
const read=g=>JSON.parse(g.view())
const apply=(g,v,order)=>JSON.parse(g.apply(v.to_act,JSON.stringify(order)))
const order=(g,v)=>LandOrders.candidates(g,v)[0].order.campaign

const job=id=>({id,priority:-1,title:id})
function advise({side='axis',scenario='campaign-game',short=1,stores=0,fuel=0,water=1,kind='combat',
  phase='convoy',truck=0,turn=30,stage=1,journeys={side:'axis',list:[]},commands=[job('road-T1-fuel'),job('road-T1-stores')]}={}){
  const v={scenario,to_act:side,clock:{game_turn:turn,stage},
    support:{phase,title:'Transport',lines:[],commands},
    pieces:{p:{id:'p',side,kind,location:{hex},toe:2}},
    field:{markers:[{hex,water,stores,fuel,truck}],units:{p:{short}}}}
  return order({journeys:()=>journeys},v)
}

test('Nofilia | wait for the right shipment, preserve earlier orders and allow a later issue',()=>{
  assert.equal(advise(),'road-T1-stores')
  assert.equal(advise({fuel:10}),'road-T1-stores')
  assert.equal(advise({short:0,stores:4}),'road-T1-fuel')
  assert.equal(advise({short:0,stores:4,commands:[{...job('road-T1-fuel'),priority:-2}]}),'end')
  const build={phase:'logistics',commands:[job('depot-A2703')],stores:50,truck:9}
  assert.equal(advise(build),'depot-A2703')
  for(const change of [{water:0},{truck:0},{stores:9},{side:'cw'},{commands:[job('depot-A2109')]}])
    assert.equal(advise({...build,...change}),'end')
  assert.equal(advise({commands:[{...job('auto-convoy'),priority:20},job('road-T1-stores')]}),'auto-convoy')
  const transit={side:'axis',list:[{kind:'trucks',to:hex}]}
  for(const opts of [
    {journeys:transit},{journeys:null},{journeys:{side:'cw',list:[]}},
    {kind:'hq'},{short:0},{side:'cw'},{scenario:'operation-crusader'},
    {water:0},{stores:3},{stores:4,fuel:1},{commands:[job('road-T1-fuel')]},
    {turn:110,stage:2},{turn:111,stage:3}
  ]) assert.equal(advise(opts),'end',JSON.stringify(opts))
})

test('Nofilia | a rebuild at an empty site waits when the casualty was already dry',()=>{
  const lost='unit:it:17th-engineer-bn',fresh='unit:it:201st-bersaglieri-mitrg-coy'
  const offer=id=>({id:'rebuild-53-'+id,hex,priority:2,title:id})
  const first=offer(lost),second=offer(fresh)
  const advice=({commands=[first],water=0,stores=0,dry=2,carried=0,side='axis',
    scenario='campaign-game',phase='replacement',markers=[{hex,water,stores,fuel:228}]}={})=>{
    const view={to_act:side,scenario,clock:{game_turn:30,stage:3},
      support:{phase,title:'Replacements',lines:[],commands},
      field:{markers,units:{
        [lost]:{dry,water:carried},[fresh]:{dry:0,water:0}}}}
    return LandOrders.candidates({},view).map(x=>x.order.campaign)
  }
  assert.deepEqual(advice(),['end',first.id])
  for(const markers of [[],[{hex:'C4807',water:8}],[{hex,air:1}],[{hex,truck:1}]])
    assert.deepEqual(advice({markers}),['end',first.id])
  assert.equal(advice({markers:null})[0],first.id)
  assert.deepEqual(advice({commands:[first,second]}),[second.id,'end',first.id])
  assert.equal(first.priority,2)
  for(const change of [
    {water:1},{stores:6},{carried:1},{dry:0},{dry:1},{side:'cw'},
    {scenario:'operation-crusader'},{phase:'drafts'},{commands:[{...first,hex:'C4807'}]}
  ])assert.equal(advice(change)[0],first.id,JSON.stringify(change))
  const assign={...first,id:'assign-53'}
  assert.equal(advice({commands:[first,assign]})[0],assign.id)
})

function opening(phase){
  const g=Game.combinedGame('campaign-game',7n)
  try{
    LandOrders.deploy(g)
    for(let i=0;i<95;i++){
      const v=read(g)
      if(v.support?.phase===phase && v.to_act==='axis')return JSON.parse(g.save())
      if(apply(g,v,v.support?{campaign:'end'}:'pass').ok)continue
      const options=LandOrders.candidates(g,v)
      const next=options.find(x=>['back','hold','decline','end','pass'].includes(x.id))??options[0]
      assert.ok(apply(g,v,next.order).ok,next.id)
    }
    assert.fail('Expected Axis '+phase)
  }finally{g.free()}
}

test('Nofilia | build a legal dump before using the depot for fuel',t=>{
  const snapshot=opening('logistics'), army=snapshot.sandfront.logistics.axis
  const id='unit:it:1st-libyan-artillery-regt'
  snapshot.pieces[id].location={hex}
  army.trucks.find(x=>x.id==='T26').hex=hex
  army.dumps[hex]={stores:50,water:40,fuel:0,ammo:0}
  army.loose={...army.loose,[hex]:true}
  const g=Game.load(JSON.stringify(snapshot))
  t.after(()=>g.free())
  const act=expected=>{
    const v=read(g)
    assert.equal(order(g,v),expected)
    assert.ok(apply(g,v,{campaign:expected}).ok)
  }
  act('auto-logistics')
  act('depot-A2703')
  assert.equal(g.state.logistics.axis.dumps[hex].stores,40)
  assert.ok(!g.state.logistics.axis.loose?.[hex])
  assert.equal(read(g).pieces[id].cp_spent,3)
  assert.equal(order(g,read(g)),'end')
  const resumed=Game.load(g.save())
  t.after(()=>resumed.free())
  assert.ok(!resumed.state.logistics.axis.loose?.[hex])
  assert.ok(!read(resumed).support.commands.some(x=>x.id==='depot-A2703'))
})

test('Nofilia | load a real stores convoy only after the local quartermaster, then wait through reload',t=>{
  const snapshot=opening('convoy')
  // Controlled demand in the first combined convoy window. Neither the
  // initial Nofilia garrison nor these stores are historical setup claims.
  const id='unit:it:1st-libyan-artillery-regt', army=snapshot.sandfront.logistics.axis
  snapshot.pieces[id].location={hex}
  army.units[id].short=1
  // Start this full-load control with a real receiving dump.
  army.dumps[hex]={ammo:0,water:150,stores:0,fuel:0}
  if(army.loose)delete army.loose[hex]
  army.dumps.Tripoli.stores=150
  const g=Game.load(JSON.stringify(snapshot))
  t.after(()=>g.free())
  let local=0
  for(;local<24;local++){
    const v=read(g), choice=order(g,v)
    if(choice.startsWith('road-'))break
    assert.notEqual(choice,'end')
    assert.ok(apply(g,v,{campaign:choice}).ok,choice)
  }
  assert.ok(local>0 && local<24,'local relief takes precedence')
  const v=read(g)
  assert.equal(order(g,v),'road-T26-stores')
  const from=g.state.logistics.axis.dumps.Tripoli
  const fuel=from.fuel
  assert.ok(apply(g,v,{campaign:order(g,v)}).ok)
  const after=g.state.logistics.axis
  assert.equal(after.dumps.Tripoli.stores,0)
  // The unit starts with 200 fuel aboard and reserves 400 for two stages.
  assert.equal(after.dumps.Tripoli.fuel,fuel-200)
  assert.equal(after.dumps[hex].stores,0)
  const resumed=Game.load(g.save())
  t.after(()=>resumed.free())
  const inbound=resumed.journeys().list.filter(x=>x.kind==='trucks'&&x.to===hex)
  assert.deepEqual(inbound.map(x=>[x.id,x.count,x.left]),[['T26',25,2]])
  assert.equal(order(resumed,read(resumed)),'end')
  // Isolate the native travel clock from all other support decisions.
  const L=globalThis.SandLogistics
  L.finish(resumed.ctx())
  for(const stage of [2,3]){
    const c=resumed.ctx({side:'axis',phase:'convoy',stage})
    L.begin(c)
    assert.equal(resumed.state.logistics.axis.dumps[hex].stores,stage===2?0:150)
    L.finish(c)
  }
})

// Optional comparison, e.g. node test-computer-nofilia.mjs --compare prior.mjs stall-axis.json
// Each file is a private campaign Axis movement save. Only the isolated
// convoy, distribution and weekly stores windows run. No land movement.
if(process.argv[2]==='--compare')test('Nofilia | isolated six-stage archive comparison',async()=>{
  const {readFileSync}=await import('node:fs')
  const {pathToFileURL}=await import('node:url')
  const [baseline,...files]=process.argv.slice(3)
  assert.ok(files.length)
  await import(pathToFileURL(baseline))
  const previous=globalThis.LandOrders
  globalThis.LandOrders=LandOrders
  assert.notEqual(previous,LandOrders)
  const L=globalThis.SandLogistics,P=globalThis.SandProduction
  for(const [index,file] of files.entries()){
    const raw=JSON.parse(readFileSync(file,'utf8'))
    const {game_turn,stage}=raw.clock
    const terminal=game_turn===111 && stage===3
    if(terminal){
      // A terminal board cannot play six more stages. Reopen just the
      // logistics windows from 109.2 on this controlled board.
      Object.assign(raw.clock,{game_turn:109,stage:2})
      for(const key of ['109.2','109.3','110.1','110.2','110.3','111.1'])
        for(const phase of ['convoy','stores','logistics'])delete raw.sandfront.logistics.axis.applied[phase+'/'+key]
    }
    const first=3*(raw.clock.game_turn-1)+raw.clock.stage-1
    const units=Object.values(raw.pieces).filter(p=>p.side==='axis'&&p.kind==='combat'&&p.location.hex===hex)
    for(const staff of [previous,LandOrders]){
      const g=Game.load(JSON.stringify(raw))
      const road=[],history=[]
      try{
        assert.equal(read(g).to_act,'axis')
        for(let i=0;i<6;i++){
          const turn=1+Math.floor((first+i)/3), stage=1+(first+i)%3
          const context=phase=>g.ctx({side:'axis',phase,turn,stage})
          if(i && stage===1){const s=context('stores');L.begin(s);L.finish(s)}
          // Distribution includes the staff decision to build a dump.
          // The archived movement has already passed it in the first stage.
          for(const phase of (i ? ['logistics','convoy'] : ['convoy'])){
            const c=context(phase)
            L.begin(c)
            for(let n=0;;n++){
              assert.ok(n<128,'Unbounded order sequence')
              const v=read(g)
              v.clock={...v.clock,game_turn:turn,stage}
              v.support={phase,commands:L.options(c),lines:[],title:phase}
              const id=staff.candidates(g,v)[0].order.campaign
              if(id==='end')break
              if(id.startsWith('road-')||id==='depot-A2703')road.push([i,id])
              L.act(c,id)
            }
            L.finish(c)
          }
          const stock=g.state.logistics.axis
          const short=units.filter(p=>stock.units[p.id]?.short).length
          const offers=P.options(context('drafts')).filter(x=>x.priority>0 && x.hex===hex)
          history.push({short,drafts:offers.length,...stock.dumps[hex]})
        }
        console.log(JSON.stringify({index,game_turn,stage,terminal,prior:staff===previous,road,history}))
      }finally{g.free()}
    }
  }
})
