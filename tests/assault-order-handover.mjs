// Node 24. The two solo openings follow the same first suggested orders.
// No clock, piece, assignment or random-stream edits. Pass ASSAULT_SAVES
// an empty directory to export the most useful native UI examples.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {Game,LandBatch,LandOrders} from '../land-runtime.mjs'
import {issue,view} from './video-tools.mjs'

const assault=target=>({assault:{target}})
const exits=['pass','end-segment']
const preview=(g,side,order)=>JSON.parse(g.preview(side,JSON.stringify(order)))
function sample(name,g){
  const dir=process.env.ASSAULT_SAVES
  if(!dir)return
  mkdirSync(dir,{recursive:true})
  writeFileSync(join(dir,name+'.json'),g.save(),{flag:'wx'})
}
function trial(g,read){
  const copy=g.fork()
  try{return read(copy)}finally{copy.free()}
}
function refuse(g,side,order,rule){
  const saved=g.save()
  for(const method of ['preview','apply']){
    assert.equal(JSON.parse(g[method](side,JSON.stringify(order))).illegal?.case,rule)
    assert.ok(g.save()===saved,'A refused '+rule+' order changed the position')
  }
}
function finish(g,side){
  // Both buttons invoke end_close_assault_step. Compare every event and
  // the complete serialized game apart from the literal order in its log.
  const [passed,ended]=exits.map(order=>trial(g,q=>{
    const events=issue(q,side,order),state=JSON.parse(q.save())
    delete state.log
    return {events,state:JSON.stringify(state),segment:view(q).clock.segment}
  }))
  assert.deepEqual(passed.events,ended.events)
  assert.ok(passed.state===ended.state)
  assert.equal(passed.segment,'reserve-release')
}

// Branch at the first actual sealed assignment. Four anti-armour points
// against unarmoured C3320 free at most two. Compare a battalion already
// committed there against no initial close assault at all.
function releases(g){
  const before=g.save(),target='C3320',piece='unit:it:iim-tank-bn'
  const release=points=>({'release-anti-armour':{piece,target,points}})
  const assign=assignments=>({'assign-forces':{assignments}})
  const camel={piece:'unit:it:1-sahariano-camel-bn',close_assault:[{target,points:5}]}
  const anti={piece,anti_armour:[{target,points:4}]}
  for(const committed of [true,false])trial(g,q=>{
    const attack=assign(committed?[anti,camel]:[anti]),defend=assign([])
    assert.equal(preview(q,'axis',attack).hidden,'sealed')
    issue(q,'axis',attack)
    const other=view(q)
    assert.equal(other.to_act,'cw')
    assert.ok(!other.combat.assignments?.axis)
    assert.equal(preview(q,'cw',defend).hidden,'sealed')
    issue(q,'cw',defend)
    const v=view(q)
    assert.equal(v.clock.segment,'close-assault')
    assert.deepEqual(v.assaults_to_resolve,committed?[target]:[])
    assert.deepEqual(v.anti_armour_releases,[{piece,points:2,target}])
    sample(committed?'release-with-target':'release-without-target',q)
    refuse(q,'axis',release(3),'14.23')
    if(committed){
      for(const exit of exits)refuse(q,'axis',exit,'15.2x')
      trial(q,r=>issue(r,'axis',assault(target)))
    }else{
      refuse(q,'axis',assault(target),'15.2x')
      finish(q,'axis')
    }
    for(const points of [1,2])trial(q,r=>{
      const freed=issue(r,'axis',release(points))
      assert.equal(freed[0]['anti-armour-released'].points,points)
      const now=view(r)
      assert.deepEqual(now.assaults_to_resolve,[target])
      assert.deepEqual(now.anti_armour_releases,points===2?[]:[{piece,points:1,target}])
      const unit=now.combat.assignments.axis.find(x=>x.piece===piece)
      assert.equal(unit.anti_armour[0].points,4-points)
      assert.deepEqual(unit.close_assault,[{points,target}])
      refuse(r,'axis','pass','15.2x')
      issue(r,'axis',assault(target))
      assert.ok(view(r).pending?.losses)
    })
  })
  assert.ok(g.save()===before)
}

