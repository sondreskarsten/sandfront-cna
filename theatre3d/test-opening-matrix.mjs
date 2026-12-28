// Complement the offline browser checks with the actual deployment, ranked
// orders and save round trip for every playable scenario and either commander.
import assert from 'node:assert/strict'
import {Game, LandBatch, LandOrders} from '../land-runtime.mjs'

const scenarios = JSON.parse(Game.scenarios())
assert.ok(scenarios.length >= 9)
const variants = [
  ['combined', true],
  ['combined', false],
  ['land', false],
]

function firstDecision(save, human, mode) {
  const game = Game.load(save)
  try {
    for (let n = 0; n < 750; n++) {
      const view = JSON.parse(game.view())
      assert.ok(!view.pending?.['set-up'] && !view.over && view.to_act)
      if (view.to_act === human && !view.support) {
        assert.ok(!view.pending, 'unexpected interruption before first decision')
        assert.ok(['initiative-declaration', 'organisation'].includes(view.clock.phase), view.clock.phase)
        if (mode === 'combined') assert.ok(n > 0, 'opening support was not played')
        const raw = game.save(), copy = Game.load(raw)
        try {
          assert.ok(copy.save() === raw, 'position changed on Continue')
          assert.ok(copy.view() === game.view(), 'decision changed on Continue')
        } finally { copy.free() }
        return {first: view.clock.phase, n}
      }
      const [pick] = LandOrders.candidates(game, view)
      assert.ok(pick, 'no opening order available')
      const result = JSON.parse(game.apply(view.to_act, JSON.stringify(pick.order)))
      assert.ok(result.ok, JSON.stringify([pick.id, result.illegal]))
    }
    assert.fail('opening stalled')
  } finally { game.free() }
}

for (const [mode, naval] of variants) {
  for (const {slug} of scenarios) {
    const game = mode === 'land' ? Game.newGame(slug, 7n) : Game.combinedWithRail(slug, 7n, naval)
    let deployed
    try { deployed = LandBatch.deploy(game) } finally { game.free() }
    for (const human of ['axis', 'cw']) {
      try {
        const result = firstDecision(deployed.save, human, mode)
        console.log(JSON.stringify({mode, naval, name: slug, human, count: deployed.count, ...result}))
      } catch (cause) {
        throw Error(`Failed ${slug}, ${human}, ${mode}, naval rail ${naval}`, {cause})
      }
    }
  }
}
