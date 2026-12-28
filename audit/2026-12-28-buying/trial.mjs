import assert from 'node:assert/strict'
import {Game, LandOrders} from '../../land-runtime.mjs'

export function submit(game, side, choice) {
  const r=JSON.parse(game.apply(side,JSON.stringify(choice.order)))
  assert.ok(r.ok,choice.id+' '+JSON.stringify(r.illegal))
  return r.ok
}

// Find the opening via normal orders, never by changing the clock or ledger.
export function start(turn) {
  const game=Game.combinedGame('campaign-game',7n)
  try {
    let view=LandOrders.deploy(game).view
    for(let n=0; n<4000 && !view.over && view.clock.game_turn<=turn; n++) {
      const pick=LandOrders.candidates(game,view)[0]
      if(view.clock.game_turn===turn && view.to_act==='axis' && view.support?.phase==='production') {
        if(turn===3 ? pick.order.campaign==='buy-it16-4' : pick.order.campaign==='end') return game.save()
      }
      submit(game,view.to_act,pick)
      view=JSON.parse(game.view())
    }
    throw Error('Could not reach requested production decision')
  } finally {game.free()}
}

export function play(snapshot,staff,until) {
  const game=Game.load(snapshot),history=[]
  const counts={decisions:0,attacks:0,moves:0,absorbed:0,losses:0}
  const receiver='unit:it:benina-aa-battery',trace=[]
  try {
    assert.ok(game.save()===snapshot)
    let view=JSON.parse(game.view())
    const credits=()=>globalThis.SandProduction.score(game.ctx({side:'axis'}))
    const initial=credits()
    while(!view.over && view.clock.game_turn<until) {
      assert.ok(++counts.decisions<3000,'short trial did not advance')
      const side=view.to_act,turn=view.clock.game_turn,stage=view.clock.stage
      if(trace.at(-1)?.[0]!==turn || trace.at(-1)?.[1]!==stage) {
        const gun=game.state.production.axis.stocks.filter(s=>s.id==='it2' && s.hex!=='Tripoli' && s.n)
        trace.push([turn,stage,view.pieces[receiver]?.toe,gun.map(s=>[s.hex,s.n,s.ready])])
      }
      const pick=staff.candidates(game,view)[0],id=pick.order.campaign
      const record=side==='axis' && (view.support?.phase==='production' || (['replacement','drafts'].includes(view.support?.phase) && /^(attach-|move-)/.test(id)))
      const events=submit(game,side,pick)
      if(record)history.push([turn,stage,id])
      if(side==='axis') {
        if(pick.order.move)counts.moves++
        if(pick.order.assault)counts.attacks++
        if(id?.startsWith('attach-'))counts.absorbed+=Number(id.split('-').at(-1))
      }
      for(const ev of events)if(ev.losses&&view.pieces[ev.losses.piece]?.side==='axis')counts.losses+=ev.losses.points
      view=JSON.parse(game.view())
    }
    const next=(view.clock.game_turn-1)*3+view.clock.stage
    const save=game.save(),copy=Game.load(save)
    try {assert.ok(copy.save()===save)} finally {copy.free()}
    const stock=game.state.production.axis.stocks.filter(x=>x.n>0).map(x=>[x.id,x.n,x.hex,x.ready,x.recipient])
    return {initial,credits:credits(),history,counts,stock,next,trace,benina:view.pieces[receiver]?.toe}
  } finally {game.free()}
}

// A single legal order as a diagnostic control, separate from the adviser.
// The extra tank requested here has no guaranteed instructor.
export function extraTank() {
  let first=true
  return {candidates(game,view) {
    const options=LandOrders.candidates(game,view)
    if(!first)return options
    first=false
    assert.equal(options[0].id,'campaign-buy-it16-4')
    const order=options.find(x=>x.id==='campaign-buy-it16-5')
    assert.ok(order)
    return [order]
  }}
}
