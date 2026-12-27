import {test} from 'node:test'
import assert from 'node:assert/strict'
import {campaign,issue,reopen,view} from './video-tools.mjs'

test('§4.45 | starting the Cairo refit records the guns once before any conversion',t=>{
  // Put 2 RHA in Cairo for the opening Commonwealth replacement window.
  const saved=JSON.parse(campaign(t,'operation-crusader').save())
  const id='unit:cw:2-rha', order={campaign:'refit-'+id}
  saved.pieces[id].location={hex:'E1730'}
  saved.clock.phase='organisation'
  saved.sandfront.queue=[{phase:'replacement',side:'cw',turn:57,stage:3,started:true,lastSide:true}]
  // An unrelated earmarking decision keeps this window open after the refit.
  const pool=saved.sandfront.production.cw
  pool.serial=1
  pool.stocks=[{uid:1,id:'cwInf',n:5,hex:'E1730',ready:1}]
  const g=reopen(t,JSON.stringify(saved))
  const offered=game=>view(game).support.commands.some(x=>x.id===order.campaign)
  assert.ok(offered(g))
  issue(g,'cw',order)
  for(const game of [g,reopen(t,g.save())]){
    const before=game.save(), state=JSON.parse(before)
    assert.deepEqual(state.sheet_notes?.refits?.[id],{since:171,guns:6})
    assert.deepEqual(state.pieces[id].weapons,saved.pieces[id].weapons)
    assert.equal(view(game).to_act,'cw')
    assert.equal(view(game).support.phase,'replacement')
    assert.ok(!offered(game))
    const duplicate=JSON.parse(game.apply('cw',JSON.stringify(order)))
    assert.equal(duplicate.illegal?.case,'48.0')
    assert.ok(game.save()===before,'Rejected refit changed the save')
  }
})