// Prove other land orders really work. A raid in the recommendations
// or a placement marker on screen is insufficient evidence by itself.
function alternatives(g,v){
  const side=v.to_act
  const raid={raid:v.raids[0].id}
  assert.equal(preview(g,side,raid).hidden,'dice')
  trial(g,q=>issue(q,side,raid))
  const piece=side==='axis'?'unit:it:201st-artillery-regt':'unit:cw:8-med'
  const weapons=[v.pieces[piece].weapons.at(-1).weapon]
  trial(g,q=>{
    issue(q,side,{'set-loss-order':{piece,weapons}})
    assert.deepEqual(view(q).pieces[piece].loss_order,weapons)
  })
  const fresh=Object.keys(v.fresh_prisoners?.[side]??{})
  assert.ok(!v.fresh_wrecks?.[side]&&!v.fresh_tanks?.[side])
  for(const from of fresh)trial(g,q=>{
    const to=from[0]+String(Number(from.slice(1))+1).padStart(4,'0')
    const events=issue(q,side,{'march-prisoners':{from,path:[to],points:1}})
    assert.ok(events.some(e=>e['prisoners-marched']?.points===1))
  })
  return fresh.length
}

function single(g,v,target){
  const side=v.to_act,order=assault(target)
  const expected=preview(g,side,order)
  assert.ok(expected.ok||expected.hidden==='dice')
  return trial(g,q=>{
    const events=issue(q,side,order)
    let next=view(q),losses=0
    const first=Object.keys(next.pending??{})[0]??next.clock.segment
    // Default answers on this fork only measure any subsequent handoff.
    while(next.pending?.losses){
      assert.ok(++losses<=10)
      events.push(...issue(q,next.to_act,'pass'))
      next=view(q)
    }
    assert.ok(!events.some(e=>e['reaction-offered']))
    assert.ok(!next.pending?.reaction)
    const last=Object.keys(next.pending??{})[0]??next.clock.segment
    return [side,v.clock.stage,target,expected.hidden??'ok',first,losses,last]
  })
}

test('Close assault handovers in both Graziani solo openings, including optional releases',t=>{
  const start=Game.combinedWithReadings('grazianis-offensive',7n,true,{F118:false,F122:false,F136:false})
  const setup=LandBatch.deploy(start)
  start.free()
  const game=Game.load(setup.save)
  t.after(()=>game.free())
  const counts={axis:[0,0,0],cw:[0,0,0]},singles=[]
  let checked=false,fresh=0,reactions=0
  for(let ply=0;ply<800;ply++){
    const v=view(game),side=v.to_act
    if(v.clock.game_turn!==1)break
    if(!checked&&v.pending?.sealed?.step==='assign-forces'&&side==='axis'){
      releases(game)
      checked=true
    }
    if(v.pending?.reaction){
      assert.equal(v.clock.segment,'movement')
      reactions++
    }
    const choice=LandOrders.candidates(game,v)[0].order
    if(!v.pending&&!v.support&&v.clock.segment==='close-assault'){
      const saved=game.save(),targets=v.assaults_to_resolve
      counts[side][Math.min(targets.length,2)]++
      assert.deepEqual(v.anti_armour_releases,[])
      fresh+=alternatives(game,v)
      if(targets.length){
        assert.deepEqual(choice,assault(targets[0]))
        for(const exit of exits)refuse(game,side,exit,'15.2x')
        if(targets.length===1){
          singles.push(single(game,v,targets[0]))
          sample(side+'-single-'+v.clock.stage,game)
        }else{
          // A real alternate target can go first. Never force array order.
          trial(game,q=>issue(q,side,assault(targets.at(-1))))
          if(side==='axis'&&v.clock.stage===1&&targets.length===3){
            sample('axis-multiple',game)
            trial(game,q=>{
              issue(q,side,choice)
              refuse(q,side,choice,'15.21')
            })
          }
        }
      }else{
        assert.equal(choice,'pass')
        finish(game,side)
        if(side==='axis'&&v.clock.stage===1)sample('axis-finish',game)
      }
      assert.ok(game.save()===saved,'Investigation changed the continuing campaign')
    }
    const result=JSON.parse(game.apply(side,JSON.stringify(choice)))
    assert.ok(result.ok,JSON.stringify(result.illegal))
  }
  assert.equal(view(game).clock.game_turn,2)
  assert.ok(checked)
  assert.equal(reactions,15)
  assert.equal(fresh,6)
  // For each side, zero targets, exactly one, then multiple.
  assert.deepEqual(counts,{axis:[3,3,5],cw:[3,3,3]})
  assert.deepEqual(singles,[
    ['axis',1,'C3922','ok','losses',5,'forced-retreat'],
    ['cw',1,'C4021','ok','losses',2,'close-assault'],
    ['axis',2,'C3922','ok','losses',2,'close-assault'],
    ['cw',2,'C4021','ok','forced-retreat',0,'forced-retreat'],
    ['axis',3,'C3921','dice','forced-retreat',0,'forced-retreat'],
    ['cw',3,'C3821','dice','close-assault',0,'close-assault']
  ])
})
