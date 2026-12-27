import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync, existsSync} from 'node:fs'
import {test} from 'node:test'
import {Game,LandOrders} from '../land-runtime.mjs'
import {Game as Native} from '../land/src/pkg/cna_web.js'

const {SandConvoys:sea, SandLogistics:supply, SimData} = globalThis
const rules = process.env.SANDFRONT_RULES
assert.ok(rules,'Set SANDFRONT_RULES to the local sandfront-rules checkout')
const git = (...args) => execFileSync('git',args,{encoding:'utf8'}).trim()
assert.equal(git('-C',rules,'rev-parse','HEAD'),'fdd2e4fbde75d9c5b3808c881b9653e82d9ffd96')
assert.equal(git('-C',rules,'status','--porcelain','--','R','data','NAMESPACE','tests'),'', 'Use a clean oracle')
const oracle = JSON.parse(execFileSync(process.env.RSCRIPT || 'Rscript',
  ['--vanilla','tests/rules-parity.R',rules],{encoding:'utf8',maxBuffer:4*1024*1024}))
const scenarios = {
  "Graziani's Offensive": 'grazianis-offensive',
  'The Italian Campaign': 'italian-campaign',
  'The Race for Tobruk': 'rommels-arrival',
  'Operation Crusader': 'operation-crusader',
  'The Last Chance': 'the-last-chance',
  'The Long Retreat': 'the-long-retreat',
  'Full campaign': 'campaign-game',
  'Short campaign': 'short-campaign-game'
}
// Keep only immutable, public metadata for later tests. A second deployment
// could change the very conditions the next comparison is about.
const openings = new Map()
function opening(slug) {
  if (!openings.has(slug)) {
    const g = Game.combinedGame(slug,7n)
    try {
      LandOrders.deploy(g)
      const c = g.ctx()
      const {game_turn:turn,stage} = JSON.parse(g.view()).clock
      const group = c.group
      const air = {}
      for(const side of ['axis','cw']) {
        air[side] = {squadrons:c.air[side].squadrons.map(({qty,ready,model,pilots,nation,base})=>
          ({qty,ready,pilots,nation,base,plane:SimData.aircraft.aircraft[model].name}))}
      }
      openings.set(slug,{turn,stage,group,air,ports:sea.ports(c)})
    } finally {g.free()}
  }
  return openings.get(slug)
}
const paired = (title, fn) => test(title, () => {
  assert.deepEqual(oracle.starts.map(x=>x.name).sort(),Object.keys(scenarios).sort())
  const differences = []
  for (const x of oracle.starts) {
    const slug = scenarios[x.name]
    const same = (key, expected, observed) => {
      if (JSON.stringify(expected)!==JSON.stringify(observed)) differences.push({slug,key,expected,observed})
    }
    fn(x,opening(slug),same)
  }
  assert.deepEqual(differences,[])
})
paired('scenario_list, scenario_group | starting turn, stage and setup group',(x,c,same) => {
  same('start',[x.turn,x.stage,x.group],[c.turn,c.stage,c.group])
})
paired('scenario_planes | both forces, including Malta',(x,c,same) => {
  for(const side of ['axis','cw']){
    const rows=x.planes.filter(p=>p.side===(side==='cw'?'commonwealth':side))
    const force=c.air[side].squadrons
    const sum=(a,k)=>a.reduce((n,p)=>n+p[k],0)
    // 63.2 The Last Chance has a scenario-specific exclusion in air/setup.rs.
    const malta = rows.filter(p=>p.area==='Malta')
    const excluded = side==='cw' && x.name==='The Last Chance'
    if (excluded) {
      assert.deepEqual([sum(malta,'count'),sum(malta,'refitted')],[118,80])
      assert.deepEqual([sum(rows,'count'),sum(rows,'refitted')],[925,887])
    }
    const roster=excluded?rows.filter(p=>p.area!=='Malta'):rows
    same(side,[sum(roster,'count'),sum(roster,'refitted')],[sum(force,'qty'),sum(force,'ready')])
  }
})
paired('port_spec, starting_port_level | opening level and maximum',(x,c,same) => {
  for (const [name,pair] of Object.entries(x.ports)){
    const port=c.ports.find(p=>p.name===name)
    same(name,pair,[port?.max,port?.level])
  }
})
test('lane_distance | four off-map origins, unreachable included',()=>{
  const differences=[]
  for (const {lane,base,range} of oracle.distance){
    const actual=sea.airDistance(base,lane)
    if ((range??Infinity)!==actual) differences.push({lane,base,range,actual})
  }
  assert.deepEqual(differences,[])
})
test('convoy_level, convoy_tonnage, convoy_lanes | campaign forecast and opening dates',()=>{
  const g=Game.combinedGame('campaign-game',7n)
  try {
    LandOrders.deploy(g)
    const c=g.ctx()
    for (const {turn,min,lanes} of oracle.calendar){
      const expected=lanes.filter(id=>id!==1 || c.convoys.bizerta)
      assert.deepEqual(sea.lanes(c,turn).map(x=>x.lane),expected,'lanes turn '+turn)
      assert.equal(sea.forecast(c,turn).minimum,min,'minimum tons turn '+turn)
    }
  } finally {g.free()}
})
test('strength_of, fuel_use | motor fuel across started five CP blocks',()=>{
  const aliases={'Pz IV D':['PzIVD','de'],'Matilda Mk.II':['Matilda','cw']}
  for(const {model,points,cp,cost} of oracle.fuel){
    const [weapon,nation]=aliases[model]
    const side=nation==='cw'?'cw':'axis'
    const t={id:'t',side,nation,kind:'combat',unit_type:'Tank Bn-Eq',equivalent:'battalion',
      toe:points,cpa:'25',location:{hex:'C3919'},weapons:[{weapon,points}]}
    const c={scenario:'grazianis-offensive',turn:1,stage:1,group:1,phase:'stores',side,
      view:{pieces:{t},weather:'normal',zoc:{}}}
    c.logistics=supply.create(c)
    assert.equal(supply.movementCost(c,['t'],cp),cost===0?0:cost,JSON.stringify({model,points,cp}))
  }
})
test('path_cost, step_cost, hex_distance | dummy forks, play Sollum then reject the escarpment',()=>{
  const path='land/fixtures/graziani-victory.json'
  const script=JSON.parse(existsSync(path)?readFileSync(path,'utf8'):git('show','HEAD:'+path))
  const g=Native.newGame(script.scenario,BigInt(script.seed))
  const turn=i=>{
    const {player,order}=script.orders[i]
    const result=JSON.parse(g.apply(player,JSON.stringify(order)))
    assert.ok(result.ok,'order '+i+' '+JSON.stringify(result.illegal))
  }
  try {
    for(let i=0;i<62;i++){
      if(i===57||i===58) tryDummies(g,script.orders[i].player)
      turn(i)
    }
    const {from,to,distance,step:[step],climb:[climb]}=oracle.movement
    const {pieces,path:steps}=script.orders[62].order.move
    const view=JSON.parse(g.view())
    assert.ok(pieces.every(p=>view.pieces[p].location.hex===from))
    assert.deepEqual(steps,[to])
    const dest=JSON.parse(g.reachable('axis',JSON.stringify(pieces),'move')).ok.find(x=>x.hex===to)
    assert.equal(Boolean(dest),step.allowed)
    assert.equal(dest.path.length,distance)
    assert.equal(dest.cp,step.cp)
    turn(62)
    assert.equal(JSON.parse(g.view()).to_act,'cw')
    // Halfaya Pass declares no zone, and the march is ordered again (10.16).
    turn(63)
    turn(64)
    turn(65)
    const before=g.save()
    const refusal=JSON.parse(g.apply('axis',JSON.stringify({move:{pieces,path:[climb.to],assault:false}})))
    assert.equal(Boolean(refusal.ok),climb.allowed)
    assert.equal(refusal.illegal.case.slice(0,3),climb.case.slice(0,3))
    assert.ok(g.save()===before)
  } finally {g.free()}
})

