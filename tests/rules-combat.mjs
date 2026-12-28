import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {test} from 'node:test'
import {Game,LandOrders} from '../land-runtime.mjs'
import {issue,view,roundTrip} from './video-tools.mjs'

const r = {
  surrender:[false,false,false,true], noRating:'15.29',
  mixed:[
    [0,0,0].map(spent=>({surrender:true,spent,f106a:0})),
    [1,2,2].map(spent=>({surrender:false,spent,f106a:2*spent}))
  ],
  separate:'15.29',
  morale:[1,-3,-3,1], mine:[1,1,0,0,0], back:[false,true], loss:[1,0]
}
const rules = process.env.SANDFRONT_RULES
if (rules) test('R 3a7317f | reproduce dry defence, placement and morale outcomes', () => {
  const git = (...args) => execFileSync('git',['-C',rules,...args],{encoding:'utf8'}).trim()
  assert.equal(git('rev-parse','HEAD'),'3a7317f801a2e5466500f9679fcfa5083a1d14fc')
  assert.equal(git('status','--porcelain','--','R','NAMESPACE','data','inst/variants'),'')
  const file = fileURLToPath(new URL('../audit/2026-12-28-combat/probe.R',import.meta.url))
  const live = execFileSync(process.env.RSCRIPT || 'Rscript',['--vanilla',file,rules],{encoding:'utf8'})
  assert.deepEqual(JSON.parse(live),r)
})

const hq = 'unit:cw:11-in-hq', bn = 'unit:cw:1-6-rajrf', tank = 'unit:cw:1-rtr'
const at = 'unit:it:1st-libyan-anti-tank-coy', foe = 'unit:it:viii-libyan-bn'
const target = 'C3823', from = 'C3824'
const assign = assignments => ({'assign-forces':{assignments}})
const attack = (piece=bn,points=6) => assign([{piece,close_assault:[{points,target}]}])
const defend = assign([{piece:foe,close_assault:[{points:5}]}])
const assault = {assault:{target}}
const baseline = (() => {
  const g = Game.newGame('campaign-game',5n)
  try {
    LandOrders.deploy(g)
    return JSON.parse(g.save())
  } finally { g.free() }
})()

// Isolate the engagement from other stacks. Keep the original weapons and
// paid supply loads except for the explicit mine-clearing tank comparison.
function setup({dry=false,guns=false,weapon}={}) {
  const s = structuredClone(baseline)
  for (const p of Object.values(s.pieces)) if (p.location.hex)
    p.location.hex = p.side==='cw' ? 'D3615' : 'B1705'
  const ids = [foe,'supply:cw:1',...(weapon?[tank]:[hq,bn])]
  if (!dry) ids.push('supply:axis:1')
  if (guns) ids.push(at)
  for (const id of ids) {
    const p = s.pieces[id]
    p.location = {hex:p.side==='cw'?from:target}
    if (id!==bn) delete p.attached_to
  }
  if (weapon) s.pieces[tank].weapons = [{weapon,points:7}]
  s.pieces[hq].morale = 2
  s.pieces[bn].morale = -2
  s.pieces[foe].morale = 0
  s.clock = {game_turn:1,stage:1,phase:'movement-combat',half:'A',
    segment:guns?'position-determination':'force-assignment'}
  s.player_a = 'cw'
  s.cycle = 1
  s.pending = {sealed:{step:guns?'gun-positions':'assign-forces',waiting:['cw','axis']}}
  s.modules.loss_choices = false
  return s
}
function play(s,fn) {
  const g = Game.load(JSON.stringify(s))
  try { return fn(g) } finally { g.free() }
}
function exchange(g,order=attack()) {
  issue(g,'cw',order)
  const reveal = issue(g,'axis',defend)
  assert.ok(!reveal.some(e => e.surrendered))
  assert.equal(JSON.parse(g.save()).pieces[foe].toe,5)
}
test('15.15, 15.21 | a dry garrison surrenders only to a committed assault', () => {
  const observed = []
  for (const dry of [false,true]) for (const commit of [false,true]) play(setup({dry}),g => {
    exchange(g,commit ? attack() : assign([]))
    if (!commit) {
      assert.equal(view(g).clock.segment,'reserve-release')
      const before = g.save()
      assert.ok(JSON.parse(g.apply('cw',JSON.stringify(assault))).illegal)
      assert.ok(g.save()===before)
      observed.push(false)
    } else {
      const events = issue(g,'cw',assault)
      const captives = events.find(e => e.surrendered)?.surrendered.pieces
      observed.push(Boolean(captives))
      if (dry) {
        assert.deepEqual(captives,[foe])
        assert.ok(!events.some(e => e.assault || e['die-rolled']))
      } else assert.ok(events.some(e => e.assault))
    }
  })
  assert.deepEqual(observed,r.surrender)
})

test('15.29 | Scorpions cannot force surrender by committing zero offensive strength', () => {
  for (const weapon of ['A9','Scorpion']) play(setup({dry:true,weapon}),g => {
    const offered = JSON.parse(g.sealedOptions('cw')).ok['assign-forces'].units
      .find(x => x.piece===tank)?.close_assault_targets ?? []
    const order = attack(tank,7)
    if (weapon==='A9') {
      assert.ok(offered.includes(target))
      exchange(g,order)
      assert.ok(issue(g,'cw',assault).some(e => e.surrendered))
    } else {
      const before = g.save()
      const result = JSON.parse(g.apply('cw',JSON.stringify(order)))
      assert.equal(result.illegal?.case,r.noRating)
      assert.ok(!offered.includes(target))
      assert.ok(g.save()===before)
    }
  })
})

