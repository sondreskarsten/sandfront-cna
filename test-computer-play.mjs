import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,LandOrders} from './land-runtime.mjs'

// Exercise the first ranked order, including sealed responses and logistics.
// Count actual movement events, since a move can stop short of its destination.
function play(slug,stages,seed){
  const game=Game.combinedGame(slug,BigInt(seed))
  const counts=()=>({moves:0,steps:0,cp:0,fuel:0,crossings:0,assaults:0,batteries:0,
    supply:0,convoy:0,purchases:0,deliveries:0,returns:0,raiders:0,decoys:0,raids:0})
  const totals={axis:counts(),cw:counts()}, opening={}, seen=new Set()
  const readiness={}
  let decisions=0, completed=0
  try{
    let v=LandOrders.deploy(game).view
    while(!v.over && completed<stages){
      const side=v.to_act, stats=totals[side], stamp=v.clock.game_turn+'.'+v.clock.stage
      const at=slug+' '+stamp+' '+side+' '+(v.support?.phase||v.clock.segment||v.clock.phase)
      assert.ok(++decisions<=stages*600,'No progress at '+at)
      const verify=v.clock.segment==='movement' && !v.pending && !v.support && !seen.has(side)
      const before=verify?game.save():null
      const choices=LandOrders.candidates(game,v), pick=choices[0]
      assert.ok(pick,'No order at '+at)
      if(verify){
        seen.add(side)
        assert.ok(before===game.save(),'Choosing changed the game at '+at)
        const copy=Game.load(before)
        try{
          assert.deepEqual(LandOrders.candidates(copy),choices,'Suggestions changed on reload at '+at)
          for(const {order} of choices){
            const result=JSON.parse(copy.preview(side,JSON.stringify(order)))
            assert.ok(!result.illegal,at+' '+JSON.stringify(result.illegal))
          }
        }finally{copy.free()}
      }
      const {order}=pick
      if(!v.support && !v.pending && v.clock.segment==='movement' && v.field && readiness[side]?.stage!==stamp){
        const formed=Object.values(v.pieces).filter(p=>p.side===side && p.kind==='combat' && p.location?.hex && p.toe)
        const loads=formed.map(p=>v.field.units[p.id]).filter(Boolean)
        readiness[side]={stage:stamp,combat:formed.length,reported:loads.length,
          dry:loads.filter(x=>x.dry).length,short:loads.filter(x=>x.short).length,
          carryingFuel:loads.filter(x=>x.fuel>0).length,carryingAmmo:loads.filter(x=>x.ammo>0).length}
      }
      const result=JSON.parse(game.apply(side,JSON.stringify(order)))
      assert.ok(result.ok,at+' '+pick.id+' '+JSON.stringify(result.illegal))
      if(order.move){
        stats.moves++
        for(const {moved,campaign} of result.ok){
          if(moved){
            stats.steps++
            stats.cp+=moved.cost
            if(moved.from[0]!==moved.to[0]) stats.crossings++
          }
          const bill=campaign?.match(/· ([\d.]+) fuel for [\d.]+ movement CP/)
          if(bill) stats.fuel+=Number(bill[1])
        }
      }
      if(order.assault) stats.assaults++
      if(order.barrage) stats.batteries+=order.barrage.fires.length
      if(order.campaign==='auto-logistics') stats.supply++
      if(order.campaign==='auto-convoy') stats.convoy++
      if(v.support?.phase==='convoy' && order.campaign?.startsWith('run-')) stats.deliveries++
      if(v.support?.phase==='convoy' && order.campaign?.startsWith('empty-')) stats.returns++
      if(order['form-raider']) stats.raiders++
      if(order['place-dummy-tank']) stats.decoys++
      if(order.raid) stats.raids++
      if(v.support?.phase==='production' && order.campaign?.startsWith('buy-')) stats.purchases++
      v=JSON.parse(game.view())
      if(stamp!==v.clock.game_turn+'.'+v.clock.stage || v.over){
        completed++
        if(completed===1) Object.assign(opening,structuredClone(totals))
        console.log(JSON.stringify({slug,seed,completed,decisions,totals,readiness,score:v.over?.points}))
      }
    }
    if(v.over) assert.deepEqual(LandOrders.candidates(game,v),[])
    return {opening,totals,completed}
  }finally{game.free()}
}

const [scenario,stages='1',seed='7']=process.argv.slice(2)
if(scenario){
  assert.ok(Number.isSafeInteger(+stages) && +stages>0,'Expected a positive stage count')
  play(scenario,+stages,seed)
}else{
  test('Both sides manoeuvre, pay for movement and attack in the opening at El Alamein',()=>{
    const {opening}=play('the-last-chance',1,'7')
    for(const [side,s] of Object.entries(opening)){
      assert.ok(s.steps>0 && s.cp>0,side+' made no ground progress')
      assert.ok(s.fuel>0,side+' has no movement fuel payment')
      assert.ok(s.assaults>0 && s.batteries>0,side+' did not commit to combat')
      assert.ok(s.supply>0 && s.convoy>0,side+' did not use the quartermaster')
    }
    assert.ok(opening.cw.crossings>0,'Commonwealth did not reach the sheet boundary')
  })
}