// Paired decisions use minimal, synthetic state on both sides. Each row is
// independent. No campaign outcomes are inferred from these isolated probes.
function production(side,turn,phase,pieces) {
  const c={scenario:'campaign-game',group:1,turn,stage:1,phase,side,training:{},
    view:{pieces,replacement_room:{}},roll:()=>1,emit:()=>{},effect:()=>{}}
  c.convoys=sea.create(c)
  c.production=SandProduction.create(c)
  c.production.axis.stocks=[]
  return c
}

test('instructors | one third of six, morale and correct battalion type',()=>{
  const {SandProduction:p}=globalThis
  assert.equal(oracle.instructor.length,24)
  for(const {n,morale,type,can} of oracle.instructor){
    const A={id:'A',name:'Trainees',nation:'cw',side:'cw',kind:'combat',unit_type:'Infantry',
      equivalent:'battalion',toe:4,location:{hex:'E1730'},status:'in-training',morale:0,max_morale:1}
    const B={...A,id:'B',name:'Instructor',toe:n,toe_max:6,status:null,morale,
      unit_type:type==='infantry'?'Infantry':'Tank Bn-Eq'}
    const c=production('cw',1,'training',{A,B})
    const before=JSON.stringify(c.training)
    const offered=p.trainingOptions(c).some(x=>x.id==='study-A')
    assert.equal(offered,can,JSON.stringify({n,morale,type}))
    assert.equal(JSON.stringify(c.training),before)
    if(can){
      p.trainingAct(c,'study-A')
      assert.equal(c.training.roster.A.teacher,'B')
      assert.throws(()=>p.trainingAct(c,'study-A'))
    } else {
      assert.throws(()=>p.trainingAct(c,'study-A'))
      assert.equal(JSON.stringify(c.training),before)
    }
  }
})

