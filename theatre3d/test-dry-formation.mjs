// node theatre3d/test-dry-formation.mjs [new-crusader-save.json]
// Actual opening turns on both sides. Dry infantry can remain mobile.
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {Game,LandOrders} from '../land-runtime.mjs'
import {dryMarch} from '../land/src/mobile-formations.ts'
import {issue,view} from '../tests/video-tools.mjs'

const yes=()=>true
const never={reachable:async()=>assert.fail('unexpected movement check')}
for(const [scenario,side,want] of [
  ['operation-crusader','cw',['C4707','C4708']],
  ['the-last-chance','axis',['D2633','D3028','D3131']]
]){
  const g=Game.combinedWithOpening(scenario,7n,true,{})
  const reader={
    async reachable(s,ids,purpose){return JSON.parse(g.reachable(s,JSON.stringify(ids),purpose))},
    async preview(s,order){return JSON.parse(g.preview(s,JSON.stringify(order)))}
  }
  try{
    LandOrders.deploy(g)
    for(let n=0;n<240;n++){
      const v=view(g)
      if(!v.pending&&!v.support&&v.clock.segment==='movement')break
      issue(g,v.to_act,LandOrders.candidates(g,v)[0].order)
    }
    const v=view(g),before=g.save(),stacks=new Map(),covered=[]
    assert.equal(v.to_act,side)
    assert.equal(v.clock.segment,'movement')
    for(const p of Object.values(v.pieces)){
      if(p.side!==side||!['combat','hq'].includes(p.kind)||!p.location?.hex)continue
      const hex=p.location.hex
      if(!stacks.has(hex))stacks.set(hex,[])
      stacks.get(hex).push(p.id)
    }
    for(const [hex,ids] of stacks){
      const whole=await reader.reachable(side,ids,'move')
      if(whole.ok?.length){
        assert.equal(await dryMarch(never,v,ids,true,yes),null)
        continue
      }
      const help=await dryMarch(reader,v,ids,false,yes)
      if(!help)continue
      assert.deepEqual(whole.ok,[])
      assert.ok(v.field.units[help.id].dry>0)
      assert.equal(help.choices[0].hex,hex)
      assert.notEqual(help.id,help.choices[0].id)
      covered.push(hex)
    }
    assert.deepEqual(covered.sort(),want)
    if(side==='cw'){
      const ids=stacks.get('C4707'),tank='unit:cw:1-rtr',infantry='unit:cw:2-13-aus'
      const tip=await dryMarch(reader,v,ids,false,yes)
      assert.equal(tip.id,tank)
      assert.equal(tip.choices[0].id,infantry)
      assert.ok(v.field.units[infantry].dry>0)
      const order=pieces=>({move:{pieces,path:['C4607']}})
      const rejected=await reader.preview(side,order(ids))
      assert.equal(rejected.illegal.case,'52.5')
      assert.ok(rejected.illegal.reason.startsWith(tank+' '))
      const trial=g.fork()
      try{
        assert.equal(JSON.parse(trial.apply(side,JSON.stringify(order(ids)))).illegal.case,'52.5')
        issue(trial,side,order([infantry]))
        const after=view(trial)
        assert.equal(after.pieces[tank].location.hex,'C4707')
        assert.equal(after.pieces[infantry].location.hex,'C4607')
      }finally{trial.free()}

      for(const change of [{combined:false},{field:null},{pending:{}},{paused:{}},{to_act:'axis'},
          {field:{...v.field,units:{}}},{field:{...v.field,pins:ids}}])
        assert.equal(await dryMarch(never,{...v,...change},ids,false,yes),null)
      assert.equal(await dryMarch(never,v,ids,true,yes),null)
      assert.equal(await dryMarch(never,v,ids,false,()=>false),null)
      for(const invalid of [{hidden:'dice'},{ok:[]},{illegal:{case:'52.5',reason:'unknown'}},
          {illegal:{...rejected.illegal,case:'41.9'}}]){
        const masked={...reader,preview:(s,o)=>o.move.pieces.length>1?invalid:reader.preview(s,o)}
        assert.equal(await dryMarch(masked,v,ids,false,yes),null)
      }
      const pinned={...v,field:{...v.field,pins:[tank]}}
      assert.equal(await dryMarch(reader,pinned,ids,false,yes),null)
      if(process.argv[2])writeFileSync(process.argv[2],before,{flag:'wx'})
    }
    assert.ok(before===g.save(),'selection or preview modified the game')
    console.log('PASS',scenario,side,stacks.size,'stacks, verified alternatives at',covered.join(', '))
  }finally{g.free()}
}
