// Optional saved-position diagnostic. Pass the original, unchanged GT20 or
// GT30 stall-axis saves on the command line. No campaign saves are bundled.
import {readFileSync} from 'node:fs'
import {Game,LandOrders} from '../../land-runtime.mjs'

const L = globalThis.SandLogistics
const from = 'C4021'
function send(g, order) {
  const result = JSON.parse(g.apply(g.current?.side ?? g.board.to_act, JSON.stringify(order)))
  if (result.illegal) throw Error(JSON.stringify(result.illegal))
  return result.ok.map(e => e.campaign).filter(Boolean)
}
const menu = g => LandOrders.candidates(g,JSON.parse(g.view()))

// Keep the decisions outside the Axis convoy window identical for each run.
function reach(g,phase) {
  for (let i = 0; i < 190; i++) {
    if (g.current?.phase === phase && g.current.side === 'axis') return
    if (g.current) send(g,{campaign:'end'})
    else if (g.board.clock.phase === 'initiative-declaration') send(g,{'declare-initiative':{player_a:'axis'}})
    else if (JSON.parse(g.apply(g.board.to_act,JSON.stringify('pass'))).illegal) send(g,menu(g)[0].order)
  }
  throw Error('Did not reach ' + phase)
}

function outcome(g,hexes) {
  const c = g.ctx({side:'axis'})
  const counts = {combat:0,unrestricted:0,mobileAndArmed:0,fireablePoints:0}
  for (const p of Object.values(g.board.pieces)) {
    const h = p.location.hex
    if (p.side !== 'axis' || !hexes.has(h) || p.kind !== 'combat' || !(p.toe > 0)) continue
    counts.combat++
    const ids = [p.id], r = L.restrictions(c,ids)
    if (r.noMove || r.noAssault) continue
    counts.unrestricted++
    const rate = L.fireCost(c,ids,{close_assault:{points:1}})
    const points = Math.min(p.toe,Math.floor(L.available(c,h,'ammo',ids)/rate))
    if (!(points >= 1) || L.available(c,h,'fuel',ids) < L.movementCost(c,ids,1)) continue
    counts.mobileAndArmed++
    counts.fireablePoints += points
  }
  return counts
}

function branch(saved,hexes,order) {
  const t = Game.load(saved)
  try {
    const water = () => t.state.logistics.axis.dumps[from].water
    const before = water(), messages = [], actions = []
    let afterDispatch = before
    if (order === 'commander') {
      while (t.current?.side === 'axis' && t.current.phase === 'convoy') {
        if (actions.length >= 128) throw Error('Convoy window did not close')
        const next = menu(t)[0].order
        actions.push(next.campaign)
        messages.push(...send(t,next))
        if (next.campaign !== 'end') afterDispatch = water()
      }
    } else {
      messages.push(...send(t,{campaign:order}))
      actions.push(order)
      if (order !== 'end') afterDispatch = water()
    }
    if (t.current?.phase === 'convoy' && t.current.side === 'axis') send(t,{campaign:'end'})
    const afterClosure = water()
    reach(t,'logistics')
    send(t,{campaign:'water-now'})
    return {order,actions,before,afterDispatch,afterClosure,messages,...outcome(t,hexes)}
  } finally {
    t.free()
  }
}

if (!process.argv[2]) throw Error('Provide checkpoint paths as arguments')
for (const path of process.argv.slice(2)) {
  const g = Game.load(readFileSync(path,'utf8'))
  try {
    reach(g,'convoy')
    const quotes = g.choices().filter(x => x.id.startsWith('run-'))
    const hexes = new Set(quotes.map(x => x.hex))
    const shortlist = menu(g).map(e => e.id)
    const saved = g.save()
    console.log(JSON.stringify({
      first:quotes[0], offers:quotes.map(x => x.id).sort(), shortlist,
      results:['end','run-T136-C3925-water','auto-convoy','commander'].map(order => branch(saved,hexes,order))
    }))
  } finally {
    g.free()
  }
}
