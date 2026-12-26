// Run from the root with the shipped WASM. Print counts only, never a save or brief.
import assert from 'node:assert/strict'
import {readdirSync, readFileSync} from 'node:fs'
import {Game, LandOrders} from '../../land-runtime.mjs'

const saves = readdirSync('theatre3d').filter(x => /^(service-.*|units-example|journeys-example)\.json$/.test(x))
const scenarios = readdirSync('vendor/cna/data/scenarios').filter(x => x.endsWith('.json'))
const offered = new Map(), missing = new Map(), extra = new Map()
let decisions = 0, checked = 0, capped = 0, options = 0, suggested = 0
const increment = (map, key) => map.set(key, (map.get(key) || 0) + 1)
function check(game, name, steps) {
  try {
    let played = 0
    for (; played < steps; played++) {
      const view = game.view(), v = JSON.parse(view)
      if (v.over) break
      const before = game.save()
      const candidates = LandOrders.candidates(game, v)
      assert.equal(game.save() === before && game.view() === view, true, name + ' suggestion mutated game')
      const orders = candidates.map(x => x.order)
      const types = orders.map(o => typeof o === 'string' ? o : Object.keys(o)[0])
      assert.ok(orders.length, name + ' no candidates at ' + played)
      if (v.support) {
        const menu = new Set(orders.map(o => o.campaign))
        const unseen = v.support.commands.filter(x => !menu.has(x.id))
        checked++
        options += v.support.commands.length
        suggested += v.support.commands.length - unseen.length
        if (unseen.length) {
          capped++
          const trial = game.fork()
          try {
            const result = JSON.parse(trial.apply(v.to_act, JSON.stringify({campaign:unseen[0].id})))
            assert.ok(result.ok, name + ' omitted command rejected')
          } finally {trial.free()}
        }
      } else {
        // Use only options offered to this actor. Try one per action in an independent copy.
        const f = v.raider_formings?.[0]
        const hex = v.dummy_tank_options?.[0]
        for (const [key, payload] of [
          ['form-raider', f && {raider:f.raider, from:f.from}],
          ['place-dummy-tank', hex && {hex}],
          ['shift-parent', v.parent_shifts?.[0]]
        ]) {
          if (!payload) continue
          const trial = game.fork()
          try {
            const command = JSON.stringify({[key]:payload})
            assert.ok(JSON.parse(trial.apply(v.to_act, command)).ok, name + ' rejected ' + key)
            increment(offered,key)
            if (!types.includes(key)) increment(missing,key)
            else if (types[0] !== key) increment(extra,key)
          } finally {trial.free()}
        }
      }
      assert.ok(before === game.save() && view === game.view(), name + ' independent branch changed source')
      const answer = JSON.parse(game.apply(v.to_act, JSON.stringify(orders[0])))
      assert.ok(answer.ok, name + ' rejected suggestion ' + played)
      decisions++
    }
    const next = Game.load(game.save())
    try {
      assert.ok(next.save() === game.save() && next.view() === game.view(), name + ' round trip')
    } finally {next.free()}
    console.log(name, played)
  } finally {game.free()}
}
assert.equal(scenarios.length, 9)
for (const file of scenarios.sort()) {
  const game = Game.combinedGame(file.slice(0, -5), 7n)
  LandOrders.deploy(game)
  check(game, file, 48)
}
for (const file of saves.sort()) check(Game.load(readFileSync('theatre3d/' + file, 'utf8')), file, 1)
console.log({decisions, supportDecisions:checked, capped, options, suggested, offered, missing, lowerRanked:extra})
