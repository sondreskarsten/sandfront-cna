// Node 24. Set PATROL_HANDOVER_SAVES to an empty folder for the Chrome test.
// Every branch uses native orders from a fresh Land deployment.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {Game,LandOrders} from '../land-runtime.mjs'
import {emptyFieldOrder,suggestedLosses} from '../land/src/local-command.ts'
import {view,issue,roundTrip} from './video-tools.mjs'

const scout='unit:it:1-sahariano-camel-bn'
const rifle='unit:cw:2-rflbde',rnf='unit:cw:1-rnf',rha='unit:cw:3-rha'
const tell=units=>({'describe-to-patrol':{units}})

function capture(name,g){
  const dir=process.env.PATROL_HANDOVER_SAVES
  if(!dir)return
  mkdirSync(dir,{recursive:true})
  writeFileSync(join(dir,name+'.json'),g.save(),{flag:'wx'})
}

// Neither side moves or fires. The untouched first patrol rolls 1, 4, 6.
function opening(t){
  const g=Game.landWithSupplyFuel('grazianis-offensive',2n)
  t.after(()=>g.free())
  LandOrders.deploy(g)
  issue(g,'axis',{'declare-initiative':{player_a:'axis'}})
  const orders={'gun-positions':{forward:[]},barrage:{fires:[]},'assign-forces':{assignments:[]}}
  for(let n=0;n<20;n++){
    const v=view(g),step=v.pending?.sealed?.step
    if(v.clock.phase==='patrol')break
    issue(g,v.to_act,step?{[step]:orders[step]}:v.clock.segment==='movement'?'end-segment':'pass')
  }
  const start=view(g)
  assert.deepEqual([start.clock.game_turn,start.clock.stage,start.clock.phase,start.to_act],[1,1,'patrol','axis'])
  const source=start.patrol_options.find(p=>p.piece===scout)
  assert.equal(source.points,2)
  for(const target of ['C3320','C3721'])assert.ok(source.targets.includes(target))
  capture('start',g)
  return g
}

function manual(v,kind){
  assert.equal(v.to_act,'cw')
  assert.ok(v.pending[kind])
  assert.equal(emptyFieldOrder(v,null),null)
  assert.equal(suggestedLosses(v),null)
}

function settled(g,events,name,unit,points){
  const result=events.find(e=>e.patrolled).patrolled
  assert.deepEqual([result.survival_die,result.recon_die,result.objective_die,result.objective_killed],[1,4,6,1])
  const v=view(g)
  assert.equal(v.pending,null)
  assert.equal(v.to_act,'axis')
  assert.equal(v.pieces[unit].toe,points)
  roundTrip(g)
  capture(name+'-done',g)
  return result
}

test('The engine settles single patrol victims and skips empty reports without choosing what to disclose',t=>{
  const start=opening(t)
  for(const name of ['single','excluded','multi']){
    const g=start.fork()
    try{
      const target=name==='multi'?'C3721':'C3320',exclude=name==='excluded'?[rifle]:undefined
      const patrol={patrol:{sources:[[scout,2]],target,exclude}}
      assert.deepEqual(JSON.parse(g.preview('axis',JSON.stringify(patrol))),{hidden:'dice'})
      const first=issue(g,'axis',patrol)
      if(name==='excluded'){
        // §16.53 removes the sole unit from the report, not from objective losses.
        const result=settled(g,first,name,rifle,5)
        assert.deepEqual(result.described??[],[])
        continue
      }
      const v=view(g),q=v.patrol_question
      manual(v,'patrol-report')
      capture(name+'-report',g)
      const n=name==='single'?1:2
      assert.deepEqual([q.least,q.most,q.units.length],[n,n,n])
      if(name==='single'){
        assert.deepEqual(q.units,[{piece:rifle,toe:6}])
        for(const toe of [4,6]){
          const alt=g.fork()
          try{
            const result=issue(alt,'cw',tell([{piece:rifle,toe}])).find(e=>e.patrolled).patrolled
            assert.equal(result.described[0].toe,toe)
            assert.equal(view(alt).pending,null)
          }finally{alt.free()}
        }
        assert.equal(JSON.parse(g.apply('cw',JSON.stringify(tell([{piece:rifle,toe:9}])))).illegal.case,'16.51')
        const result=settled(g,issue(g,'cw',tell([{piece:rifle,toe:8}])),name,rifle,5)
        assert.equal(result.described[0].toe,8)
      }else{
        issue(g,'cw',tell(q.units))
        const loss=view(g)
        manual(loss,'patrol-loss')
        assert.deepEqual(loss.pending['patrol-loss'].pieces,[rnf,rha])
        capture('multi-loss',g)
        const alternative=g.fork()
        try{
          issue(alternative,'cw',{'take-patrol-loss':{piece:rnf}})
          assert.equal(view(alternative).pieces[rnf].toe,2)
          assert.equal(view(alternative).pieces[rha].toe,6)
        }finally{alternative.free()}
        settled(g,issue(g,'cw',{'take-patrol-loss':{piece:rha}}),name,rha,5)
        assert.equal(view(g).pieces[rnf].toe,3)
      }
    }finally{g.free()}
  }
})
