import {test} from 'node:test'
import assert from 'node:assert/strict'
import {LandOrders} from '../land-runtime.mjs'
import {campaign,issue,reopen,view} from './video-tools.mjs'

test('§19.63 | raising an eliminated HQ spends two infantry once, even with zero TOE',t=>{
  // Isolate the first Commonwealth replacement window. Leave enough
  // trained infantry for a duplicate purchase if the HQ fails to return.
  const saved=JSON.parse(campaign(t).save())
  const hq='unit:cw:11-in-hq', hex='E1829'
  assert.equal(saved.pieces[hq].kind,'hq')
  saved.pieces[hq].location='eliminated'
  saved.clock.phase='organisation'
  saved.sandfront.queue=[{phase:'replacement',side:'cw',turn:1,stage:1,started:true,lastSide:true}]
  const pool=saved.sandfront.production.cw
  pool.serial=1
  pool.stocks=[{uid:1,id:'cwInf',n:5,hex,ready:1}]

  const g=reopen(t,JSON.stringify(saved))
  const order={campaign:'rebuild-1-'+hq}
  const stock=game=>game.state.production.cw.stocks.map(x=>[x.uid,x.id,x.n,x.hex])
  assert.deepEqual(stock(g),[[1,'cwInf',5,hex]])
  assert.equal(view(g).pieces[hq].location,'eliminated')
  assert.deepEqual(LandOrders.candidates(g,view(g))[0].order,order)
  issue(g,'cw',order)

  const restored=reopen(t,g.save())
  for(const game of [g,restored]){
    const v=view(game)
    assert.deepEqual(stock(game),[[1,'cwInf',3,hex]])
    assert.deepEqual(v.pieces[hq].location,{hex})
    assert.equal(v.pieces[hq].toe,0)
    assert.equal(v.support.phase,'replacement')
    assert.equal(v.to_act,'cw')
    assert.ok(!v.support.commands.some(x=>x.id===order.campaign))
    const before=game.save()
    const duplicate=JSON.parse(game.apply('cw',JSON.stringify(order)))
    assert.equal(duplicate.illegal?.case,'48.0')
    assert.ok(game.save()===before,'Rejected duplicate changed the save')
  }
})

test('§19.63 | three of six units and two infantry restore a cadre and preserve outside attachments',t=>{
  const saved=JSON.parse(campaign(t).save())
  const hq='unit:it:1st-ccnn-div-hq', other='unit:it:2nd-ccnn-div-hq', hex='C4506'
  // Keep three survivors free, one with the 2nd CCNN and two eliminated.
  const children=Object.values(saved.pieces).filter(p=>p.parent===hq)
  assert.equal(children.length,6)
  Object.assign(saved.pieces[hq],{location:'eliminated',toe:0})
  for(const p of children){p.parent=null;delete p.attached_to}
  const post=p=>Object.assign(p,{attached_to:other,location:saved.pieces[other].location})
  post(children[3])
  for(const p of children.slice(4))p.location='eliminated'
  Object.assign(saved.clock,{game_turn:10,phase:'organisation'})
  saved.sandfront.queue=[{phase:'replacement',side:'axis',turn:10,stage:1,started:true,lastSide:false}]
  const pool=saved.sandfront.production.axis
  pool.serial=1
  // Two points charged in turn 5 are available for this controlled turn 10 window.
  pool.orders={it0:{5:2}}
  pool.stocks=[{uid:1,id:'it0',n:2,hex,ready:28}]
  const order={campaign:'rebuild-1-'+hq}
  const offered=g=>view(g).support.commands.some(x=>x.id===order.campaign)
  for(const change of ['lost','attached','short']){
    const snapshot=structuredClone(saved),third=snapshot.pieces[children[2].id]
    if(change==='lost')third.location='eliminated'
    if(change==='attached')post(third)
    if(change==='short')snapshot.sandfront.production.axis.stocks[0].n=1
    const g=reopen(t,JSON.stringify(snapshot))
    assert.ok(!offered(g),change)
    const before=g.save()
    assert.equal(JSON.parse(g.apply('axis',JSON.stringify(order))).illegal?.case,'48.0',change)
    assert.ok(g.save()===before,change)
  }
  const g=reopen(t,JSON.stringify(saved))
  assert.ok(offered(g))
  issue(g,'axis',order)
  const restored=reopen(t,g.save()), {pieces}=view(restored)
  assert.deepEqual(restored.state.production.axis.stocks,[])
  assert.deepEqual(pieces[hq].location,{hex})
  assert.equal(pieces[hq].toe,0)
  for(const {id} of children.slice(0,3)){
    assert.equal(pieces[id].parent,hq)
    assert.ok(!pieces[id].attached_to)
  }
  assert.equal(pieces[children[3].id].attached_to,other)
  for(const {id} of children.slice(3))assert.ok(!pieces[id].parent)
})
