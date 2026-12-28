// Offline cases use the recorded R values. Set SANDFRONT_RULES for live regeneration.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {Game,LandOrders} from '../land-runtime.mjs'
import {issue,view,campaign,reopen} from './video-tools.mjs'

const r = {
  fort:[0,-1,-2], bombs:[21,21,41], back:[false,true],
  size:['brigade','brigade','brigade','battalion','battalion'],
  limits:[true,true,false,true], guns:[false,true],
  rail:['convoy schedule','convoy resolution'], flak:[15,10,26,10],
  fields:[3,9,1,1,0,0,0], late:[6,6,6,6,3,1], early:[0,5,0,0,0,0], unlimited:[true,true,true,true]
}
const rules = process.env.SANDFRONT_RULES
if (rules) test('R 3a7317f | reproduce the recorded values', () => {
  const git = (...args) => execFileSync('git',['-C',rules,...args],{encoding:'utf8'}).trim()
  assert.equal(git('rev-parse','HEAD'),'3a7317f801a2e5466500f9679fcfa5083a1d14fc')
  assert.equal(git('status','--porcelain','--','R','NAMESPACE','data','inst/variants'),'')
  const script = fileURLToPath(new URL('../audit/2026-12-28-functions/oracle.R',import.meta.url))
  const output = execFileSync(process.env.RSCRIPT || 'Rscript',['--vanilla',script,rules],{encoding:'utf8'})
  assert.deepEqual(JSON.parse(output),r)
})

function deployed(name='campaign-game') {
  const g = Game.newGame(name,5n)
  try {
    LandOrders.deploy(g)
    return JSON.parse(g.save())
  } finally { g.free() }
}
function arrive(s) {
  const g = Game.load(JSON.stringify(s))
  try {
    issue(g,view(g).to_act,{'declare-initiative':{player_a:'axis'}})
    issue(g,'axis','pass')
    const events = issue(g,'cw','pass')
    return {events,save:JSON.parse(g.save())}
  } finally { g.free() }
}
test('32.66 | lane two bomb points change only beyond the row', () => {
  const s = deployed()
  s.clock.game_turn = 5
  s.planned = [{side:'axis',arrives:5,units:3}]
  assert.deepEqual(['C2117','C2116','C2115'].map(hex => {
    for (const p of Object.values(s.pieces)) if (p.side==='cw' && p.kind==='hq') p.location = {hex}
    const shot = arrive(s).events.find(e => e['convoy-bombed'])['convoy-bombed']
    assert.equal(shot.lane,2)
    return shot.bomb_points
  }),r.bombs)
})
test('20.3 | an eliminated road unit returns in the sixth later stage', () => {
  const s = deployed('operation-crusader')
  const id = 'unit:cw:1-sarc'
  s.pieces[id].location = 'eliminated'
  s.pieces[id].toe = 0
  s.construction_lost = {[id]:{game_turn:60,opstage:1}}
  s.clock.stage = 1
  assert.deepEqual([61,62].map(turn => {
    s.clock.game_turn = turn
    const {events,save} = arrive(s)
    const back = events.some(e => e.arrived?.pieces.includes(id))
    assert.equal(save.pieces[id].toe,Number(back))
    assert.equal(Boolean(save.construction_lost?.[id]),!back)
    return back
  }),r.back)
})

const hq = 'unit:cw:11-in-hq', tank = 'unit:cw:1-rtr'
const at = 'unit:it:1st-libyan-anti-tank-coy', foe = 'unit:it:viii-libyan-bn'
const assign = assignments => ({'assign-forces':{assignments}})
// Start at the sealed decision. Isolate the two stacks from adjacent units
// and give both sides a real supply unit. Native code pays the ammunition.
function combat(side) {
  const s = deployed()
  const troops = Object.values(s.pieces).filter(p => p.attached_to===hq).map(p => p.id)
  assert.deepEqual(troops.map(id => s.pieces[id].toe),[6,6,6])
  for (const p of Object.values(s.pieces)) if (p.location.hex)
    p.location.hex = p.side==='cw' ? 'D3615' : 'B1705'
  for (const id of [hq,...troops,tank,at,foe,'supply:axis:1','supply:cw:1']) {
    const p = s.pieces[id]
    p.location = {hex:p.side==='cw'?'C3824':'C3823'}
    if (!troops.includes(id)) delete p.attached_to
  }
  s.clock = {game_turn:1,stage:1,phase:'movement-combat',half:'A',segment:'force-assignment'}
  s.player_a = side
  s.cycle = 1
  s.pending = {sealed:{step:'assign-forces',waiting:side==='cw'?['cw','axis']:['axis','cw']}}
  s.modules.loss_choices = false
  s.combat.forward = [at]
  return {s,troops}
}
test('8.37 | anti-armour fire at tanks on clear ground takes the fort shift', t => {
  const {s} = combat('axis')
  assert.deepEqual([0,1,2].map(level => {
    s.fortifications = level ? {C3824:level} : {}
    const g = reopen(t,JSON.stringify(s))
    issue(g,'axis',assign([{piece:at,anti_armour:[{target:'C3824',points:2}]}]))
    const events = issue(g,'cw',assign([{piece:tank,close_assault:[{points:7}]}]))
    return events.find(e => e['anti-armour'])['anti-armour'].shift
  }),r.fort)
})
test('15.53 | at ten raw points, two battalions below half cost two shifts', t => {
  const {s,troops} = combat('cw')
  const target = 'C3823'
  const commits = [[6,6,6],[6,6,2],[4,3,3],[6,2,2],[2,2,2]]
  const shifts = commits.map(n => {
    const g = reopen(t,JSON.stringify(s))
    issue(g,'cw',assign(troops.map((piece,i) => ({piece,close_assault:[{target,points:n[i]}]}))))
    issue(g,'axis',assign([{piece:foe,close_assault:[{points:5}]}]))
    const a = issue(g,'cw',{assault:{target}}).find(e => e.assault).assault
    assert.equal(a.attacker_raw,n.reduce((a,b) => a+b))
    assert.equal(a.defender_raw,5)
    // Remove the two-to-one advantage for the first four attacks.
    return a.shifts - (a.attacker_raw>=2*a.defender_raw ? 2 : 0)
  })
  assert.deepEqual(shifts,r.size.map(size => size==='brigade' ? 5 : 3))
})

