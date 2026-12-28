import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Game,LandOrders} from '../land-runtime.mjs'
import {issue,roundTrip,view} from './video-tools.mjs'

const chart=path=>JSON.parse(readFileSync(new URL('../vendor/cna/data/'+path+'.json',import.meta.url),'utf8'))
const declare=player_a=>({'declare-initiative':{player_a}})
const dice=(events,purpose)=>events.flatMap(e=>e['die-rolled']?.purpose===purpose?[e['die-rolled'].value]:[])

function refused(g,side,order){
  const save=g.save(),display=g.view()
  const r=JSON.parse(g.apply(side,JSON.stringify(order)))
  assert.ok(r.illegal,JSON.stringify({side,order}))
  assert.ok(save===g.save(),'Refused order changed the save')
  assert.ok(display===g.view(),'Refused order changed the view')
}

// Finish legal windows as soon as possible. Where the engine needs an order
// (including sealed combat plans), use a live suggestion and verify acceptance.
function advance(g,v){
  const {to_act:side,clock:c}=v
  if(v.support)return issue(g,side,{campaign:'end'})
  if(c.phase==='initiative-declaration')return issue(g,side,declare('axis'))
  const pass=JSON.parse(g.apply(side,'"pass"'))
  if(pass.ok)return pass.ok
  if(!v.pending&&c.phase==='movement-combat'){
    const end=JSON.parse(g.apply(side,'"end-segment"'))
    if(end.ok)return end.ok
  }
  const options=LandOrders.candidates(g,v)
  const next=options.find(x=>['back','hold','decline'].includes(x.id))||options.find(x=>x.id==='end')||options[0]
  assert.ok(next,JSON.stringify(c))
  return issue(g,side,next.order)
}

// The printed table and the September correction have different turn bands.
// Derive the expected seasons from month and week, independently of either.
test('2:10:22–2:13:48 | calendar weeks correct the printed spring label, including both ends of every season',t=>{
  const printed=chart('tables/weather').rows
  const fixes=chart('errata/E-025')
  const calendar=chart('tables/calendar').rows
  const periods=chart('tables/seasons').rows
  assert.equal(calendar.length,111)
  const entryFor=(rows,turn)=>rows.find(r=>r.turns.some(b=>turn>=b.from&&turn<=b.to))?.season
  assert.equal(entryFor(printed,1),'spring')
  assert.equal(entryFor(printed,12),'spring')
  const edited=structuredClone(printed)
  for(const {op,path,value} of fixes.patches){
    const m=/^\/rows\/(\d+)\/turns$/.exec(path)
    assert.ok(m)
    assert.equal(op,'replace')
    edited[Number(m[1])].turns=value
  }
  const week=({month,week})=>4*(month-1)+week-1
  for(const [i,date] of calendar.entries()){
    const turn=i+1
    assert.equal(date.game_turn,turn)
    assert.equal(48*(date.year-1940)+week(date),34+i)
    const expected=periods.filter(({from,to})=>((week(date)-week(from)+48)%48)<=((week(to)-week(from)+48)%48))
    assert.equal(expected.length,1)
    const season=expected[0].season
    if(turn===111){
      assert.equal(entryFor(edited,turn),undefined)
      assert.equal(season,'winter')
    }else assert.equal(entryFor(edited,turn),season,'turn '+turn)
  }

  // Controlled clocks only. Preserve the deployed actor and positions.
  // Both branches use the engine's dice. Together 36 and 55 distinguish
  // all four seasons, unlike the video's 21, which is normal in every row.
  const g=Game.newGame('campaign-game',5n)
  t.after(()=>g.free())
  LandOrders.deploy(g)
  const start=JSON.parse(g.save())
  const labels={autumn:['hot','sandstorm'],winter:['normal','rainstorm'],
    spring:['normal','hot'],summer:['hot','hot']}
  for(const turn of [1,12,13,24,25,36,37,48,49,60,61,72,73,84,85,96,97,108,109,110,111]){
    const expected=turn===111?'winter':entryFor(edited,turn)
    const actual=[]
    for(const [seed,dicePair] of [[24,[3,6]],[4,[5,5]]]){
      start.clock.game_turn=turn
      start.rng.seed=seed
      const sample=Game.load(JSON.stringify(start))
      try{
        const events=issue(sample,'axis',declare('axis'))
        assert.deepEqual(dice(events,'weather'),dicePair)
        const weather=events.find(e=>e['weather-set'])['weather-set'].weather
        assert.deepEqual(view(sample).weather,weather)
        actual.push(typeof weather==='string'?weather:Object.keys(weather)[0])
      }finally{sample.free()}
    }
    assert.deepEqual(actual,labels[expected],'native weather at turn '+turn)
  }
})

