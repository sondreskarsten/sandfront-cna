// Node 24. Set LAND_ASSAULT_SAVES to an empty directory for the offline Chrome test.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {Game,LandOrders} from '../land-runtime.mjs'
import {localCommand,pendingPlacement} from '../land/src/local-command.ts'
import {quietAssaultEnd} from '../land/src/completed-assault.ts'
import {view,issue} from './video-tools.mjs'

const reserve='unit:it:1-saharan-libyan-bn'
const release={'release-reserve':{pieces:[reserve]}}
const pass=(g,v=view(g),settings=localCommand(v.to_act))=>quietAssaultEnd({game:g},v,settings)
function capture(name,g){
  const dir=process.env.LAND_ASSAULT_SAVES
  if(!dir)return
  mkdirSync(dir,{recursive:true})
  writeFileSync(join(dir,name+'.json'),g.save(),{flag:'wx'})
}

function priority(v){
  const p=Object.values(v.pieces).find(p=>p.side===v.to_act&&p.location?.hex&&p.weapons?.length)
  return {'set-loss-order':{piece:p.id,weapons:[p.weapons[0].weapon]}}
}

// A legal pass with a single phase event still forfeits this §14.23 choice.
function releaseOnly(g){
  const q=g.fork(),piece='unit:it:1st-libyan-anti-tank-coy',target='C3721'
  try{
    issue(q,'axis',{'assign-forces':{assignments:[{piece,anti_armour:[{target,points:2}]}]}})
    issue(q,'cw',{'assign-forces':{assignments:[]}})
    const v=view(q)
    assert.deepEqual(v.assaults_to_resolve,[])
    assert.deepEqual(v.anti_armour_releases,[{piece,target,points:1}])
    assert.equal(JSON.parse(q.preview('axis','"pass"')).ok[0]['phase-started'].clock.segment,'reserve-release')
    assert.equal(pass(q),null)
    assert.equal(pass(q,{...v,anti_armour_releases:[]}),null)
    capture('release',q)
    issue(q,'axis',{'release-anti-armour':{piece,target,points:1}})
    assert.deepEqual(view(q).assaults_to_resolve,[target])
  }finally{q.free()}
}

function forcedRetreat(g){
  const q=g.fork()
  try{
    // A real standing order closes the placement window. Now §10.3 alone
    // must stop automation even though the target and release lists are empty.
    issue(q,'cw',priority(view(q)))
    const v=view(q)
    assert.equal(pendingPlacement(v),false)
    assert.deepEqual([v.assaults_to_resolve,v.anti_armour_releases],[[],[]])
    assert.equal(pass(q),null)
    capture('retreat',q)
    const [event]=issue(q,'cw','pass')
    assert.equal(event['retreat-ordered'].reason,'must-attack')
    assert.ok(view(q).pending['forced-retreat'])
    assert.equal(pass(q),null)
  }finally{q.free()}
}

function guards(g,v){
  const side=v.to_act,other=side==='cw'?'axis':'cw',settings=localCommand(side)
  for(const change of [{privacy:true},{paused:true},{finishAssaults:false},{finishAssaults:undefined},
    ...['human','model'].map(s=>({seats:{[side]:'human',[other]:s}})),localCommand(other),
    localCommand(side,true),localCommand()])assert.equal(pass(g,v,{...settings,...change}),null)
  for(const change of [{modules:{}},{combined:false},{combined:true},{raids:[]},{field:{}},
    {hidden:true},{masked:true},{pending:{reaction:{}}},{paused:{}},{support:{}},{over:{}},
    {assaults_to_resolve:undefined},{anti_armour_releases:undefined},{voluntary_options:{}},
    {surrender_options:{}},{rommel_return_options:['u']},{raider_formings:[{}]},
    ...['fresh_prisoners','fresh_wrecks','fresh_tanks'].map(key=>({[key]:{[side]:{C0716:1}}}))])
    assert.equal(pass(g,{...v,...change}),null,JSON.stringify(change))
  let checks=0
  assert.equal(quietAssaultEnd({game:g},v,settings,()=>++checks===1),null)
  for(const change of [{to_act:other},{pending:{losses:{}}},{combined:true},{raids:[]},
    {pieces:{}},{moved:['changed']},{combat:{pending:true}},{hidden:true},{spot_chances:{u:'C0716'}}]){
    let freed=false
    const wrapped={preview:g.preview.bind(g),fork(){
      const probe=g.fork()
      let after=false
      return {
        apply(...args){after=true;return probe.apply(...args)},
        view(){return after?JSON.stringify({...view(probe),...change}):probe.view()},
        free(){probe.free();freed=true}
      }
    }}
    assert.equal(pass(wrapped,v),null,JSON.stringify(change))
    assert.ok(freed)
  }
}