test('recce_upgrade_ok | ff timing and the gg eligibility disagreement',()=>{
  const {SandProduction:p}=globalThis
  for(const {turn,code,eligible} of oracle.recce){
    const car={id:'car',nation:'de',name:'Armoured car',side:'axis',kind:'combat',
      unit_type:'Reconnaissance Battalion-Eq',id_code:code,vehicle:'armoured-car',
      location:{hex:'Tripoli'},toe:2}
    const c=production('axis',30,'replacement',{car})
    p.land(c,'Tripoli',{de16:1})
    c.turn=turn
    p.begin(c)
    const action='upgrade-recce-de16-car'
    const available=p.options(c).some(x=>x.id===action)
    assert.equal(eligible,turn>=39)
    assert.equal(available,eligible&&code==='ff',JSON.stringify({turn,code,eligible}))
    if(available) p.act(c,action)
    else assert.throws(()=>p.act(c,action))
  }
})

test('turn_season | data check against E-025, including winter extension',()=>{
  const table=JSON.parse(readFileSync('vendor/cna/data/tables/weather.json','utf8'))
  const errata=JSON.parse(readFileSync('vendor/cna/data/errata/E-025.json','utf8'))
  for (const patch of errata.patches) {
    assert.equal(patch.op,'replace')
    const [,i]=patch.path.match(/^\/rows\/(\d+)\/turns$/)
    table.rows[Number(i)].turns=patch.value
  }
  assert.equal(oracle.climate.length,111)
  for (const [i,season] of oracle.climate.entries()) {
    const t=i+1
    const hits=table.rows.filter(r=>r.turns.some(b=>b.from<=t&&t<=b.to))
    // weather.rs extends the chart to 111.
    assert.equal(hits.length,t===111?0:1)
    assert.equal(hits[0]?.season??'winter',season==='fall'?'autumn':season,'turn '+t)
  }
})
// The Land Game has abstract supplies. Price and store availability are
// independent Combined probes, not conditions on the Land Game fork.
function tryDummies(game,side) {
  const g=game.fork()
  try {
    const v=JSON.parse(g.view())
    assert.equal(v.to_act,side)
    assert.equal(v.clock.phase,'organisation')
    const nation=side==='axis'?'Italian':'Commonwealth'
    const hexes=[...new Set(Object.values(v.pieces).filter(p=>p.kind==='combat'&&p.side===side&&
      p.nation===(side==='axis'?'it':'cw')&&p.location.hex).map(p=>p.location.hex))]
    assert.ok(hexes.length>=4)
    const check=(hex,n,sameHex)=>{
      const expected=oracle.dummies.find(x=>x.nation===nation&&x.in_play===n&&x.in_hex===sameHex&&x.stores===10)
      const before=g.save()
      const raw=JSON.stringify({'place-dummy-tank':{hex}})
      const quote=JSON.parse(g.preview(side,raw))
      assert.equal(Boolean(quote.ok),expected.allowed,JSON.stringify({hex,n,sameHex}))
      assert.ok(g.save()===before)
      const result=JSON.parse(g.apply(side,raw))
      assert.deepEqual(result,quote)
      if(!expected.allowed) {
        assert.equal(result.illegal.case,'16.43')
        assert.ok(g.save()===before)
      }
    }
    if(side==='axis') check(hexes[0],0,0)
    else {
      for(let n=0;n<3;n++){
        check(hexes[n],n,0)
        if(n===0)check(hexes[n],1,1)
      }
      check(hexes[3],3,0)
      check(hexes[0],3,1)
      const next=JSON.parse(g.apply(side,JSON.stringify('pass')))
      assert.ok(next.ok)
      const handoff=JSON.parse(g.view())
      assert.equal(handoff.to_act,'axis')
      assert.equal(handoff.dummy_tanks?.cw,undefined)
    }
  } finally {g.free()}
}

function supplies({stores=0,ammo=0,fuel=0}){
  const p={id:'A',kind:'combat',name:'Patrol',unit_type:'Reconnaissance Battalion-Eq',
    side:'cw',nation:'cw',toe:2,location:{hex:'C3919'}}
  const c={scenario:'campaign-game',group:1,phase:'organisation',side:'cw',turn:1,stage:1,
    view:{pieces:{A:p},weather:'normal',zoc:{}},emit:()=>{},effect:()=>{},roll:()=>1}
  c.logistics=supply.create(c)
  // Remove the opening carried ammunition to isolate the dump.
  Object.assign(c.logistics.cw.units.A,{ammo:0,fuel:0})
  Object.assign(c.logistics.cw,{trucks:[],dumps:{C3919:{stores,ammo,fuel,water:0}}})
  return c
}

