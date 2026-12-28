// Node 24, using the same combined bindings as the game. No private saves.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {Game,LandBatch,LandOrders} from '../land-runtime.mjs'
import {localCommand,pendingPlacement} from '../land/src/local-command.ts'
import {quietAssaultEnd} from '../land/src/completed-assault.ts'
import {view,issue} from './video-tools.mjs'

function capture(name,g) {
  const dir=process.env.COMPLETED_ASSAULT_SAVES
  if(!dir)return
  mkdirSync(dir,{recursive:true})
  writeFileSync(join(dir,name+'.json'),g.save(),{flag:'wx'})
}

function guards(g,v,settings) {
  const side=v.to_act
  const answer=(change={},config=settings)=>quietAssaultEnd({game:g},{...v,...change},config)
  for(const config of [localCommand(),localCommand(side,false),{...settings,paused:true},
    {...settings,privacy:true},{...settings,seats:{axis:'human',cw:'model'}},
    {...settings,seats:{axis:'human',cw:'human'}},{...settings,seats:{axis:'bot',cw:'bot'}}])
    assert.equal(answer({},config),null)
  const unit=Object.values(v.pieces).find(p=>p.side===side&&p.location?.hex&&p.weapons?.length)
  const {hex}=unit.location
  for(const change of [
    {combined:false},{over:{}},{support:{}},{masked:true},{pending:{reaction:{}}},
    {paused:{pieces:[unit.id]}},{player_a:null},{rommel_return_options:[unit.id]},
    {assaults_to_resolve:[hex]},{assaults_to_resolve:undefined},{anti_armour_releases:undefined},
    {anti_armour_releases:[{piece:unit.id,target:hex,points:1}]},{raids:undefined},
    {raids:[{id:'other',hex}]},{raids:[]},{fresh_prisoners:{[side]:{[hex]:1}}},
    {fresh_wrecks:{[side]:{[hex]:{gun:1}}}},{fresh_tanks:{[side]:{[hex]:{tank:1}}}},
    {clock:{...v.clock,segment:'reserve-release'}}
  ]) assert.equal(answer(change),null,JSON.stringify(change))
  const event={'phase-started':{clock:{...v.clock,segment:'reserve-release'}}}
  for(const result of [{ok:[]},{hidden:'dice'},{hidden:'sealed'},{illegal:{}},
    {ok:[event],hidden:'dice'},{ok:[event,{losses:{}}]},{ok:[{'forced-retreat':{}}]},
    {ok:[{'phase-started':{clock:{...event['phase-started'].clock,stage:3}}}]}]){
    let tried=false
    const game={preview:()=>JSON.stringify(result),fork:()=>{tried=true}}
    assert.equal(quietAssaultEnd({game},v,settings),null)
    assert.equal(tried,false)
  }
  let calls=0
  assert.equal(quietAssaultEnd({game:g},v,settings,()=>++calls===1),null)
  assert.equal(calls,2)

  // Even a genuine preview cannot excuse a changed demolition menu.
  let freed=false
  const game={preview:g.preview.bind(g),fork(){
    const probe=g.fork()
    let advanced=false
    return {
      apply(...args){advanced=true;return probe.apply(...args)},
      view(){const w=view(probe);if(advanced)w.raids.pop();return JSON.stringify(w)},
      free(){probe.free();freed=true}
    }
  }}
  assert.equal(quietAssaultEnd({game},v,settings),null)
  assert.ok(freed)
}

// The public C3320 fork in assault-order-handover.mjs. The last shot
// left no initial assault. The Axis can still start one by releasing a point.
function releaseOnly(g,config) {
  const q=g.fork(),target='C3320',piece='unit:it:iim-tank-bn'
  try{
    issue(q,'axis',{'assign-forces':{assignments:[{piece,anti_armour:[{target,points:4}]}]}})
    issue(q,'cw',{'assign-forces':{assignments:[]}})
    const v=view(q)
    assert.deepEqual(v.assaults_to_resolve,[])
    assert.deepEqual(v.anti_armour_releases,[{piece,target,points:2}])
    assert.equal(quietAssaultEnd({game:q},v,config),null)
    assert.equal(quietAssaultEnd({game:q},{...v,anti_armour_releases:[]},config),null)
    issue(q,'axis',{'release-anti-armour':{piece,target,points:1}})
    assert.deepEqual(view(q).assaults_to_resolve,[target])
  }finally{q.free()}
}

