// Run with node --test test-engine.mjs. No files, network or model required.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import './engine.js'

const { newGame, legal, apply, replay, validate, brief, supplyMap, mp, unitAt,
  income, rate, adjacent, road, hexes } = globalThis.Sand
const unit = (s, id) => s.units.find(u => u.id === id)
const order = (s, id) => legal(s).find(a => a.id === id)
const play = (s, ...ids) => ids.reduce(apply, s)

// Small positions isolate a single rule. Replay tests use unmodified campaigns.
function position(locations) {
  const s = newGame()
  s.units = s.units.filter(u => Object.hasOwn(locations, u.id))
  for (const u of s.units) u.at = locations[u.id]
  return s
}

test('Land links are reciprocal and the coast road connects both headquarters', () => {
  for (const p of Object.keys(hexes)) {
    assert.ok(adjacent(p).length <= 6)
    assert.ok(!adjacent(p).includes(p))
    for (const q of adjacent(p)) assert.ok(adjacent(q).includes(p))
  }
  assert.deepEqual([road[0], road.at(-1)], ['A4', 'N4'])
  for (let i = 1; i < road.length; i++) assert.ok(adjacent(road[i - 1]).includes(road[i]))
})

test('Movement pays for entered terrain, avoids occupied hexes and permits one follow-up attack', () => {
  const s = newGame()
  assert.equal(order(s, 'X1.move.E4').cost, 1)
  assert.equal(order(s, 'X1.move.E6').cost, 3)
  assert.equal(order(s, 'X1.move.F5').cost, 2)
  assert.equal(order(s, 'X1.move.D4'), undefined) // friendly motorised unit
  const advance = order(s, 'X1.move.G5')
  assert.deepEqual(advance.path, ['F5', 'G5'])
  assert.equal(advance.fuel, 2)
  const next = apply(s, advance.id)
  assert.equal(next.cp, 6)
  assert.equal(next.pool.axis.fuel, 12)
  assert.deepEqual(legal(next).filter(a => a.unit === 'X1').map(a => a.id), ['X1.attack.H5'])
  const fought = apply(next, 'X1.attack.H5')
  assert.equal(fought.cp, 5)
  assert.equal(fought.pool.axis.ammo, 11)
  assert.equal(unit(fought, 'X1').hp, 8)
  assert.equal(unit(fought, 'B5').hp, 5)
  assert.ok(!legal(fought).some(a => a.unit === 'X1'))
})

test('Entering an enemy zone halts travel and empty threatened hexes cannot relay supply', () => {
  const clear = position({ X4: 'D4', B1: 'N4' })
  assert.deepEqual(order(clear, 'X4.move.F4').path, ['E4', 'F4'])
  const contested = position({ X4: 'D4', B1: 'F5' })
  assert.ok(order(contested, 'X4.move.E4'))
  assert.equal(order(contested, 'X4.move.F4'), undefined)
  const map = supplyMap(contested, 'axis')
  assert.ok(map.has('E4') && !map.has('F4') && !map.has('F5'))
  const reinforced = apply(contested, 'X4.move.E4')
  assert.ok(supplyMap(reinforced, 'axis').has('F4'))
})

test('Hostile objectives stop movement and capturing a port immediately extends supply', () => {
  const s = position({ X4: 'D4', B1: 'N4' })
  assert.equal(order(s, 'X4.move.H5').cost, 4)
  assert.equal(order(s, 'X4.move.I5'), undefined)
  assert.ok(!supplyMap(s, 'axis').has('K5'))
  const advanced = apply(s, 'X4.move.H5')
  assert.equal(advanced.owner.H5, 'axis')
  assert.ok(supplyMap(advanced, 'axis').has('K5'))
  assert.equal(income(advanced, 'axis').supply, 5)
  assert.equal(income(advanced, 'allies').supply, 4)
  assert.deepEqual(advanced.score, { axis: 0, allies: 0 })
})