test('place_dummy_tanks | Combined availability, refusal and stores debit',()=>{
  for(const {stores,allowed,left} of oracle.purchase){
    const c=supplies({stores})
    const order={'place-dummy-tank':{hex:'C3919'}}
    const before=JSON.stringify(c.logistics)
    const [,hexes]=supply.call(c,'land.field',[[],['C3919']])
    assert.equal(hexes.includes('C3919'),allowed,'stores '+stores)
    const refusal=supply.call(c,'land.refusal',[order])
    assert.equal(Boolean(refusal),!allowed)
    assert.equal(JSON.stringify(c.logistics),before)
    if(allowed){
      supply.call(c,'land.settle',[order,[],[]],c.view)
      assert.equal(stores-left,oracle.price)
    }
    assert.equal(c.logistics.cw.dumps.C3919?.stores??0,left)
  }
})

test('patrol_supplies | supply filter, refusal and price for one and two points',()=>{
  for(const {points,ammo,fuel} of oracle.patrol){
    for(const [a,f,ok] of [[ammo,fuel,true],[ammo-1,fuel,false],[ammo,fuel-1,false]]){
      const c=supplies({ammo:a,fuel:f})
      c.phase='patrol'
      const order={patrol:{sources:[['A',points]],target:'C3920'}}
      const [options]=supply.call(c,'land.field',[[{piece:'A',hex:'C3919',points}],[]])
      assert.equal((options[0]?.points??0)===points,ok)
      const refusal=supply.call(c,'land.refusal',[order])
      assert.equal(Boolean(refusal),!ok)
      if(ok){
        supply.call(c,'land.settle',[order,[],[]],c.view)
        assert.equal(c.logistics.cw.dumps.C3919?.ammo??0,0)
        assert.equal(c.logistics.cw.dumps.C3919?.fuel??0,0)
      }
    }
  }
})

// Characterise two known proxy disagreements separately from parity. A fix
// is welcome. Any new difference, including a different magnitude, fails.
paired('plane_model | compare every model and report the known F201 differences',(x,c,same)=>{
  const known={'Hurricane Mk. IIB':16,'Hurricane Mk. IID':-16,
    'Wellington Mk. I':-16,'Wellington Mk. IV':16}
  for(const side of ['axis','cw']){
    const roster=x.planes.filter(p=>p.side===(side==='cw'?'commonwealth':side)&&
      !(x.name==='The Last Chance'&&p.area==='Malta'))
    const force=c.air[side].squadrons
    const sum=(rows,model,key)=>rows.filter(p=>p.plane===model).reduce((n,p)=>n+p[key],0)
    for(const model of new Set([...roster,...force].map(p=>p.plane))) {
      const expected=[sum(roster,model,'count'),sum(roster,model,'refitted')]
      const observed=[sum(force,model,'qty'),sum(force,model,'ready')]
      const shift=x.group===4 && side==='cw' && known[model]
      if(shift && observed.every((v,i)=>v-expected[i]===shift)){
        console.info('F201 difference',x.name,model,'R',expected,'game',observed)
        if(!process.env.SANDFRONT_STRICT_AIR)continue
      }
      same(side+' '+model,expected,observed)
    }
  }
})
paired('pilots_listed | starting rating counts by nation and theatre',(x,c,same)=>{
  for(const nation of ['Commonwealth','German','Italian'])for(const malta of [true,false]){
    const side=nation==='Commonwealth'?'cw':'axis'
    const code={Commonwealth:'cw',German:'de',Italian:'it'}[nation]
    const roster=x.pilots.filter(p=>p.nation===nation&&p.malta===malta&&
      !(x.name==='The Last Chance'&&malta))
    const pilots=c.air[side].squadrons.filter(p=>p.nation===code&&/^M[0-9]+$/.test(p.base)===malta)
      .flatMap(p=>p.pilots??[])
    if(x.group===2 && nation==='German' && !malta){
      const counts=[1,2,3,4,6].map(n=>pilots.filter(p=>p===n).length)
      assert.equal(counts.reduce((a,b)=>a+b,0),pilots.length)
      assert.ok(oracle.german.some(row=>row.every((v,i)=>counts[i]===v)),x.name+' '+counts)
      continue
    }
    const expected=roster.flatMap(p=>Array(p.left).fill(p.rating))
    for(const rating of new Set([...expected,...pilots])) {
      same(nation+(malta?' Malta':' mainland')+' rating '+rating,
        expected.filter(r=>r===rating).length,pilots.filter(r=>r===rating).length)
    }
  }
})
