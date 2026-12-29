import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {Game,LandOrders} from '../land-runtime.mjs'
import {campaign,issue,view} from './video-tools.mjs'

const root=process.env.SANDFRONT_RULES_135
test('4:16:56 | R §46.0 allows the defender to choose bomb or mine independently',{skip:!root},()=>{
  const git=(...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8'}).trim()
  assert.equal(git('rev-parse','HEAD'),'fb6ee2800846183cc8c0ea66e2fec4f9807ddc3c')
  assert.equal(git('status','--porcelain','--','R','NAMESPACE','data','inst/variants'),'')
  // Same flights and assignment order in all four calls. Change only the gun owner's list.
  const input=String.raw`
source("audit/2026-12-26-functions/load.R")
r <- load_rules(commandArgs(TRUE)[1])
set.seed(1)
g <- r$game_new(r$example_map(),strict=FALSE,air=TRUE) |>
  r$add_custom_unit("Flak","Commonwealth","C2005",r$strength_of("Light AA (Bofors 40mm)",4,"Commonwealth")) |>
  r$add_planes("Ju. 88D",12,"C2002",squadron="A15") |>
  r$add_planes("Ju. 88D",12,"C2002",squadron="A16") |>
  r$fly_mission("A16","C2005","mine") |>
  r$fly_mission("A15","C2005","bomb",aim="port")
shots <- function(groups) {
  s <- r$fire_flak(g,"C2005","commonwealth",rolls=rep(c(56,11),2),groups=groups)
  l <- r$game_log(s)
  l$text[l$case=="46.3"]
}
plans <- list("day other mine","day other bomb",c("day other bomb","day other mine"),c("day other mine","day other bomb"))
keys <- function(plan) sub("^.*day other ([a-z]+):.*$", "\\1",shots(plan))
ordered <- lapply(plans,keys)
g <- g |>
  r$add_planes("Ju. 88D",12,"C2002",squadron="A17") |>
  r$fly_mission("A17","C2005","bomb",aim="units")
cat(jsonlite::toJSON(list(ordered=ordered,combined=keys(plans[[4]]),
  dive=r$flak_group(c("mine","bomb","transfer"),"Ju. 87B"))))
`
  const raw=execFileSync(process.env.RSCRIPT||'Rscript',['--vanilla','-',root],{input,encoding:'utf8'})
  assert.deepEqual(JSON.parse(raw),{
    ordered:[['mine'],['bomb'],['bomb','mine'],['mine','bomb']],
    combined:['mine','bomb'],dive:['other','low',null]
  })
})

const port='A15.port.day.C4807',mine='A16.mine.day.C4807'
const ammo=g=>{
  const cw=JSON.parse(g.save()).sandfront.logistics.cw
  return cw.dumps.C4807.ammo+['13-laa','14-laa','2-laa','89-haa'].reduce((n,unit)=>n+cw.units['unit:cw:'+unit].ammo,0)
}

const fighter='A32.cap.day.C4807',suppress='A1.suppress.day.C4807'
const controls=(g,...ids)=>ids.forEach(id=>issue(g,'cw',{campaign:'aa.'+id}))
const site=(g,...ids)=>controls(g,'plan','site.C4807',...ids)
const commands=g=>view(g).support.commands
const current=g=>JSON.parse(g.save()).sandfront.air.cw
const plan=g=>current(g).flakMissions?.C4807
let opening
function launch(t,flights){
  if(!opening){
    const start=campaign(t,'operation-crusader',7n)
    for(let i=0;i<45;i++){
      const v=view(start)
      if(v.support?.phase==='air')break
      issue(start,v.to_act,v.support?{campaign:'end'}:v.clock.phase==='initiative-declaration'?
        {'declare-initiative':{player_a:'axis'}}:LandOrders.candidates(start,v)[0].order)
    }
    assert.equal(view(start).support.phase,'air')
    opening=start.save()
  }
  const g=Game.load(opening)
  t.after(()=>g.free())
  for(const flight of flights){
    issue(g,'axis',{campaign:'sector.C4807'})
    if(flight===port||flight===mine)assert.match(commands(g).find(x=>x.id===flight).title,/12× Ju\. 88D/)
    issue(g,'axis',{campaign:flight})
  }
  issue(g,'axis',{campaign:'end'})
  return g
}
function finish(g,expected,strength=26,spent=40*expected.length){
  const before=ammo(g)
  const events=issue(g,'cw',{campaign:'end'})
  const shots=events.map(e=>e.campaign).filter(x=>x?.includes(' AA vs '))
  assert.deepEqual(shots.map(line=>line.split(' · ')[1]),expected.map((key,i)=>(strength[i]??strength)+' AA vs Axis '+key))
  assert.equal(before-ammo(g),spent)
  const cw=current(g)
  for(const key of ['flakMenu','flakMissions','missionMenu','fighterReserve','flakOrder'])assert.ok(!Object.hasOwn(cw,key),key)
  return shots.map(line=>line.split(' · ')[2])
}
function reload(t,g){
  const s=g.save(),loaded=Game.load(s)
  t.after(()=>loaded.free())
  assert.ok(loaded.save()===s)
  assert.deepEqual(commands(loaded),commands(g))
  return loaded
}
function reject(g,side,id){
  const saved=g.save()
  const order=JSON.stringify({campaign:'aa.'+id})
  assert.ok(JSON.parse(g.preview(side,order)).illegal)
  assert.ok(JSON.parse(g.apply(side,order)).illegal)
  assert.ok(g.save()===saved)
}

test('4:16:56 | unplanned fire retains the original order, costs and class options',t=>{
  function play(flights,order,expected){
    const g=launch(t,flights)
    controls(g,'plan','site.C4807')
    assert.deepEqual(commands(g).map(x=>x.id),[
      'aa.back','aa.missions','aa.order.bomber','aa.order.low','aa.order.fighter',
      'aa.order.only-bomber','aa.order.only-low','aa.order.only-fighter',
      ...Array.from({length:27},(_,n)=>'aa.split.'+n)
    ])
    controls(g,order)
    return finish(g,expected)
  }
  const normal=play([port,mine],'order.only-bomber',['port','mine'])
  const reversed=play([mine,port],'order.only-bomber',['mine','port'])
  assert.deepEqual(normal,reversed)
  assert.deepEqual(normal,['2 down, 3 aborted (§46.3)','1 down, 1 aborted (§46.3)'])
  play([port,mine],'order.bomber',['port','mine'])
  play([port,mine],'split.0',['port'])
  play([mine,port],'split.0',['mine'])
  play([port,'A16.port.day.C4807'],'order.only-bomber',['port'])
  play([port,mine],'order.only-low',[])
  finish(launch(t,[port]),['port'])
})

test('4:16:56 | the defender chooses either bomber mission or both in either order',t=>{
  for(const groups of [['mine'],['bomb'],['bomb','mine'],['mine','bomb']]){
    const g=launch(t,[mine,port])
    site(g,'missions',...groups.map(k=>'pick.'+k),'only','done','back')
    assert.deepEqual(plan(g),{groups,only:true})
    finish(reload(t,g),groups)
  }
  const g=launch(t,[port,mine])
  site(g,'missions','pick.mine','done','back')
  finish(g,['mine','bomb'])
  const assisted=launch(t,[port,mine])
  site(assisted,'missions','pick.bomb','only')
  assert.deepEqual(LandOrders.candidates(assisted,view(assisted))[0].order,{campaign:'end'})
  finish(assisted,['bomb'])
  const one=launch(t,[port])
  site(one,'missions','pick.mine','only','done','back')
  finish(one,[])
})

test('4:16:56 | priority preserves suppression, fighter reserves and a single bill for two bomb aims',t=>{
  const merged=launch(t,[port,'A16.base.day.C4807'])
  site(merged,'missions','pick.bomb','done','back')
  finish(merged,['bomb'])
  const suppressed=launch(t,[port,mine,suppress])
  site(suppressed,'missions','pick.mine','done','back')
  finish(suppressed,['mine','bomb'],23)
  for(const first of [false,true]){
    const g=launch(t,[port,mine,fighter])
    site(g,'missions','pick.mine','done','split.5')
    if(first)site(g,'order.fighter')
    // Two heavy guns at four points each. Firing five first commits both,
    // leaving only the eighteen light guns against the mine mission.
    finish(reload(t,g),first?['fighter','mine']:['mine','fighter'],first?[5,18]:[21,5],40)
  }
  const dive=launch(t,['A26.mine.day.C4807',port])
  site(dive,'missions','pick.mine','only','done','order.only-bomber')
  finish(dive,['mine'])
  const low=launch(t,['A26.port.day.C4807',mine,port])
  site(low,'missions','pick.bomb','only','done','order.low')
  finish(low,['low','bomb'],[27,26])
  const withheld=launch(t,[port,fighter])
  site(withheld,'missions','pick.mine','only','done','split.5')
  finish(withheld,['fighter'],5,4)
})

test('4:16:56 | standing orders reveal no raids, reject repeats and survive editing across a save',t=>{
  const g=launch(t,[port,mine]),empty=launch(t,[])
  if(process.argv[2]==='--fixtures'){
    const dir=process.argv[3]
    assert.equal(view(g).to_act,'cw')
    assert.ok(commands(g).some(x=>x.id==='aa.plan'))
    mkdirSync(dir,{recursive:true})
    writeFileSync(join(dir,'flak.json'),g.save())
  }
  for(const game of [g,empty]){
    site(game)
    reject(game,'cw','split.27')
    reject(game,'cw','split.-1')
    reject(game,'axis','split.5')
    controls(game,'missions')
  }
  assert.deepEqual(view(empty).support,view(g).support)
  assert.deepEqual(commands(g).map(x=>x.id),['aa.done','aa.pick.bomb','aa.pick.mine',
    'aa.pick.recon','aa.pick.transport','aa.pick.airdrop'])
  assert.deepEqual(JSON.parse(g.preview('cw',JSON.stringify({campaign:'aa.pick.mine'}))),{hidden:'sealed'})
  reject(g,'axis','pick.mine')
  reject(g,'cw','only')
  reject(g,'cw','pick.port')
  const before=ammo(g)
  controls(g,'pick.mine','only')
  reject(g,'cw','pick.mine')
  for(const invalid of [[],['mine','mine'],['low'],['port']]){
    const air=structuredClone(g.state.air)
    air.cw.flakMissions.C4807.groups=invalid
    assert.throws(()=>globalThis.SandAir.validate(air),/Invalid flak mission order/)
  }
  const resumed=reload(t,g)
  controls(resumed,'pick.bomb','prefer')
  assert.deepEqual(plan(resumed),{groups:['mine','bomb'],only:false})
  controls(resumed,'undo')
  assert.deepEqual(plan(resumed),{groups:['mine'],only:false})
  controls(resumed,'reset')
  assert.equal(current(resumed).flakMissions,undefined)
  controls(resumed,'pick.airdrop','undo','done','back')
  assert.equal(ammo(resumed),before)
  finish(resumed,['port','mine'])
})

test('4:16:56 | a sealed Axis gun order stays local to one site and never appears in the CW menu',t=>{
  const blank=launch(t,[])
  const axis=Game.load(opening)
  t.after(()=>axis.free())
  function give(...ids){
    for(const id of ids)issue(axis,'axis',{campaign:'aa.'+id})
  }
  give('plan','site.B4432','missions','pick.transport','only','done','back')
  give('plan','site.C3919','missions','pick.recon','pick.airdrop','done','back')
  give('plan','site.C3919','missions','reset','done','back')
  const saved=JSON.parse(axis.save()).sandfront.air.axis
  assert.deepEqual(saved.flakMissions,{B4432:{groups:['transport'],only:true}})
  issue(axis,'axis',{campaign:'end'})
  assert.deepEqual(view(axis).support,view(blank).support)
  finish(axis,[])
  assert.equal(JSON.parse(axis.save()).sandfront.air.axis.flakMissions,undefined)
})
