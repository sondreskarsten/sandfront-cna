// Build a real, reproducible GT1 decision and both GT5 bookings for Chrome.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {Game,LandOrders} from '../land-runtime.mjs'
import {view,issue} from '../tests/video-tools.mjs'

const dir=process.argv[2]
mkdirSync(dir,{recursive:true})
const save=(g,name)=>writeFileSync(join(dir,name+'.json'),g.save())
const g=Game.combinedGame('campaign-game',7n)
try{
  LandOrders.deploy(g)
  for(let i=0;i<60;i++){
    const v=view(g)
    if(v.to_act==='cw'&&v.support?.phase==='production')break
    issue(g,v.to_act,LandOrders.candidates(g,v)[0].order)
  }
  assert.deepEqual(g.state.production.cw.roll,{draws:[4,20,0],infantry:0,due:5})
  assert.equal(LandOrders.choose(g,view(g)),'campaign-end')
  save(g,'start')
  for(const id of ['stages','stage-light-1','swap-medium-3-1']){
    const command=view(g).support.commands.find(c=>c.id===id)
    assert.ok(command,id)
    if(id!=='stages')assert.equal(command.hex,'E1730')
    issue(g,'cw',{campaign:id})
    if(id==='stage-light-1')save(g,'selected')
  }
  for(const reset of [false,true]){
    const copy=Game.load(g.save())
    try{
      if(reset)issue(copy,'cw',{campaign:'stages-reset'})
      issue(copy,'cw',{campaign:'back'})
      assert.equal(LandOrders.choose(copy,view(copy)),'campaign-end')
      issue(copy,'cw',{campaign:'end'})
      const lots=copy.state.production.cw.incoming.filter(x=>x.due===5)
      const totals=id=>[1,2,3].map(s=>lots.filter(x=>x.stage===s&&x.id===id).reduce((n,x)=>n+x.n,0))
      assert.deepEqual(totals('light'),reset?[2,1,1]:[1,1,2])
      assert.deepEqual(totals('medium'),reset?[6,7,7]:[7,7,6])
      save(copy,reset?'restored':'exchanged')
    }finally{copy.free()}
  }
}finally{g.free()}