test('An empty friendly port in an enemy zone still supplies six points through an empty hostile site', () => {
  const s = position({ X1: 'E5', B1: 'C3' })
  // D3 is adjacent to C3. Its route D4 E4 F4 G4 H5 I5 crosses Allied Tobruk.
  const map = supplyMap(s, 'axis')
  assert.equal(s.owner.H5, 'allies')
  assert.ok(map.has('I5') && !map.has('J5'))
  s.owner.D3 = 'allies'
  assert.ok(!supplyMap(s, 'axis').has('I5'))
})

test('Capture of a headquarters wins immediately even if the enemy still has troops', () => {
  const s = position({ X1: 'N5', B1: 'I7' })
  const final = apply(s, 'X1.move.N4')
  assert.equal(final.over.winner, 'axis')
  assert.equal(final.owner.N4, 'axis')
  assert.deepEqual(legal(final), [])
  assert.throws(() => apply(final, 'end'))
})

test('Support, entrenchment, losses and city cover adjust combat predictions', () => {
  const s = position({ X1: 'G5', X6: 'G4', X7: 'G6', B5: 'H5' })
  const assault = () => order(s, 'X1.attack.H5')
  assert.equal(assault().support, 2)
  assert.equal(assault().damage, 6)
  unit(s, 'B5').dug = true
  unit(s, 'X1').dug = true
  unit(s, 'X1').hp = 7
  assert.equal(assault().protection, 3)
  assert.equal(assault().damage, 3)
  assert.equal(assault().counter, 1)
  assert.equal(order(s, 'X7.fire.H5').damage, 3)
  assert.equal(order(s, 'X7.fire.H5').counter, 0)
})

test('Ridge and rough terrain stack with entrenchment, and isolation weakens assaults', () => {
  const s = position({ X1: 'E5', B1: 'E6' })
  unit(s, 'B1').dug = true
  assert.equal(order(s, 'X1.attack.E6').protection, 4)
  assert.equal(order(s, 'X1.attack.E6').damage, 1)
  unit(s, 'B1').at = 'D5'
  assert.ok(!supplyMap(s, 'axis').has('E5'))
  assert.equal(order(s, 'X1.attack.D5').protection, 3)
  assert.equal(order(s, 'X1.attack.D5').damage, 1)
})

test('A decisive assault avoids return fire and occupies the objective', () => {
  const s = position({ X1: 'G5', B5: 'H5' })
  unit(s, 'B5').hp = 1
  unit(s, 'X1').dug = true
  const won = apply(s, 'X1.attack.H5')
  assert.equal(unitAt(won, 'H5').id, 'X1')
  assert.equal(unit(won, 'X1').hp, 10)
  assert.equal(unit(won, 'X1').dug, false)
  assert.equal(won.owner.H5, 'axis')
  assert.equal(won.score.axis, 2)
  assert.equal(won.over.winner, 'axis')
})

test('Return fire can eliminate the attacker and award points to the defending side', () => {
  const s = position({ X1: 'E5', B1: 'F5' })
  unit(s, 'X1').hp = 1
  const lost = apply(s, 'X1.attack.F5')
  assert.equal(unit(lost, 'X1'), undefined)
  assert.equal(lost.score.allies, 2)
  assert.equal(lost.over.winner, 'allies')
})

test('Artillery cannot fire after moving or advance after a kill', () => {
  const s = position({ X7: 'E4', B5: 'H5', B1: 'N4' })
  const moved = apply(s, 'X7.move.F4')
  assert.ok(!legal(moved).some(a => a.unit === 'X7'))
  unit(s, 'B5').hp = 1
  const fired = apply(s, 'X7.fire.H5')
  assert.equal(fired.pool.axis.ammo, 10)
  assert.equal(unit(fired, 'X7').at, 'E4')
  assert.equal(unitAt(fired, 'H5'), undefined)
  assert.equal(fired.owner.H5, 'allies')
  assert.equal(fired.score.axis, 2)
})

test('A single air strike per side turn costs fuel and ammunition', () => {
  const s = apply(newGame(), 'air.H5')
  assert.deepEqual(s.pool.axis, { fuel: 12, ammo: 10, supply: 10 })
  assert.ok(!legal(s).some(a => a.kind === 'air'))
  assert.ok(legal(apply(s, 'end')).some(a => a.kind === 'air'))
})

