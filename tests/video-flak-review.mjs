import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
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
cat(jsonlite::toJSON(lapply(plans,function(plan)sub("^.*day other ([a-z]+):.*$", "\\1",shots(plan)))))
`
  const raw=execFileSync(process.env.RSCRIPT||'Rscript',['--vanilla','-',root],{input,encoding:'utf8'})
  assert.deepEqual(JSON.parse(raw),[['mine'],['bomb'],['bomb','mine'],['mine','bomb']])
})

const port='A15.port.day.C4807',mine='A16.mine.day.C4807'
const ammo=g=>{
  const cw=JSON.parse(g.save()).sandfront.logistics.cw
  return cw.dumps.C4807.ammo+['13-laa','14-laa','2-laa','89-haa'].reduce((n,unit)=>n+cw.units['unit:cw:'+unit].ammo,0)
}

test('4:16:56 | two bomber missions at Tobruk share class priority but face separate paid attacks',t=>{
  const start=campaign(t,'operation-crusader',7n)
  for(let i=0;i<45;i++){
    const v=view(start)
    if(v.support?.phase==='air')break
    issue(start,v.to_act,v.support?{campaign:'end'}:v.clock.phase==='initiative-declaration'?
      {'declare-initiative':{player_a:'axis'}}:LandOrders.candidates(start,v)[0].order)
  }
  assert.equal(view(start).support.phase,'air')
  const opening=start.save()
  function play(flights,order,expected){
    const g=Game.load(opening)
    try{
      for(const flight of flights){
        issue(g,'axis',{campaign:'sector.C4807'})
        assert.match(view(g).support.commands.find(x=>x.id===flight).title,/12× Ju\. 88D/)
        issue(g,'axis',{campaign:flight})
      }
      issue(g,'axis',{campaign:'end'})
      issue(g,'cw',{campaign:'aa.plan'})
      issue(g,'cw',{campaign:'aa.site.C4807'})
      // Snapshot this historical menu. Revisit when individual priorities ship.
      assert.deepEqual(view(g).support.commands.map(x=>x.id),[
        'aa.back','aa.order.bomber','aa.order.low','aa.order.fighter',
        'aa.order.only-bomber','aa.order.only-low','aa.order.only-fighter',
        ...Array.from({length:27},(_,n)=>'aa.split.'+n)
      ])
      issue(g,'cw',{campaign:'aa.'+order})
      const before=ammo(g)
      const events=issue(g,'cw',{campaign:'end'})
      const shots=events.map(e=>e.campaign).filter(x=>x?.includes(' AA vs '))
      assert.deepEqual(shots.map(line=>line.split(' · ')[1]),expected.map(key=>'26 AA vs Axis '+key))
      assert.equal(before-ammo(g),40*expected.length)
      return shots.map(line=>line.split(' · ')[2])
    }finally{g.free()}
  }
  // Hold both squadrons, target, timing and defensive orders fixed.
  const normal=play([port,mine],'order.only-bomber',['port','mine'])
  const reversed=play([mine,port],'order.only-bomber',['mine','port'])
  assert.deepEqual(normal,reversed)
  assert.deepEqual(normal,['2 down, 3 aborted (§46.3)','1 down, 1 aborted (§46.3)'])
  play([port,mine],'order.bomber',['port','mine'])
  play([port,mine],'split.0',['port'])
  play([mine,port],'split.0',['mine'])
  play([port,'A16.port.day.C4807'],'order.only-bomber',['port'])
  play([port,mine],'order.only-low',[])
})
