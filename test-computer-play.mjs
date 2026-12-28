import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {Game,LandOrders} from './land-runtime.mjs'

// Inspect only the acting player's options. An empty overlay alone cannot
// distinguish fuel shortage, terrain, existing contact or loss of mobility.
function inspect(game,v){
  const side=v.to_act, before=game.save(), checked=new Set()
  const observed=new Proxy(game,{get(target,key){
    if(key==='reachable') return (a,ids,why)=>{
      if(why==='move') for(const id of JSON.parse(ids)) checked.add(id)
      return target.reachable(a,ids,why)
    }
    const x=target[key]
    return typeof x==='function'?x.bind(target):x
  }})
  const choices=LandOrders.candidates(observed,v)
  const facts={side,turn:v.clock.game_turn,stage:v.clock.stage,pick:choices[0]?.id}
  if(v.pending?.sealed){
    const step=v.pending.sealed.step
    const options=JSON.parse(game.sealedOptions(side)).ok[step]
    const rows=options.firers||options.units||[]
    const targets=rows.filter(r=>r.targets?.length||r.close_assault_targets?.length||r.anti_armour_targets?.length)
    Object.assign(facts,{step,phasing:options.phasing,rows:rows.length,targets:targets.length,
      usable:targets.filter(r=>!r.ammo_short&&r.points&&
        (r.targets?.length || r.close_assault_targets?.length && r.close_max || r.anti_armour_targets?.length && r.anti_max)).length})
  }else if(v.support){
    const cmd=v.support.commands
    Object.assign(facts,{phase:v.support.phase,commands:cmd.length,positive:cmd.filter(x=>x.priority>0).length,
      deliveries:cmd.filter(x=>x.id.startsWith('run-')).length})
  }else if(!v.pending && v.clock.segment==='movement'){
    const own=Object.values(v.pieces).filter(p=>p.side===side && p.location?.hex)
    const formations=new Set(own.map(p=>p.attached_to))
    const pool=own.filter(p=>!p.attached_to && !p.garrison_of && !v.moved.includes(p.id) &&
      (p.kind==='combat' || p.kind==='hq' && formations.has(p.id)))
    const outcome={pool:pool.length,probed:checked.size,withRoutes:0,unprobedWithRoutes:0,
      accepted:0,offeredZoc:0,paidRoutes:0,empty:0,refused:{}}
    for(const p of pool){
      const res=JSON.parse(game.reachable(side,JSON.stringify([p.id]),'move'))
      if(res.illegal){
        const reason=res.illegal.case||res.illegal.rule||'other'
        outcome.refused[reason]=(outcome.refused[reason]||0)+1
        continue
      }
      const paths=res.ok.filter(x=>x.path.length && x.hex!==p.location.hex)
      if(!paths.length){outcome.empty++;continue}
      outcome.withRoutes++
      if(!checked.has(p.id)) outcome.unprobedWithRoutes++
      const contact=paths.find(x=>x.ends_in_zoc)
      if(contact) outcome.offeredZoc++
      if(paths.some(x=>x.fuel)) outcome.paidRoutes++
      const trial=game.fork()
      try{
        const order={move:{pieces:[p.id],path:(contact||paths[0]).path}}
        if(JSON.parse(trial.apply(side,JSON.stringify(order))).ok) outcome.accepted++
      }finally{trial.free()}
    }
    Object.assign(facts,outcome)
  }
  assert.ok(game.save()===before,'Opportunity inspection mutated the position')
  return facts
}

// Separate objective points from unused production in terminal reports.
function resultSummary(report){
  if(!report)return undefined
  const rows=report.scored||[]
  const credits=side=>rows.filter(r=>r.holder===side).reduce((a,r)=>{
    if(r.objective.includes('64.74'))a.unused+=r.points
    else if(r.hexes.length){
      a.objectives+=r.points
      if(!r.points && r.unsupplied?.length)a.unsupplied++
    }
    return a
  },{objectives:0,unused:0,unsupplied:0})
  return {automatic:report.automatic,axis:credits('axis'),cw:credits('cw'),
    withdrawalHalves:report.withdrawal_halves,levels:{axis:report.axis,cw:report.cw}}
}