// Standing priorities and demolition are not exclusive to this segment.
// Try the same real order before vs after the transition. Compare all data
// except the two histories, which necessarily record a different sequence.
function compareOptions(g,after,v,stats) {
  const actor=v.to_act
  const p=Object.values(v.pieces).find(p=>p.side===actor&&p.location?.hex&&p.weapons?.length)
  const priority={'set-loss-order':{piece:p.id,weapons:[p.weapons[0].weapon]}}
  const alternatives=[priority,...v.raids.map(r=>({raid:r.id}))]
  for(const order of alternatives){
    const first=g.fork(),last=after.fork()
    try{
      const raw=JSON.stringify(order)
      const before=JSON.parse(first.apply(actor,raw))
      issue(first,actor,'pass')
      const later=JSON.parse(last.apply(actor,raw))
      assert.deepEqual(before,later)
      if(order.raid){
        if(before.illegal)stats.refused.push([order.raid,before.illegal])
        else stats.demolitions++
      }else assert.ok(before.ok)
      const saves=[first,last].map(q=>{
        const saved=JSON.parse(q.save())
        delete saved.log
        delete saved.sandfront.actions
        return JSON.stringify(saved)
      })
      assert.ok(saves[0]===saves[1],raw+' changed beyond order history')
    }finally{first.free();last.free()}
  }
}

test('Solo staff finish only resolved assaults that go straight to the same player’s reserves',t=>{
  const start=Game.combinedWithReadings('grazianis-offensive',7n,true,{F118:false,F122:false,F136:false})
  let deployed
  try{deployed=LandBatch.deploy(start)}finally{start.free()}
  assert.equal(deployed.count,38)
  const g=Game.load(deployed.save)
  t.after(()=>g.free())
  const accepted=[],held=[],stats={demolitions:0,refused:[]}
  let targets=0,reserves=0,ply=0,released=false
  for(;ply<800;ply++){
    const v=view(g)
    if(v.clock.game_turn!==1)break
    const side=v.to_act,config=localCommand(side,true)
    if(!released&&side==='axis'&&v.pending?.sealed?.step==='assign-forces'){
      releaseOnly(g,config)
      released=true
    }
    const closing=v.clock.segment==='close-assault'&&!v.pending&&!v.support
    const before=closing?g.save():null
    const answer=quietAssaultEnd({game:g},v,config)
    if(closing)assert.ok(g.save()===before,'A probe changed live state')
    if(!closing||v.assaults_to_resolve.length||pendingPlacement(v))assert.equal(answer,null)
    if(closing&&v.assaults_to_resolve.length){
      if(!targets)capture('targets',g)
      targets++
    }else if(closing&&pendingPlacement(v)){
      if(!held.length)capture('free-placement',g)
      held.push(ply+1)
    }
    const ordinary=LandOrders.candidates(g,v)[0].order
    if(answer){
      assert.equal(answer,ordinary)
      if(!accepted.length)guards(g,v,config)
      accepted.push(ply+1)
      capture(side+'-'+(ply+1),g)
      const manual=Game.load(before)
      try{
        assert.equal(quietAssaultEnd({game:manual},view(manual),config),'pass')
        const events=issue(manual,side,'pass')
        assert.deepEqual(events,[{'phase-started':{clock:{...v.clock,segment:'reserve-release'}}}])
        const next=view(manual)
        assert.equal(next.to_act,side)
        assert.deepEqual(next.raids,v.raids)
        assert.equal(quietAssaultEnd({game:manual},next,config),null)
        compareOptions(g,manual,v,stats)
        assert.ok(g.save()===before)
        assert.deepEqual(issue(g,side,answer),events)
        assert.ok(g.save()===manual.save(),'Automatic finish diverged from manual play')
      }finally{manual.free()}
    }else{
      if(v.clock.segment==='reserve-release'&&!v.pending&&!v.support){
        reserves++
        const more=g.fork()
        try{
          issue(more,side,'end-segment')
          assert.equal(view(more).clock.segment,'movement')
        }finally{more.free()}
      }
      const r=JSON.parse(g.apply(side,JSON.stringify(ordinary)))
      assert.ok(r.ok,JSON.stringify(r.illegal))
    }
  }
  t.diagnostic(JSON.stringify({ply,targets,held,accepted,reserves,...stats}))
  assert.equal(ply,304)
  assert.deepEqual([view(g).clock.game_turn,view(g).clock.stage],[2,1])
  assert.deepEqual(accepted,[172,265,296])
  assert.deepEqual(held,[76,113,208])
  assert.equal(targets,14)
  assert.ok(released)
  assert.equal(reserves,6)
  assert.equal(stats.demolitions+stats.refused.length,86)
})
