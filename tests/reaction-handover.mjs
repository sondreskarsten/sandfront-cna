// Node 24. REACTION_SAVES optionally points to an empty directory for the
// first real example of each handover. No positions or orders are edited.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {Game,LandBatch,LandOrders} from '../land-runtime.mjs'
import {emptyReaction} from '../land/src/empty-reaction.ts'
import {issue,view} from './video-tools.mjs'

const captures=process.env.REACTION_SAVES
function exportCase(name,save){
  if(!captures)return
  mkdirSync(captures,{recursive:true})
  writeFileSync(join(captures,name+'.json'),save,{flag:'wx'})
}

function inspect(g,v){
  const side=v.to_act,units=v.pending.reaction.eligible
  const seats=side==='axis'?{axis:'human',cw:'bot'}:{axis:'bot',cw:'human'}
  const before=g.save()
  const answer=emptyReaction({game:g},v,seats)
  assert.ok(g.save()===before,'A query consumed the pending response')
  const paths=units.length===1?JSON.parse(g.reachable(side,JSON.stringify(units),'react')).ok:null
  const kind=units.length>1?'multiple':paths.length?'available':'empty'
  const manual=Game.load(before)
  try{
    if(kind==='empty'){
      assert.deepEqual([v.clock.stage,side,...units],[3,'cw','unit:cw:3-rha'])
      assert.equal(answer,'pass')
      assert.equal(emptyReaction({game:g},v,seats,()=>false),null)
      assert.equal(emptyReaction({game:g},v,{axis:'human',cw:'human'}),null)
      assert.equal(emptyReaction({game:manual},view(manual),seats),answer)
      assert.deepEqual(issue(manual,side,'pass'),[])
      assert.equal(view(manual).pending,null)
      // All six first steps are refused. Even a route back to the origin
      // would have to start with one of them. This is evidence for the
      // example only. The helper never guesses routes or reads refusals.
      assert.equal(v.pieces[units[0]].location.hex,'C3921')
      for(const to of ['C3820','C3821','C3920','C3922','C4020','C4021']){
        const order=JSON.stringify({react:{pieces:units,path:[to]}})
        assert.ok(JSON.parse(g.preview(side,order)).illegal,to)
      }
      assert.ok(g.save()===before)
      return {kind,answer,expected:manual.save()}
    }
    assert.equal(answer,null)
    if(kind==='available'){
      const events=issue(manual,side,{react:{pieces:units,path:paths[0].path}})
      assert.ok(events.some(e=>e.moved?.pieces.includes(units[0])))
    }
    return {kind}
  }finally{manual.free()}
}

test('Solo play declines only the two 3 RHA reactions with no legal move',t=>{
  const start=Game.combinedWithReadings('grazianis-offensive',7n,true,{F118:false,F122:false,F136:false})
  const deployment=LandBatch.deploy(start)
  start.free()
  const game=Game.load(deployment.save)
  t.after(()=>game.free())
  const counts={}
  for(let ply=0;ply<800;ply++){
    const v=view(game)
    if(v.clock.game_turn!==1)break
    const sample=v.pending?.reaction?inspect(game,v):null
    if(sample){
      const name=v.to_act+'-'+sample.kind
      if(!counts[name])exportCase(name,game.save())
      counts[name]=(counts[name]??0)+1
    }
    const order=sample?.answer??LandOrders.candidates(game,v)[0].order
    const result=JSON.parse(game.apply(v.to_act,JSON.stringify(order)))
    assert.ok(result.ok,JSON.stringify(result.illegal))
    if(sample?.expected)assert.ok(game.save()===sample.expected,'Automatic pass diverged from manual play')
  }
  assert.equal(view(game).clock.game_turn,2)
  assert.deepEqual(counts,{
    'cw-multiple':2,'cw-available':1,'cw-empty':2,'axis-multiple':8,'axis-available':2
  })
})