test('Isolation reduces movement, prevents refit and costs strength at own turn start', () => {
  const s = position({ X1: 'M9', B1: 'N4' })
  unit(s, 'X1').hp = 1
  assert.equal(mp(s, unit(s, 'X1')), 3)
  assert.equal(order(s, 'X1.refit'), undefined)
  const waiting = apply(s, 'end')
  assert.equal(unit(waiting, 'X1').hp, 1)
  const lost = apply(waiting, 'end')
  assert.equal(lost.over.winner, 'allies')
  assert.deepEqual(lost.score, { axis: 4, allies: 6 })
})

test('Refitting is capped, and digging in lasts until the unit moves', () => {
  const s = newGame()
  unit(s, 'X1').hp = 9
  const refitted = apply(s, 'X1.refit')
  assert.equal(unit(refitted, 'X1').hp, 10)
  assert.equal(refitted.pool.axis.supply, 8)
  assert.ok(!legal(refitted).some(a => a.unit === 'X1'))
  const next = play(s, 'X1.dig', 'end', 'end')
  assert.ok(unit(next, 'X1').dug)
  assert.equal(order(next, 'X1.dig'), undefined)
  assert.ok(!unit(apply(next, 'X1.move.E4'), 'X1').dug)
})

test('Heat increases vehicle fuel, storms reduce range and movement and ground aircraft', () => {
  const s = position({ X7: 'E4', X1: 'G4', X6: 'F4', B5: 'H5', B1: 'G5' })
  assert.ok(order(s, 'X7.fire.H5'))
  assert.equal(order(s, 'X1.attack.H5').damage, 4)
  const hot = newGame()
  hot.weather = 'Heat'
  assert.equal(order(hot, 'X1.move.E4').fuel, 2)
  assert.equal(order(hot, 'X6.move.E4').fuel, 0)
  s.weather = 'Sandstorm'
  assert.equal(order(s, 'X7.fire.H5'), undefined)
  assert.ok(order(s, 'X7.fire.G5'))
  assert.equal(mp(s, unit(s, 'X1')), 3)
  assert.equal(mp(s, unit(s, 'X6')), 2)
  assert.equal(order(s, 'X1.attack.H5').damage, 3)
  assert.ok(!legal(s).some(a => a.kind === 'air'))
})

test('Spent stocks and exhausted command points remove unaffordable actions', () => {
  const s = newGame()
  unit(s, 'X1').hp = 7
  s.pool.axis = { fuel: 0, ammo: 0, supply: 1 }
  assert.ok(!legal(s).some(a => a.fuel || a.ammo || a.supply))
  assert.ok(order(s, 'X6.move.E4'))
  const empty = play(s, ...s.units.filter(u => u.side === 'axis').map(u => u.id + '.dig'))
  assert.equal(empty.cp, 0)
  assert.deepEqual(brief(empty).legal, ['end'])
  assert.equal(apply(empty, 'end').cp, 7)
})

test('Objectives score after the Allies turn and resources replenish up to 18', () => {
  const waiting = play(newGame(), 'X2.move.F8', 'end')
  assert.equal(waiting.owner.F8, 'axis')
  assert.equal(rate(waiting, 'axis'), 5)
  assert.equal(waiting.score.axis, 0)
  assert.equal(waiting.pool.allies.supply, 10)
  const next = apply(waiting, 'end')
  assert.deepEqual(next.score, { axis: 5, allies: 4 })
  assert.equal(next.weather, 'Sandstorm')
  assert.deepEqual(next.pool.axis, { fuel: 17, ammo: 16, supply: 14 })
  const later = play(next, 'end', 'end')
  assert.deepEqual(later.pool.axis, { fuel: 18, ammo: 18, supply: 18 })
})