const malta = ['M0802','M0704','M0604','M0505','M0506','M0805']
test('44.11 | early scenario has five levels across the six Malta sites', t => {
  const air = campaign(t,'grazianis-offensive').state.air
  assert.deepEqual(malta.map(id => air.cw.bases[id].maximum),r.late)
  assert.equal(malta.reduce((total,id) => total+air.cw.bases[id].capacity,0),r.early.reduce((a,b) => a+b))
})

// Explicit audit mode. These comparisons can change as later fixes land.
// A difference is printed with both vectors so it cannot certify parity.
if (process.env.SANDFRONT_DELTAS) test('Compare Malta and flak setup with R', t => {
  const report = (key,native) => t.diagnostic(JSON.stringify({key,native,R:r[key]}))
  const setup = campaign(t,'grazianis-offensive').state.air
  report('early',malta.map(id => setup.cw.bases[id].capacity))
  const early = setup.axis.bases
  report('flak',['Tunis','Gabes','Tripoli','Tripolitania'].map(id => early[id]?.aa ?? null))
  const late = campaign(t,'the-last-chance').state.air.cw.bases
  report('late',malta.map(id => late[id]?.capacity ?? null))
})

test('19.8 and 62.33 | Crusader facilities and GT75 Axis gun eligibility', t => {
  const crusader = campaign(t,'operation-crusader',5n)
  const bases = crusader.state.air.cw.bases
  assert.deepEqual(['Port Said','Kabrit','Abu Seier','Fayid','Ismailia','Deversoir','Ethiopia']
    .map(id => bases[id]?.maximum ?? 0),r.fields)
  const s = JSON.parse(crusader.save())
  const officer = 'unit:de:155-schutzen-regt-hq'
  const p = s.sandfront.production.axis
  p.orders.de12 = Object.fromEntries(Array.from({length:8},(_,i) => [45+i,1]))
  p.stocks.push({uid:++p.serial,id:'de12',n:8,hex:s.pieces[officer].location.hex,ready:160,recipient:officer})
  const prepared = reopen(t,JSON.stringify(s))
  for(let i=0;i<18 && view(prepared).clock.phase!=='organisation';i++) {
    const v = view(prepared)
    issue(prepared,v.to_act,v.support?{campaign:'end'}:{'declare-initiative':{player_a:'axis'}})
  }
  const started = JSON.parse(prepared.save())
  // Opening at GT57 can skip replacement if no guns are eligible then.
  // Restore the same decision on both sides of the date boundary.
  started.sandfront.production.axis = p
  const queue = started.sandfront.queue
  if (queue[0].phase!=='replacement') queue.unshift({...queue[0],phase:'replacement'})
  assert.deepEqual([74,75].map(turn => {
    started.clock.game_turn = turn
    for (const item of started.sandfront.queue) item.turn = turn
    const g = reopen(t,JSON.stringify(started))
    const v = view(g)
    assert.equal(v.clock.phase,'organisation')
    assert.equal(v.clock.game_turn,turn)
    const cmd = 'guns-de12-'+officer+'-3'
    assert.equal(v.support.phase,'replacement')
    assert.equal(Boolean(g.board.gun_room[officer]),turn===75)
    if(!v.support.commands.some(x => x.id===cmd)) return false
    return issue(g,'axis',{campaign:cmd}).some(e => e.absorbed?.points===3)
  }),r.guns)
})

test('20.66 | buy a full half of German reconnaissance on each available date', () => {
  const P = globalThis.SandProduction
  const c = {scenario:'campaign-game',group:1,side:'axis',turn:48,stage:1,phase:'production',
    view:{pieces:{},replacement_room:{}},emit(){},effect(){},roll:()=>2}
  c.logistics = globalThis.SandLogistics.create(c)
  c.convoys = globalThis.SandConvoys.create(c)
  c.production = P.create(c)
  assert.deepEqual([48,49,50,51].map(turn => {
    c.turn = turn
    P.begin(c)
    const ok = P.options(c).some(x => x.id==='buy-de1-2')
    if(ok) P.act(c,'buy-de1-2')
    P.finish(c)
    return ok
  }),r.limits)
})
