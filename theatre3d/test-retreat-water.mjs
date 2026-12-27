// Paired controls for §§49.13, 52.51, 52.52 and 52.6. Replay the same
// Combined battle as test-field-decisions. Change only disposable saves.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Game,LandOrders} from '../land-runtime.mjs'

const orders=JSON.parse(readFileSync(new URL('./test-field-battle.json',import.meta.url)))
const read=g=>JSON.parse(g.view())
const foot='unit:cw:3-cldgds',vehicle='unit:cw:4-rha'
const army=s=>s.sandfront.logistics.cw
const stocks=l=>[...Object.values(l.units),...Object.values(l.dumps),...l.trucks.map(t=>t.cargo)]
const fuel=l=>stocks(l).reduce((sum,s)=>sum+(s?.fuel||0),0)

function trial(snapshot,prepare,check){
  const save=JSON.parse(snapshot)
  prepare(save)
  const g=Game.load(JSON.stringify(save))
  try{check(g)}finally{g.free()}
}

// The same priced path must give the same answer in the map overlay,
// a preview, and the order itself. Neither lookup may change the game.
function attempt(g,purpose,pieces,path,expectedCase){
  const side=read(g).to_act,before=g.save()
  const raw=JSON.stringify(purpose==='forced-retreat'?{retreat:{path}}:{[purpose]:{pieces,path}})
  const options=JSON.parse(g.reachable(side,JSON.stringify(pieces),purpose))
  const route=options.ok?.find(r=>r.hex===path.at(-1))
  const preview=JSON.parse(g.preview(side,raw))
  assert.equal(g.save(),before)
  const applied=JSON.parse(g.apply(side,raw))
  if(expectedCase){
    assert.equal(route,undefined)
    assert.equal(preview.illegal?.case,expectedCase)
    assert.equal(applied.illegal?.case,expectedCase)
    assert.equal(g.save(),before)
    return
  }
  assert.ok(route,JSON.stringify(options.illegal))
  assert.deepEqual(route.path,path)
  const steps=r=>r.ok.filter(e=>e.moved).map(e=>e.moved)
  assert.deepEqual(steps(preview),steps(applied))
  assert.equal(steps(applied).at(-1).to,route.hex)
  return {route,applied,after:JSON.parse(g.save())}
}

function chosen(snapshot,normal){
  const id=normal?'unit:it:xviii-libyan-bn':foot,side=normal?'axis':'cw'
  const purpose=normal?'move':'retreat-before-assault',target=normal?'B4820':'C3822'
  for(const mode of normal?['wet','dry at limit','dry','pasta']:['wet','dry at limit','dry']){
    const spent=mode==='dry at limit'?9:10
    trial(snapshot,s=>{
      s.pieces[id].cp_spent=spent
      s.pieces[id].cp_enemy_half=0
      Object.assign(s.sandfront.logistics[side].units[id],{dry:Number(mode.startsWith('dry')),pasta:mode==='pasta',half:false})
    },g=>{
      const result=attempt(g,purpose,[id],[target],{dry:'52.52',pasta:'52.6'}[mode])
      if(mode==='wet'||mode==='dry at limit'){
        assert.equal(result.route.cp,1)
        assert.equal(result.route.dp,spent-9)
        assert.equal(result.after.pieces[id].cp_spent,spent+1)
      }
    })
    console.log('PASS',purpose,mode)
  }
}

function forced(snapshot){
  const path=orders[45].retreat.path
  for(const mode of ['wet','dry','engaged','empty','partial','dry vehicle']){
    trial(snapshot,s=>{
      const l=army(s)
      s.pieces[foot].cp_spent=10
      s.pieces[foot].cp_enemy_half=0
      l.units[foot].dry=Number(mode!=='wet')
      if(mode==='dry vehicle')l.units[vehicle].dry=1
      if(mode==='engaged')s.pieces[foot].engaged=true
      if(mode==='empty'||mode==='partial'){
        for(const stock of stocks(l))stock.fuel=0
        if(mode==='partial')l.dumps.C3922.fuel=3
      }
    },g=>{
      const ids=read(g).pending['forced-retreat'].pieces
      if(mode==='dry vehicle'){
        attempt(g,'forced-retreat',ids,path,'52.51')
        assert.ok(JSON.parse(g.apply('cw','"pass"')).ok,'Standing must still resolve a blocked retreat')
        return
      }
      const before=fuel(army(JSON.parse(g.save())))
      // The two infantry units owe zero. Only the two gun units burn fuel.
      const bills=ids.map(id=>globalThis.SandLogistics.movementCost(g.ctx({side:'cw'}),[id],5))
      assert.deepEqual(bills,[0,0,6,5])
      const {route,after,applied}=attempt(g,'forced-retreat',ids,path)
      const cp=mode==='engaged'?9:5,paid=mode==='empty'?0:mode==='partial'?3:11
      assert.equal(route.break_off_cp??0,cp-5)
      assert.deepEqual([route.cp,route.dp,route.fuel],[cp,cp,paid])
      assert.equal(after.pieces[foot].cp_spent,10+cp)
      assert.equal(after.pieces[foot].cohesion.dp_tally,cp)
      assert.equal(before-fuel(army(after)),paid)
      assert.ok(applied.ok.some(e=>e.campaign==='Forced retreat · '+paid+' fuel at C3922'))
    })
    console.log('PASS forced retreat',mode)
  }
}

const battle=Game.combinedGame('grazianis-offensive',23n)
try{
  LandOrders.deploy(battle)
  for(const [i,order] of orders.entries()){
    if(i===26||i===37)chosen(battle.save(),i===26)
    if(i===45)forced(battle.save())
    const result=JSON.parse(battle.apply(read(battle).to_act,JSON.stringify(order)))
    assert.ok(result.ok,JSON.stringify(result.illegal))
  }
}finally{battle.free()}
