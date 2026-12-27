import test from 'node:test'
import assert from 'node:assert/strict'
import {Game,LandOrders} from './land-runtime.mjs'

const hex='A2703'
const read=g=>JSON.parse(g.view())
const apply=(g,v,order)=>JSON.parse(g.apply(v.to_act,JSON.stringify(order)))
const choices=(g,v)=>LandOrders.candidates(g,v).map(x=>x.order.campaign)
const order=(g,v)=>choices(g,v)[0]

const job=id=>({id,priority:-1,title:id})
// Place the road outside the ordinary twelve choices. This distinguishes
// a deliberate manual suggestion from a road that happens to be visible.
const crowded=Array.from({length:14},(_,i)=>job('local'+i+'-order'))
function advise({side='axis',scenario='campaign-game',short=1,stores=0,fuel=0,water=1,kind='combat',
  phase='convoy',truck=0,turn=30,stage=1,journeys={side:'axis',list:[]},commands=[job('road-T1-fuel'),job('road-T1-stores')],markers=[]}={}){
  const v={scenario,to_act:side,clock:{game_turn:turn,stage},
    support:{phase,title:'Transport',lines:[],commands:[...crowded,...commands]},
    pieces:{p:{id:'p',side,kind,location:{hex},toe:2}},
    field:{markers:[{hex,water,stores,fuel,truck},...markers],units:{p:{short}}}}
  const before=structuredClone(v.support.commands)
  const list=choices({journeys:()=>journeys},v)
  assert.deepEqual(v.support.commands,before)
  assert.equal(list.length,12)
  assert.equal(new Set(list).size,12)
  return list
}

test('Nofilia | only an eligible manual job follows Finish in a crowded menu',()=>{
  const manual=(opts,id)=>assert.deepEqual(advise(opts),['end',id,...crowded.slice(0,10).map(x=>x.id)])
  const ordinary=opts=>assert.deepEqual(advise(opts),['end',...crowded.slice(0,11).map(x=>x.id)],JSON.stringify(opts))
  manual({},'road-T1-stores')
  manual({fuel:10},'road-T1-stores')
  manual({turn:110,stage:1},'road-T1-stores')
  manual({short:0,stores:4},'road-T1-fuel')
  ordinary({short:0,stores:4,commands:[{...job('road-T1-fuel'),priority:-2}]})
  const build={phase:'logistics',commands:[job('depot-A2703')],stores:50,truck:9}
  manual(build,'depot-A2703')
  for(const change of [{water:0},{truck:0},{stores:9},{side:'cw'},{commands:[job('depot-A2109')]}])
    ordinary({...build,...change})
  const transit={side:'axis',list:[{kind:'trucks',to:hex}]}
  for(const opts of [
    {journeys:transit},{journeys:null},{journeys:{side:'cw',list:[]}},
    {kind:'hq'},{short:0},{side:'cw'},{scenario:'operation-crusader'},
    {water:0},{stores:3},{stores:4,fuel:1},{commands:[job('road-T1-fuel')]},
    {turn:110,stage:2},{turn:111,stage:3}
  ]) ordinary(opts)
})

test('Nofilia | emergency water, routine dispatch and empty truck returns keep precedence',()=>{
  const road=job('road-T1-stores'),batch={...job('auto-convoy'),priority:20}
  const water={...job('run-T3-C3925-water'),priority:15}
  const empty={...job('empty-T4-C4021'),hex:'C4020'}
  const markers=[{hex:'C4020',truck:3},{hex:'C4021',stores:4,water:10,fuel:10}]
  for(const [commands,expected] of [
    [[batch,road],[batch.id,'end']],
    [[batch,road,water],[water.id,batch.id,'end']],
    [[empty,road],[empty.id,'end']]
  ]){
    const list=advise({commands,markers})
    assert.deepEqual(list.slice(0,expected.length),expected)
    assert.ok(!list.includes(road.id))
  }
})

test('Nofilia | a rebuild at an empty site waits when the casualty was already dry',()=>{
  const lost='unit:it:17th-engineer-bn',fresh='unit:it:201st-bersaglieri-mitrg-coy'
  const offer=id=>({id:'rebuild-53-'+id,hex,priority:2,title:id})
  const first=offer(lost),second=offer(fresh)
  const advice=({commands=[first],water=0,stores=0,dry=2,carried=0,side='axis',
    scenario='campaign-game',phase='replacement',markers=[{hex,water,stores,fuel:228}]}={},warned=[first.id])=>{
    const view={to_act:side,scenario,clock:{game_turn:30,stage:3},
      support:{phase,title:'Replacements',lines:[],commands},
      field:{markers,units:{
        [lost]:{dry,water:carried},[fresh]:{dry:0,water:0}}}}
    const result=LandOrders.candidates({},view)
    assert.deepEqual(commands.filter(x=>LandOrders.rebuildWarning(view,x)).map(x=>x.id),warned)
    assert.deepEqual(result.filter(x=>x.description.includes('Already dry · No water or stores here'))
      .map(x=>x.order.campaign),warned)
    return result.map(x=>x.order.campaign)
  }
  assert.deepEqual(advice(),['end',first.id])
  for(const markers of [[],[{hex:'C4807',water:8}],[{hex,air:1}],[{hex,truck:1}]])
    assert.deepEqual(advice({markers}),['end',first.id])
  assert.equal(advice({markers:null},[])[0],first.id)
  assert.deepEqual(advice({commands:[first,second]}),[second.id,'end',first.id])
  assert.equal(first.priority,2)
  for(const change of [
    {water:1},{stores:6},{carried:1},{dry:0},{dry:1},{side:'cw'},
    {scenario:'operation-crusader'},{phase:'drafts'},{commands:[{...first,hex:'C4807'}]}
  ])assert.equal(advice(change,[])[0],first.id,JSON.stringify(change))
  const assign={...first,id:'assign-53'}
  assert.equal(advice({commands:[first,assign]})[0],assign.id)
})