function compare(g,withReserve=false){
  const saved=g.save(),manual=Game.load(saved),automatic=g.fork(),v=view(g),side=v.to_act
  try{
    const answer=pass(g,v)
    assert.equal(answer,'pass')
    assert.equal(pass(manual),answer)
    assert.deepEqual(issue(automatic,side,answer),issue(manual,side,'pass'))
    assert.ok(automatic.save()===manual.save()&&automatic.view()===manual.view())
    const after=view(automatic)
    assert.equal(after.to_act,side)
    assert.deepEqual(after.clock,{...v.clock,segment:'reserve-release'})
    assert.equal(pass(automatic),null)
    // Previously unavailable surrender choices, movement and finishing G
    // are all still live, even though only two of them are recommended.
    const [hex,[to]]=Object.entries(after.surrender_options)[0]
    for(const order of ['pass','end-segment',{surrender:{hex,to,destroy:false}},...(withReserve?[release]:[])]){
      const q=automatic.fork()
      try{
        issue(q,side,order)
        if(order==='end-segment')assert.equal(view(q).clock.segment,'movement')
        if(order===release)assert.ok(!view(q).pieces[reserve].reserve)
      }finally{q.free()}
    }
    const early=g.fork()
    try{
      const order=priority(v)
      assert.deepEqual(issue(early,side,order),issue(automatic,side,order))
      issue(early,side,'pass')
      const states=[early,automatic].map(q=>{
        const state=JSON.parse(q.save())
        delete state.log
        return JSON.stringify(state)
      })
      assert.ok(states[0]===states[1],'Priority timing changed more than order history')
    }finally{early.free()}
    assert.ok(g.save()===saved,'A probe touched the live game')
  }finally{manual.free();automatic.free()}
}

test('Land solo passes only completed assaults and retains the same commander’s choices',t=>{
  // Match the fresh Land entry point on builds with versioned supply movement.
  const scenario='grazianis-offensive'
  const g=Game.landWithSupplyFuel?.(scenario,53n) ?? Game.newGame(scenario,53n)
  let held
  t.after(()=>{held?.free();g.free()})
  LandOrders.deploy(g)
  issue(g,'axis',{'declare-initiative':{player_a:'axis'}})
  const accepted=[],placements=[],targets=[]
  let released=false,retreat=false,reserved=false
  for(let ply=1;ply<=230;ply++){
    const v=view(g),side=v.to_act
    if(v.clock.game_turn!==1)break
    if(!released&&v.pending?.sealed?.step==='assign-forces'){
      releaseOnly(g)
      released=true
    }
    // A separate legal branch holds a reserve at C0716. Replay the same
    // ensuing moves on both branches until the question of releasing it.
    if(!reserved&&!held&&v.clock.stage===3&&side==='axis'&&v.clock.phase==='reserve-designation'){
      held=g.fork()
      issue(held,side,{'designate-reserve':{pieces:[reserve]}})
    }
    const answer=pass(g,v)
    if(v.clock.segment!=='close-assault'||v.pending)assert.equal(answer,null)
    else if(v.assaults_to_resolve.length){
      assert.equal(answer,null)
      if(!targets.length)capture('targets',g)
      targets.push(ply)
    }else if(pendingPlacement(v)){
      assert.equal(answer,null)
      if(!placements.length)capture('placement',g)
      placements.push(ply)
      if(!retreat&&side==='cw'){forcedRetreat(g);retreat=true}
    }else if(answer){
      accepted.push([ply,side])
      guards(g,v)
      compare(g)
      capture(side,g)
      if(held){
        compare(held,true)
        capture('reserve',held)
        held.free();held=undefined;reserved=true
      }
    }
    const ordinary=LandOrders.candidates(g,v)[0].order
    if(answer)assert.equal(answer,ordinary)
    if(held)issue(held,side,ordinary)
    issue(g,side,ordinary)
  }
  t.diagnostic(JSON.stringify({accepted,placements,targets,retreat,released,reserved}))
  assert.deepEqual(accepted,[[134,'axis'],[160,'cw']])
  assert.deepEqual(placements,[29,52,78,99])
  assert.deepEqual(targets,[28,51,77,98,131,133,157])
  assert.equal(view(g).clock.game_turn,2)
  assert.ok(retreat&&released&&reserved)
})