// Observe the native queue after each refresh, including empty windows the UI
// completes automatically. No phase, side, die or module result is substituted.
function watchWindows(g){
  const trail=[]
  const refresh=g.refreshCommand.bind(g)
  g.refreshCommand=()=>{
    refresh()
    const w=g.current
    if(!w?.started)return
    const label=[w.turn,w.stage,w.phase,w.side].join('.')
    if(trail.at(-1)!==label)trail.push(label)
  }
  return trail
}
function expectedSupport(){
  const both=['axis','cw']
  const rows=[]
  const append=(stage,phase,sides=both)=>rows.push(...sides.map(side=>'1.'+stage+'.'+phase+'.'+side))
  for(const key of ['air-plan','strategic-air','convoys'])append(1,key)
  // The native clock checks the captured railway after both naval convoys.
  // Without stock or held track this phase finishes automatically.
  append(1,'axis-rail',['axis'])
  for(const key of ['lanes','stores'])append(1,key)
  for(const stage of [1,2,3]){
    append(stage,'replacement')
    append(stage,'training',['cw'])
    for(const key of ['logistics','works','harbour','arrivals'])append(stage,key)
    if(stage===1)append(stage,'production')
    append(stage,'air')
    for(const side of both){
      for(const key of ['convoy','drafts','coastal'])append(stage,key,[side])
      if(side==='axis' && stage>1)append(stage,'truck-repair',[side])
    }
  }
  append(3,'maintenance')
  rows.push('2.1.air-plan.axis')
  return rows
}

function playWeek(t,combined){
  const g=combined?Game.combinedGame('campaign-game',5n):Game.newGame('campaign-game',5n)
  t.after(()=>g.free())
  const support=combined?watchWindows(g):[]
  const events=[]
  LandOrders.deploy(g,undefined,(_side,_order,ev)=>events.push(...ev))
  const start=JSON.parse(g.save())
  assert.equal(start.modules.abstract_supply,!combined)
  assert.equal(!!start.sandfront,combined)
  assert.equal(!!view(g).support,combined)
  if(combined){
    assert.equal(view(g).support.phase,'air-plan')
    refused(g,'axis',declare('axis'))
    refused(g,'cw',{campaign:'end'})
  }
  const declared=[],first=[],weather=[],convoys=[],tactical=[]
  const trainee='unit:cw:2-3-aus'
  for(let n=0;n<240;n++){
    const v=view(g), c=v.clock, side=v.to_act
    if(c.game_turn===2)break
    assert.equal(c.game_turn,1)
    assert.equal(v.initiative,'axis')
    if(v.support){
      assert.ok(combined)
      assert.equal(v.support.stage,c.stage)
      assert.notEqual(v.support.phase,'axis-rail','No train orders on the opening line')
      if(v.support.phase==='training'){
        const lesson={campaign:'study-'+trainee}
        assert.equal(side,'cw')
        assert.equal(g.state.training.roster?.[trainee]?.completed??0,c.stage-1)
        assert.equal(v.pieces[trainee].morale,-3)
        assert.ok(v.support.commands.some(row=>row.id===lesson.campaign))
        issue(g,side,lesson)
        assert.equal(g.state.training.roster[trainee].stage,c.stage)
        refused(g,side,lesson)
      }
      if(v.support.phase==='air')tactical.push([c.stage,side])
      if(v.support.phase==='convoy')convoys.push([c.stage,c.half,side])
    }else if(c.phase==='initiative-declaration'){
      assert.equal(side,'axis')
      refused(g,'cw',declare('cw'))
      if(combined)refused(g,'axis',{campaign:'end'})
      declared.push(c.stage)
    }else if(c.phase==='reserve-designation'){
      assert.equal(v.player_a,'axis')
      first.push([c.stage,c.half,side])
      if(combined && c.half==='A' && c.stage===1)refused(g,side,declare('cw'))
    }
    const result=advance(g,v)
    events.push(...result)
    if(!v.support&&c.phase==='initiative-declaration'){
      const rolled=dice(result,'weather')
      assert.equal(rolled.length,2)
      weather.push([c.stage,...rolled])
      if(c.stage===1)assert.deepEqual(view(g).weather,'normal')
    }
  }
  const next=view(g)
  assert.deepEqual([next.clock.game_turn,next.clock.stage,next.clock.phase],[2,1,'initiative-declaration'])
  assert.deepEqual(declared,[1,2,3])
  assert.deepEqual(first,[1,2,3].flatMap(i=>[[i,'A','axis'],[i,'B','cw']]))
  assert.deepEqual(weather.map(row=>row[0]),[1,2,3])
  assert.deepEqual(weather[0],[1,2,1])
  assert.deepEqual(events.flatMap(e=>e['initiative-determined']?[e['initiative-determined']]:[]),
    [{holder:'axis',rolled:false},{holder:'cw',rolled:true}])
  assert.equal(next.initiative,'cw')
  roundTrip(g)
  // Reconcile phases that ran and phases the engine explicitly skipped.
  // Preserve the first occurrence of each phase in a half, ignoring repeats
  // caused by multiple combat segments.
  const halves=new Set()
  for(const e of events){
    const c=(e['phase-started']||e['phase-skipped'])?.clock
    if(c?.half && c.game_turn===1)halves.add([c.stage,c.half,c.phase].join('.'))
  }
  const phases=['reserve-designation','movement-combat','truck-convoy','rail','repair','patrol']
  assert.deepEqual([...halves],[1,2,3].flatMap(i=>['A','B'].flatMap(h=>phases.map(p=>[i,h,p].join('.')))))
  if(combined){
    assert.equal(g.state.training.roster[trainee].completed,3)
    assert.deepEqual(support,expectedSupport())
    assert.deepEqual(tactical,[1,2,3].flatMap(i=>[[i,'axis'],[i,'cw']]))
    assert.deepEqual(convoys,first)
    assert.deepEqual([next.support.phase,next.to_act],['air-plan','axis'])
    refused(g,'cw',declare('cw'))
  }else{
    assert.deepEqual(tactical,[])
    assert.deepEqual(convoys,[])
    assert.equal(next.to_act,'cw')
    refused(g,'axis',declare('axis'))
    issue(g,'cw',declare('axis'))
    assert.equal(view(g).player_a,'axis')
  }
}

