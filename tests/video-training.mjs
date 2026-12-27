import {test} from 'node:test'
import assert from 'node:assert/strict'
import {LandOrders} from '../land-runtime.mjs'
import {campaign,issue,roundTrip,view} from './video-tools.mjs'
const P=globalThis.SandProduction

test('3:13:31–3:15:39 | sixth Australian Division needs 24 quiet stages to climb from −3 to +1',t=>{
  const g=campaign(t,'campaign-game',7n)
  for(let n=0;n<45&&g.current?.phase!=='training';n++){
    const v=view(g)
    issue(g,v.to_act,LandOrders.candidates(g,v)[0].order)
  }
  assert.equal(g.current.phase,'training')
  const id='unit:cw:2-3-aus'
  const records=g.board.pieces
  const trainee=structuredClone(records[id])
  assert.equal(records[trainee.parent].parent,'unit:cw:6-aus-hq')
  assert.deepEqual([trainee.morale,trainee.max_morale,trainee.location.hex],[-3,1,'E1730'])
  issue(g,'cw',{campaign:'study-'+id})
  const teacher=g.state.training.roster[id].teacher
  assert.ok(teacher)
  roundTrip(g)

  // Continue in a controlled school with no intervening moves, withdrawals or
  // battles. Each morale effect is applied back to the same deployed battalion.
  const instructor=structuredClone(records[teacher])
  const effects=[]
  const c={turn:1,stage:1,group:1,side:'cw',scenario:'campaign-game',
    phase:'training',training:{},emit:()=>{},effect:e=>effects.push(e),
    view:{pieces:{[id]:trainee,[teacher]:instructor}}}
  const school=()=>P.trainingOptions(c).some(x=>x.id==='study-'+id)
  const unitType=instructor.unit_type
  instructor.unit_type='Tank Bn-Eq'
  assert.ok(!school())
  instructor.unit_type=unitType
  const gains=[]
  for(let stage=1;stage<=24;stage++){
    c.turn=1+Math.floor((stage-1)/3)
    c.stage=1+(stage-1)%3
    assert.ok(school())
    P.trainingAct(c,'study-'+id)
    assert.ok(!school())
    effects.length=0
    P.closeStage(c)
    P.closeStage(c)
    for(const e of effects){
      assert.equal(e.piece,id)
      if(e.kind==='morale'){
        trainee.morale+=e.amount
        gains.push([stage,c.turn,trainee.morale])
      }else{
        assert.equal(e.kind,'release-training')
        assert.equal(stage,24)
        trainee.status=null
      }
    }
    assert.equal(trainee.morale,-3+Math.floor(stage/6))
    assert.ok(P.validateTraining(structuredClone(c.training)))
  }
  assert.deepEqual(gains,[[6,2,-2],[12,4,-1],[18,6,0],[24,8,1]])
  assert.ok(!school())
  assert.equal(c.turn*10,80)
})
