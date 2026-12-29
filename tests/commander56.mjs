import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {Game,LandOrders} from '../land-runtime.mjs'
import {rank} from '../audit/2026-12-28-contact55/approach.mjs'

// Query-spy tests vary a minimal acting-side view. They exercise which
// groups get quoted without inventing a single route or confirmed move.
function search(v,excess=false){
  const checks=[]
  const game={
    reachable(side,raw,kind){
      checks.push([kind,...JSON.parse(raw)])
      return '{"ok":[]}'
    },
    preview(side,raw){
      if(excess&&raw==='"end-segment"')return '{"illegal":{"reason":"C3926 overstacked"}}'
      return '{"ok":[]}'
    }
  }
  LandOrders.candidates(game,v)
  return checks
}
function position(side='axis'){
  const head={id:'head',kind:'hq',side,location:{hex:'C3926'},toe:1,unit_type:'Headquarters'}
  const child={id:'child',kind:'combat',side,location:{hex:'C3926'},toe:3,unit_type:'Tank Bn-Eq',attached_to:'head'}
  const foe={id:'foe',kind:'combat',side:side==='axis'?'cw':'axis',location:{hex:'C4018'},toe:4,unit_type:'Infantry Bn-Eq'}
  return {to_act:side,scenario:'campaign-game',combined:true,clock:{game_turn:30,half:'A',stage:2,
    phase:'movement-combat',segment:'movement'},pieces:{head,child,foe},
    field:{markers:[],pins:[],units:{head:{dry:0,fuel:5,ammo:1},child:{dry:1,fuel:7,ammo:1}}},
    modules:{},moved:[],continuing:[],cycle:0}
}
const ordinary=[['move','head']]
for(const side of ['axis','cw'])test('§52.5 local formations and foot movement '+side,()=>{
  const base=position(side)
  assert.deepEqual(search(base),[])
  for(const type of ['Infantry Bn-Eq','Engineer Battalion','Construction company','',undefined]){
    const v=position(side)
    v.pieces.child.unit_type=type
    assert.deepEqual(search(v),ordinary,type)
    v.pieces.child.motorised=1
    assert.deepEqual(search({...v}),[])
  }
  const wet=position(side)
  wet.field.units.child.dry=0
  wet.field.units.child.short=8
  wet.field.pins=['child']
  assert.deepEqual(search(wet),ordinary)
  wet.field.units.head.dry=1
  assert.deepEqual(search({...wet}),[])
  const mixed=position(side)
  mixed.pieces.branch={...mixed.pieces.head,id:'branch',attached_to:'head'}
  mixed.pieces.foot={...mixed.pieces.child,id:'foot',unit_type:'Infantry Bn-Eq'}
  mixed.pieces.child.attached_to='branch'
  mixed.field.units.branch={dry:0}
  mixed.field.units.foot={dry:1}
  assert.deepEqual(search(mixed),[])
  mixed.pieces.child.location={hex:'C3925'}
  assert.deepEqual(search({...mixed}),ordinary,'only the co-located group follows')
  const separate=position(side)
  separate.pieces.reserve={...separate.pieces.child,id:'reserve',attached_to:null}
  separate.field.units.reserve={dry:0,fuel:2,ammo:2}
  assert.deepEqual(search(separate),[['move','reserve']],'do not suppress another group from the same hex')
  const missing=position(side)
  delete missing.field.units.child
  assert.deepEqual(search(missing),ordinary)
})

test('preserve mandatory, pending, paused and other movement searches',()=>{
  for(const patch of [{combined:false},{paused:{}},{withdrawals_due:{head:true}},{withdrawals_due:{child:true}}])
    assert.deepEqual(search({...position(),...patch}),ordinary)
  assert.deepEqual(search(position(),true),ordinary)
  const rail=position()
  rail.clock.phase='rail'
  assert.deepEqual(search(rail),[['rail','head']])
  const reaction=position()
  reaction.pending={reaction:{eligible:['head']}}
  assert.deepEqual(search(reaction),[['react','head']])
  const retreat=position()
  retreat.pending={'retreat-before-assault':{}}
  retreat.pieces.foe.location.hex='C3925'
  assert.deepEqual(search(retreat),[['retreat-before-assault','head']])
  const forced=position()
  forced.pending={'forced-retreat':{pieces:['head'],hexes:1,reason:'retreat'}}
  assert.deepEqual(search(forced),[['forced-retreat','head']])
})

// The archived saves are not redistributed. These additional checks
// ask the engine about all the original leaders before taking any new
// action. The guards vary copies of the current side's report only.
const folder=process.env.SANDFRONT_COMMANDER_SAVES
const read=y=>readFileSync(join(folder,'checkpoint'+y,'stall-axis.json'),'utf8')
if(folder)for(const y of [20,30])test('native first stalled decision, GT'+y,()=>{
  const g=Game.load(read(y))
  try{
    const ordinary=JSON.parse(readFileSync(new URL('../audit/2026-12-29-commander56/commands.json',
      import.meta.url),'utf8'))[y]
    for(const before of ordinary){
      const v=g.presentation(),saved=g.save()
      for(const id of before.blocked){
        const res=JSON.parse(g.reachable(v.to_act,JSON.stringify([id]),'move'))
        assert.equal(res.ok?.length,0,id)
      }
      const {first:chosen,queries}=rank(g,v)
      assert.ok(!queries.some(q=>before.blocked.includes(q.ids[0])))
      assert.equal(chosen.id,before.choice)
      assert.ok(g.save()===saved)
      assert.ok(JSON.parse(g.apply(v.to_act,JSON.stringify(chosen.order))).ok)
    }
  }finally{g.free()}
})