test('1:10:13, 1:18:33, 1:24:07, 2:08:05, 6:35:51 | combined first week plays both halves three times, then recovers aircraft',t=>playWeek(t,true))
test('1:02:22, 2:08:05, 6:36:31 | Land Game has the same six halves with abstract supply and no air orders',t=>playWeek(t,false))

// Controlled example. Use the real orders and the turn-26 roster, then give
// it the first complete strategic cycle (GT27). The die is held at three.
test('1:21:11, 1:30:25, 6:35:51 | strategic designation, Malta availability, mission, raid, return and next-turn service',()=>{
  const air=globalThis.SandAir
  const c={group:2,turn:26,stage:3,scenario:'rommels-arrival',phase:'air-plan',side:'axis',
    roll:max=>Math.min(3,max),emit:()=>{},effect:()=>{},view:{initiative:'axis',weather:'normal',pieces:{}}}
  c.air=air.create(c)
  const wing=c.air.axis
  const squad=()=>wing.squadrons.find(q=>q.id==='A20')
  const choices=()=>air.options(c).map(x=>x.id)
  function order(id){
    assert.ok(choices().includes(id),id)
    air.act(c,id)
  }
  function begin(phase){
    c.phase=phase
    for(const side of ['axis','cw']){
      c.side=side
      c.lastSide=side==='cw'
      air.begin(c)
    }
    c.side='axis'
    c.lastSide=false
  }
  function finish(){
    for(const side of ['axis','cw']){
      c.side=side
      c.lastSide=side==='cw'
      air.finish(c)
    }
  }
  c.turn=27
  c.stage=1
  begin('air-plan')
  assert.ok(!choices().includes('level.3'))
  order('assign.home')
  assert.equal(squad().assigned,27)
  finish()
  assert.equal(wing.sorties,0)
  begin('strategic-air')
  assert.ok(!choices().includes('A20.base.day.M0802'))
  order('level.3')
  assert.deepEqual(wing.commitment.row,[100,100])
  order('A20.base.day.M0802')
  assert.equal(squad().flying,12)
  assert.equal(squad().base,'Sicily')
  finish()
  assert.deepEqual([squad().qty,squad().away,squad().ready,squad().armDebt],[12,12,0,12])
  for(const stage of [1,2,3]){
    c.stage=stage
    begin('air')
    assert.equal(air.ready(c,squad()),0)
    assert.ok(!choices().some(id=>id.startsWith('A20.')))
    finish()
    assert.equal(squad().away,12)
    assert.equal(squad().ready,0)
  }
  begin('maintenance')
  assert.ok(!squad().away)
  assert.deepEqual([squad().qty,squad().base,squad().ready],[12,'Sicily',0])
  finish()
  const adjusted=3+1 // German aircraft
  const rate=chart('tables/aircraft-refit').by_squadron.find(({die})=>
    die && adjusted>=(die.from??-Infinity) && adjusted<=(die.to??Infinity))
  const restored=Math.ceil(12*rate.percent_refitted/100)
  assert.equal(restored,8)
  assert.deepEqual([squad().ready,squad().fuelled,squad().armed,squad().armDebt],[restored,12,12,0])
  assert.deepEqual(squad().fuelDebt,[])
  c.turn=28
  c.stage=1
  begin('air-plan')
  assert.equal(air.ready(c,squad()),restored)
  assert.ok(choices().includes('assign.A20'))
})