test('Round 18 uses the final objective tally, including a possible draw', () => {
  const ends = Array(36).fill('end')
  const tied = replay(1942, ends)
  assert.equal(tied.turn, 18)
  assert.deepEqual(tied.score, { axis: 72, allies: 72 })
  assert.equal(tied.over.winner, 'draw')
  const won = replay(1942, ['X2.move.F8', ...ends])
  assert.equal(won.over.winner, 'axis')
  assert.equal(won.score.axis, 90)
  assert.throws(() => replay(1942, [...ends, 'end']))
})

test('Brief, seed and order history reproduce identical state through combat and weather', () => {
  const ids = ['X2.move.F8', 'X1.move.G5', 'X1.attack.H5', 'air.H5', 'end', 'end']
  let s = newGame(1942)
  for (const id of ids) {
    const view = brief(s)
    assert.deepEqual(view.legal, legal(s).map(a => a.id))
    assert.ok(view.legal.includes(id))
    const original = structuredClone(s)
    const next = apply(s, id)
    assert.deepEqual(s, original)
    s = next
  }
  assert.deepEqual(replay(1942, ids), s)
  assert.equal(validate(JSON.parse(JSON.stringify(s))), true)
  s.pool.axis.ammo++
  assert.throws(() => validate(s))
})

test('Invalid seeds, wrong-side orders, extra moves and malformed histories are rejected', () => {
  for (const seed of [0, -1, '1', 1.5, 2147483648, NaN]) assert.throws(() => newGame(seed))
  for (const id of ['B1.dig', 'X1.move.N4', 'X1.move.A1', 'X1.refit', 'end ', null, {}])
    assert.throws(() => apply(newGame(), id))
  assert.throws(() => replay(1, ['X1.move.F5', 'X1.move.G5']))
  for (const ids of [null, 'end', [{}], ['x'.repeat(25)], Array(289).fill('end')])
    assert.throws(() => replay(1, ids))
})

test('Reordered JSON keys preserve saves while edits and injected fields fail', () => {
  const state = play(newGame(31037),'X7.fire.G7','end')
  const reordered = JSON.parse(JSON.stringify(state, (key,v) =>
    v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).reverse()) : v))
  assert.equal(validate(reordered),true)
  assert.throws(() => validate({...state,extra:true}))
  reordered.units[0].hp = 1
  assert.throws(() => validate(reordered))
})

test('The included language model replay reproduces the CLI save', async () => {
  const {readFile} = await import('node:fs/promises')
  await import('./rules.js')
  const s = JSON.parse(await readFile(new URL('./examples/llm-match.json',import.meta.url),'utf8'))
  assert.deepEqual(replay(globalThis.SampleMatch.seed,globalThis.SampleMatch.history),s)
  assert.equal(s.over.winner,'axis')
  assert.deepEqual(s.score,{axis:80,allies:43})
})

test('Every model brief preserves all legal IDs and forecasts over a real campaign', async () => {
  await import('./rules.js')
  const {seed,history} = globalThis.SampleMatch
  let s = newGame(seed), standardBytes = 0, compactBytes = 0
  for (const id of history) {
    const full = brief(s), small = Sand.modelBrief(s)
    assert.deepEqual(Object.keys(small.legal), full.legal)
    assert.ok(Object.hasOwn(small.legal, id))
    for (const [key,...fields] of [...full.moves,...full.attacks]) assert.deepEqual(small.legal[key],fields)
    standardBytes += Buffer.byteLength(JSON.stringify(full))
    compactBytes += Buffer.byteLength(JSON.stringify(small))
    s = apply(s,id)
  }
  assert.deepEqual(Sand.modelBrief(s).legal,{})
  assert.ok(compactBytes<standardBytes)
})

test('Batches protect both sides from stale orders without requiring metadata for manual play', () => {
  const s = newGame(), ids = ['X2.move.F8','end']
  const good = {side:'axis',turn:1,ply:0,ids}
  assert.deepEqual(Sand.applyBatch(s,good),Sand.applyBatch(s,ids))
  for (const fields of [{side:'allies'},{turn:2},{ply:1}])
    assert.throws(()=>Sand.applyBatch(s,{...good,...fields}),/Stale/)
  assert.deepEqual(s,newGame())
})