test('15.29 | a saved assignment with no rated points left resolves without combat', () => {
  const s = play(setup({dry:true,weapon:'A9'}),g => {
    exchange(g,attack(tank,7))
    return JSON.parse(g.save())
  })
  s.pieces[tank].weapons = [{weapon:'Scorpion',points:7}]
  play(s,g => {
    const events = issue(g,'cw',assault)
    assert.deepEqual(events,[])
    const after = JSON.parse(g.save())
    assert.deepEqual(after.pieces[foe],s.pieces[foe])
    assert.deepEqual(after.pieces['supply:cw:1'].load,s.pieces['supply:cw:1'].load)
    assert.deepEqual(after.rng,s.rng)
    assert.ok(!after.combat.assaults?.[target])
    roundTrip(g)
    issue(g,'cw','pass')
  })
})

function shifts(s) {
  return play(s,g => {
    exchange(g)
    const a = issue(g,'cw',assault).find(e => e.assault).assault
    assert.deepEqual([a.attacker_raw,a.defender_raw],[6,5])
    return a.shifts
  })
}
const relative = xs => xs.map(x => x-xs[0])
test('26.26 | only a defender-owned minefield shifts the assault on either side', () => {
  const trials = [null,[target,'cw'],[target,'axis'],[from,'axis']]
  const native = trials.map(mine => {
    const s = setup()
    if (mine) s.minefields = {[mine[0]]:{side:mine[1],real:true}}
    return shifts(s)
  })
  assert.deepEqual(relative(native),relative(r.mine.slice(0,4)))
  assert.equal(r.mine[4],r.mine[1]-1)
})

test('15.84 | exposed anti-tank guns lose points even without a defensive commitment', () => {
  const losses = [true,false].map(front => play(setup({guns:true}),g => {
    issue(g,'cw',{'gun-positions':{forward:[]}})
    const events = issue(g,'axis',{'gun-positions':{forward:front?[at]:[]}})
    const placement = events.find(e => e['gun-positions-set']?.side==='axis')['gun-positions-set']
    assert.equal(placement.forward.includes(at),front)
    issue(g,'axis','pass')
    exchange(g)
    const losses = issue(g,'cw',assault).filter(e => e.losses?.piece===at)
    return losses.reduce((n,e) => n+e.losses.points,0)
  }))
  assert.equal(losses[0],r.loss[0])
  // F123 remains different. Omitting the unit here leaves it back,
  // which only B allows in R. Do not mistake this for a test of F119 B.
  assert.equal(losses[1],0)
  assert.deepEqual(r.back,[false,true])
})

test('17.1 | borrowed battalion follows F124 B in the current game', () => {
  const native = ['assigned','borrowed','detached'].map(status => {
    const s = setup()
    assert.equal(s.pieces[bn].parent,hq)
    assert.equal(s.pieces[bn].attached_to,hq)
    if (status!=='assigned') s.pieces[bn].parent = 'unit:cw:5-in-hq'
    if (status==='detached') delete s.pieces[bn].attached_to
    return shifts(s)
  })
  // Compare the change in morale while holding strength and dice fixed.
  const [assigned,borrowed,detached,other] = r.morale
  assert.deepEqual(relative(native),relative([assigned,other,detached]))
  assert.equal(borrowed-assigned,-4)
})

function joint(dry){
  const s=setup({dry})
  Object.assign(s.pieces[tank],{location:{hex:from},weapons:[{weapon:'Scorpion',points:7}]})
  delete s.pieces[tank].attached_to
  return s
}
function plot(pieces,other=target){
  return assign(pieces.map(piece=>({piece,close_assault:[{
    points:piece===tank?7:6,target:piece===tank?other:target
  }]})))
}
test('15.29 | infantry alone and mixed with Scorpions in either order assault the same hex',()=>{
  for(const [i,dry] of [true,false].entries()){
    for(const [j,ids] of [[bn],[bn,tank],[tank,bn]].entries())play(joint(dry),g=>{
      const ammo=()=>JSON.parse(g.save()).pieces['supply:cw:1'].load.ammo
      const before=ammo()
      exchange(g,plot(ids))
      assert.equal(ammo(),before)
      roundTrip(g)
      const events=issue(g,'cw',assault)
      const ref=r.mixed[i][j]
      assert.equal(events.some(e=>e.surrendered),ref.surrender)
      const charged=before-ammo()
      if(dry){
        // R returns before spending even with F106 A. The game charges
        // before checking the defender's supply. Keep that difference visible.
        assert.deepEqual([ref.spent,ref.f106a],[0,0])
        assert.equal(charged,r.mixed[1][j].f106a)
        assert.ok(!events.some(e=>e.assault || e['die-rolled']))
      }else{
        assert.equal(events.find(e=>e.assault).assault.attacker_raw,6)
        assert.equal(charged,ref.f106a)
        assert.equal(charged,2*ref.spent)
      }
    })
  }
})

test('15.29 | a positive attack against a different hex cannot cover a zero attack',()=>{
  for(const ids of [[bn,tank],[tank,bn]]){
    const s=joint(true)
    const other='C3825'
    s.pieces[at].location={hex:other}
    play(s,g=>{
      const before=g.save()
      const result=JSON.parse(g.apply('cw',JSON.stringify(plot(ids,other))))
      assert.equal(result.illegal?.case,r.separate,JSON.stringify(result))
      assert.ok(before===g.save())
      // Control that both destinations can be attacked by the rated unit.
      const options=JSON.parse(g.sealedOptions('cw')).ok['assign-forces'].units
      const targets=options.find(row=>row.piece===bn).close_assault_targets
      assert.ok(targets.includes(target)&&targets.includes(other))
    })
  }
})