// Cumulative observations of actual menus. Offers can recur, and absence
// of direct trips says nothing about custom plots, trains or auto-convoy.
const convoyCounts=()=>({decisions:0,noRunRoadOrEmpty:0,
  runOffers:0,withRun:0,runChosen:0,endedWithRun:0,
  roadOffers:0,withRoad:0,roadChosen:0,endedWithRoad:0,
  emptyOffers:0,withEmpty:0,emptyChosen:0,endedWithEmpty:0,
  stockedEmptyOffers:0,withStockedEmpty:0,stockedEmptyChosen:0,endedWithStockedEmpty:0})

function countConvoy(c,v,id){
  // Only the acting side's dump markers. Empty orders quote a destination
  // at the end of the id (orders.rs). Positive water, fuel and either ammo
  // or stores are visible stock, not a guarantee of another trip.
  const stocked=new Set(v.field.markers.filter(m=>m.water>0 && m.fuel>0 &&
    (m.ammo>0 || m.stores>0)).map(m=>m.hex))
  let run=0,road=0,empty=0,supplied=0
  for(const offer of v.support.commands){
    if(offer.id.startsWith('run-'))run++
    if(offer.id.startsWith('road-'))road++
    if(offer.id.startsWith('empty-')){
      empty++
      if(stocked.has(offer.id.slice(-5)))supplied++
    }
  }
  c.decisions++
  if(!run && !road && !empty)c.noRunRoadOrEmpty++
  function observe(key,kind,n,chosen){
    if(chosen)assert.ok(n>0,'Selected truck trip missing from the active menu')
    if(!n)return
    c[key+'Offers']+=n
    c['with'+kind]++
    if(chosen)c[key+'Chosen']++
    if(id==='end')c['endedWith'+kind]++
  }
  observe('run','Run',run,id.startsWith('run-'))
  observe('road','Road',road,id.startsWith('road-'))
  observe('empty','Empty',empty,id.startsWith('empty-'))
  observe('stockedEmpty','StockedEmpty',supplied,id.startsWith('empty-') && stocked.has(id.slice(-5)))
}