function advance(g,phase){
  for(let i=0;i<95;i++){
    const v=read(g)
    if(v.support?.phase===phase && v.to_act==='axis')return
    if(apply(g,v,v.support?{campaign:'end'}:'pass').ok)continue
    const options=LandOrders.candidates(g,v)
    const next=options.find(x=>['back','hold','decline','end','pass'].includes(x.id))??options[0]
    assert.ok(apply(g,v,next.order).ok,next.id)
  }
  assert.fail('Expected Axis '+phase)
}

function opening(phase){
  const g=Game.combinedGame('campaign-game',7n)
  try{
    LandOrders.deploy(g)
    advance(g,phase)
    return JSON.parse(g.save())
  }finally{g.free()}
}

function finishLocal(g){
  for(let n=0;n<24;n++){
    const v=read(g), choice=order(g,v)
    if(choice==='end')return n
    assert.ok(!choice.startsWith('road-'),choice)
    assert.ok(apply(g,v,{campaign:choice}).ok,choice)
  }
  assert.fail('Expected local dispatch to finish')
}

function manual(g,id){
  const v=read(g),before=structuredClone(v.support.commands)
  const list=choices(g,v)
  assert.deepEqual(list.slice(0,2),['end',id])
  assert.equal(list.filter(x=>x===id).length,1)
  assert.deepEqual(v.support.commands,before)
  assert.equal(before.find(c=>c.id===id)?.priority,-1)
  const saved=Game.load(g.save())
  try{
    const restored=read(saved)
    assert.deepEqual(choices(saved,restored),list)
    assert.ok(apply(saved,restored,{campaign:'end'}).ok)
    const axis=saved.state.logistics.axis
    assert.ok(!axis.trucks.some(x=>x.transit?.to===hex))
    if(id==='depot-A2703')assert.ok(axis.loose[hex])
    else assert.deepEqual(axis.dumps.Tripoli,g.state.logistics.axis.dumps.Tripoli)
  }finally{saved.free()}
  assert.ok(apply(g,v,{campaign:list[1]}).ok)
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
  const initial=read(g)
  assert.equal(order(g,initial),'auto-logistics')
  assert.ok(apply(g,initial,{campaign:'auto-logistics'}).ok)
  manual(g,'depot-A2703')
  assert.equal(g.state.logistics.axis.dumps[hex].stores,40)
  assert.ok(!g.state.logistics.axis.loose?.[hex])
  assert.equal(read(g).pieces[id].cp_spent,3)
  assert.equal(order(g,read(g)),'end')
  const resumed=Game.load(g.save())
  t.after(()=>resumed.free())
  assert.ok(!resumed.state.logistics.axis.loose?.[hex])
  assert.ok(!read(resumed).support.commands.some(x=>x.id==='depot-A2703'))
  advance(resumed,'convoy')
  finishLocal(resumed)
  const quote=read(resumed).support.commands.find(c=>c.id.startsWith('road-') && c.id.endsWith('-fuel'))
  assert.ok(quote)
  const fuel=resumed.state.logistics.axis.dumps.Tripoli.fuel
  manual(resumed,quote.id)
  const trucks=resumed.state.logistics.axis.trucks.filter(x=>x.transit?.to===hex)
  assert.equal(trucks.length,1)
  assert.ok(trucks[0].cargo.fuel>0)
  assert.ok(resumed.state.logistics.axis.dumps.Tripoli.fuel<fuel)
  assert.equal(resumed.state.logistics.axis.dumps[hex].fuel,0)
  assert.equal(order(resumed,read(resumed)),'end')
  const cargo=trucks[0].cargo.fuel
  const L=globalThis.SandLogistics
  L.finish(resumed.ctx())
  for(const stage of [2,3]){
    const c=resumed.ctx({side:'axis',phase:'convoy',stage})
    L.begin(c)
    assert.equal(resumed.state.logistics.axis.dumps[hex].fuel,stage===2?0:cargo)
    L.finish(c)
  }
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
  const local=finishLocal(g)
  assert.ok(local>0 && local<24,'local relief takes precedence')
  const from=g.state.logistics.axis.dumps.Tripoli
  const fuel=from.fuel
  manual(g,'road-T26-stores')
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
      const road=[],afterFinish=[],history=[]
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
              const [first,second]=staff.candidates(g,v)
              const id=first.order.campaign
              if(id==='end'){
                // Report what a player can choose next without dispatching it.
                const manual=second?.order.campaign
                if(manual==='depot-A2703'||/^road-.*-(stores|fuel)$/.test(manual))
                  afterFinish.push([i,manual])
                break
              }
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
        console.log(JSON.stringify({index,game_turn,stage,terminal,prior:staff===previous,road,afterFinish,history}))
      }finally{g.free()}
    }
  }
})