// Exercise the first ranked order, including sealed responses and logistics.
// Count actual movement events, since a move can stop short of its destination.
function play(slug,stages,seed,dir,resume,staff=LandOrders,trial,march){
  // Recorded campaigns retain their own clock when resumed. A fresh run
  // uses the same opening as the desktop unless reproducing a prior trial.
  const game=resume?Game.load(readFileSync(resume,'utf8'))
    :process.env.SANDFRONT_LEGACY_OPENING==='1'?Game.combinedGame(slug,BigInt(seed))
    :Game.combinedWithOpening(slug,BigInt(seed),true)
  if(dir) mkdirSync(dir,{recursive:true})
  const counts=()=>({moves:0,steps:0,cp:0,fuel:0,crossings:0,assaults:0,batteries:0,
    supply:0,convoy:0,purchases:0,deliveries:0,returns:0,raiders:0,decoys:0,raids:0,
    roadStores:0,roadFuel:0,draftsToNofilia:0,draftsOnward:0,rebuilds:0,
    unitsRaised:0,repeatRaises:0,assaultOrdersWithSurrender:0,
    noAssaultTargets:0,declinedAttacks:0,siteOnlyHolds:0,rearmed:0,resolvedAssaults:0})
  const convoyChoices=process.env.SANDFRONT_CONVOY_COUNTS==='1'
    ? {axis:convoyCounts(),cw:convoyCounts()} : undefined
  const raised={axis:new Set(),cw:new Set()}
  const totals={axis:counts(),cw:counts()}, opening={}, seen=new Set()
  const readiness={},empty={axis:new Set(),cw:new Set()}
  let decisions=0, completed=0
  try{
    let v=resume?JSON.parse(game.view()):staff.deploy(game).view
    slug=v.scenario
    while(!v.over && completed<stages){
      const side=v.to_act, stats=totals[side], stamp=v.clock.game_turn+'.'+v.clock.stage
      const at=slug+' '+stamp+' '+side+' '+(v.support?.phase||v.clock.segment||v.clock.phase)
      assert.ok(++decisions<=stages*600,'No progress at '+at)
      const verify=v.clock.segment==='movement' && !v.pending && !v.support && !seen.has(side)
      const before=verify?game.save():null
      const choices=staff.candidates(game,v), pick=choices[0]
      assert.ok(pick,'No order at '+at)
      if(verify){
        seen.add(side)
        assert.ok(before===game.save(),'Choosing changed the game at '+at)
        const copy=Game.load(before)
        try{
          assert.deepEqual(staff.candidates(copy),choices,'Suggestions changed on reload at '+at)
          for(const {order} of choices){
            const result=JSON.parse(copy.preview(side,JSON.stringify(order)))
            assert.ok(!result.illegal,at+' '+JSON.stringify(result.illegal))
          }
        }finally{copy.free()}
      }
      const advice=trial?.propose(game,v,pick.order)
      const order=advice?{campaign:advice.id}:march?march.choose(game,v,pick.order):pick.order
      if(order['assign-forces'] && (march||!order['assign-forces'].assignments.length)){
        const opt=JSON.parse(game.sealedOptions(side)).ok['assign-forces']
        march?.attack(side,opt)
        if(opt.phasing&&!order['assign-forces'].assignments.length){
          if(opt.units.some(u=>u.close_assault_targets?.length || u.anti_armour_targets?.length))
            stats.declinedAttacks++
          else stats.noAssaultTargets++
        }
      }
      if(order.barrage && !order.barrage.fires.length){
        const {firers}=JSON.parse(game.sealedOptions(side)).ok.barrage
        if(firers.length && firers.every(f=>f.targets.every(t=>t.startsWith('site:')))) stats.siteOnlyHolds++
      }
      if(dir && !v.support && !v.pending && v.clock.segment==='movement' &&
        !v.moved?.length && (order==='pass'||order==='end-segment')){
        writeFileSync(join(dir,'stall-'+side+'.json'),game.save())
      }
      if(!v.support && !v.pending && v.clock.segment==='movement' && v.field && readiness[side]?.stage!==stamp){
        const formed=Object.values(v.pieces).filter(p=>p.side===side && p.kind==='combat' && p.location?.hex && p.toe)
        const loads=formed.map(p=>v.field.units[p.id]).filter(Boolean)
        stats.rearmed+=formed.filter(p=>empty[side].has(p.id) && v.field.units[p.id]?.ammo>0).length
        empty[side]=new Set(formed.filter(p=>v.field.units[p.id]?.ammo===0).map(p=>p.id))
        readiness[side]={stage:stamp,combat:formed.length,reported:loads.length,
          dry:loads.filter(x=>x.dry).length,short:loads.filter(x=>x.short).length,
          carryingFuel:loads.filter(x=>x.fuel>0).length,carryingAmmo:loads.filter(x=>x.ammo>0).length}
      }
      const result=JSON.parse(game.apply(side,JSON.stringify(order)))
      assert.ok(result.ok,at+' '+(advice?.id??pick.id)+' '+JSON.stringify(result.illegal))
      if(advice)trial.accept(advice)
      march?.accept(v,order,result.ok)
      // Loss decisions can cause an assault to resolve on the other
      // player's order. Attribute the event to its attackers.
      for(const {assault} of result.ok) if(assault){
        const owner=v.pieces[assault.attackers?.[0]]?.side || assault.side
        assert.ok(totals[owner],'Missing assault owner at '+at)
        totals[owner].resolvedAssaults++
      }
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
      if(order.assault){
        stats.assaults++
        // A defender may surrender before a roll. Surrender and a rolled
        // result can also coexist, so these counts cannot be added.
        if(result.ok.some(e=>e.surrendered?.pieces?.length)) stats.assaultOrdersWithSurrender++
      }
      if(order.barrage) stats.batteries+=order.barrage.fires.length
      if(order.campaign==='auto-logistics') stats.supply++
      if(order.campaign==='auto-convoy') stats.convoy++
      if(convoyChoices && v.support?.phase==='convoy')countConvoy(convoyChoices[side],v,order.campaign)
      if(v.support?.phase==='convoy' && order.campaign?.startsWith('run-')) stats.deliveries++
      if(v.support?.phase==='convoy' && order.campaign?.startsWith('empty-')) stats.returns++
      // Count accepted orders, separately from truck arrivals and combat.
      // Both the origin and the destination of a draft matter at Nofilia.
      if(v.support?.phase==='convoy' && order.campaign?.startsWith('road-')){
        if(order.campaign.endsWith('-stores')) stats.roadStores++
        if(order.campaign.endsWith('-fuel')) stats.roadFuel++
      }
      if(v.support?.phase==='drafts' && order.campaign?.startsWith('move-')){
        if(order.campaign.endsWith('-A2703')) stats.draftsToNofilia++
        const offer=v.support.commands.find(c=>c.id===order.campaign)
        if(offer?.title.includes(' · A2703 → ')) stats.draftsOnward++
      }
      // Attaching trained strength and raising a lost unit are separate
      // orders. A unit can be lost and raised again with a new stock ID.
      let raisedId
      if(v.support?.phase==='replacement'){
        if(order.campaign?.startsWith('attach-')) stats.rebuilds++
        raisedId=/^rebuild-\d+-(.+)$/.exec(order.campaign)?.[1]
        if(raisedId){
          stats.unitsRaised++
          if(raised[side].has(raisedId)) stats.repeatRaises++
          raised[side].add(raisedId)
        }
      }
      if(order['form-raider']) stats.raiders++
      if(order['place-dummy-tank']) stats.decoys++
      if(order.raid) stats.raids++
      if(v.support?.phase==='production' && order.campaign?.startsWith('buy-')) stats.purchases++
      v=JSON.parse(game.view())
      // The same unit can be lost again later. Check placement immediately,
      // including zero-strength HQ cadres, before the next staff decision.
      if(raisedId){
        const unit=v.pieces[raisedId]??JSON.parse(game.save()).pieces[raisedId]
        assert.ok(unit?.location?.hex,at+' accepted '+order.campaign+' without returning the unit to the map')
      }
      if(stamp!==v.clock.game_turn+'.'+v.clock.stage || v.over){
        completed++
        if(dir && completed%3===0) writeFileSync(join(dir,'rotation.json'),game.save())
        if(completed===1) Object.assign(opening,structuredClone(totals))
        console.log(JSON.stringify({slug,seed,completed,decisions,totals,readiness,convoyChoices,
          score:v.over?.points,adjudication:resultSummary(v.over),relay:trial?.report(),march:march?.report()}))
      }
    }
    if(v.over) assert.deepEqual(staff.candidates(game,v),[])
    return {opening,totals,completed}
  }finally{game.free()}
}

// Exercise the two separate engine decisions, without stepping through an
// entire campaign. Never log the save or an opponent's force information.
function relief(file,prior){
  const g=Game.load(readFileSync(file,'utf8'))
  try{
    const snapshot=g.save(), v=JSON.parse(g.view()), side=v.to_act
    const before=prior.candidates(g,v)[0]
    assert.ok(['pass','end-segment'].includes(before.order),'Expected a stalled movement decision')
    const split=LandOrders.candidates(g,v)[0]
    assert.equal(g.save(),snapshot,'Comparing recommendations mutated the game')
    assert.ok(split.order.detach,'Expected an order to detach a covering force')
    const piece=split.order.detach.piece, parent=v.pieces[piece].attached_to
    const origin=v.pieces[piece].location.hex
    const formation=Object.values(v.pieces).filter(q=>{
      if(q.side!==side || q.kind!=='combat' || !q.toe || q.unit_type==='Infantry guard')return false
      while(q.attached_to)q=v.pieces[q.attached_to]
      return q.id===parent
    })
    assert.ok(formation.length && formation.every(p=>v.field.units[p.id]?.ammo===0))
    const apply=order=>{
      const result=JSON.parse(g.apply(side,JSON.stringify(order)))
      assert.ok(result.ok,result.illegal?.reason)
      return result.ok
    }
    apply(split.order)
    const next=JSON.parse(g.view())
    assert.equal(next.to_act,side)
    assert.ok(!next.pieces[piece].attached_to)
    const {order}=LandOrders.candidates(g,next)[0]
    assert.ok(order.move && [parent,piece].includes(order.move.pieces[0]))
    const dest=order.move.path.at(-1)
    assert.ok(next.field.markers.some(m=>m.hex===dest && m.ammo && m.water && m.stores))
    const events=apply(order), after=JSON.parse(g.view())
    const troops=h=>formation.filter(p=>after.pieces[p.id]?.location?.hex===h && after.pieces[p.id].toe).length
    assert.ok(troops(origin)>0,'Only headquarters or guards left on the objective')
    assert.ok(troops(dest)>0,'No combat troops reached the depot')
    console.log(JSON.stringify({side,clock:v.clock,before:before.id,origin,dest,holding:troops(origin),
      atDepot:troops(dest),movementCP:events.reduce((n,e)=>n+(e.moved?.cost||0),0),
      movementFuel:events.reduce((n,e)=>n+Number(e.campaign?.match(/· ([\d.]+) fuel for [\d.]+ movement CP/)?.[1]||0),0),
      losses:events.reduce((n,e)=>n+(e.losses?.points||0),0)}))
  }finally{g.free()}
}

const [scenario,...args]=process.argv.slice(2)
if(scenario==='--inspect'){
  for(const file of args){
    const g=Game.load(readFileSync(file,'utf8'))
    try{console.log(JSON.stringify(inspect(g,JSON.parse(g.view()))))}finally{g.free()}
  }
}else if(scenario==='--relief'){
  const [baseline,file]=args
  assert.ok(file,'Expected a prior policy and a stalled campaign save')
  await import(pathToFileURL(baseline))
  relief(file,globalThis.LandOrders)
}else if(scenario==='--compare'){
  const [baseline,file,stages='2']=args
  assert.ok(file && Number.isSafeInteger(+stages) && +stages>0,'Expected a policy, save and positive stage count')
  await import(pathToFileURL(baseline))
  const prior=globalThis.LandOrders
  assert.notEqual(prior,LandOrders,'Baseline script did not install its own policy')
  const before=play(null,+stages,null,null,file,prior)
  const after=play(null,+stages,null,null,file)
  console.log(JSON.stringify({before:before.totals,after:after.totals}))
}else if(scenario==='--resume'){
  const [file,stages='1',directory]=args
  assert.ok(file && Number.isSafeInteger(+stages) && +stages>0,'Expected a save path and positive stage count')
  play(null,+stages,null,directory,file)
}else if(scenario){
  const [stages='1',seed='7',directory]=args
  assert.ok(Number.isSafeInteger(+stages) && +stages>0,'Expected a positive stage count')
  // The research policy has its own per-run dispatch history. Saved games,
  // comparisons, the desktop game and other scenarios keep the normal staff.
  const mode=scenario==='campaign-game' && process.env.SANDFRONT_RELAY
  assert.ok(!mode || mode==='control' || mode==='reserve','SANDFRONT_RELAY must be control or reserve')
  const trial=mode==='reserve'?(await import('./audit/2026-12-28-nofilia/relay.mjs')).reserveTrial():undefined
  const arm=scenario==='campaign-game' && process.env.SANDFRONT_MARCH
  assert.ok(!(arm&&mode),'Select one experiment at a time')
  const march=arm?(await import('./audit/2026-12-28-march40/trial.mjs')).marchTrial(arm):undefined
  play(scenario,+stages,seed,directory,undefined,LandOrders,trial,march)
}else{
  test('Both sides manoeuvre, pay for movement and attack in the opening at El Alamein',()=>{
    const {opening}=play('the-last-chance',1,'7')
    for(const [side,s] of Object.entries(opening)){
      assert.ok(s.steps>0 && s.cp>0,side+' made no ground progress')
      assert.ok(s.fuel>0,side+' has no movement fuel payment')
      assert.ok(s.assaults>0 && s.batteries>0,side+' did not commit to combat')
      assert.ok(s.supply>0 && s.convoy>0,side+' did not use the quartermaster')
      assert.ok(s.resolvedAssaults>0,side+' received no assault resolution')
      assert.equal(s.raiders,1,side+' should form one supplied patrol')
      assert.ok(s.raids>0,side+' left its new patrol idle')
    }
    assert.equal(opening.axis.decoys,0,'Insufficient stores for an Axis decoy after provisions')
    assert.equal(opening.cw.decoys,1,'One Commonwealth stack has surplus stores for a decoy')
    assert.ok(opening.cw.crossings>0,'Commonwealth did not reach the sheet boundary')
  })
}
