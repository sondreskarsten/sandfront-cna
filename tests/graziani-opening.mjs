// Frozen ground moves from the 400a5429 opening, recorded with the native
// game. These establish specific sight lines, ammunition and truck targets
// for the accounting tests. The current computer is free to choose another
// approach in normal play and in test-computer-play.mjs.
import assert from 'node:assert/strict'

const routes = {
  7: [
    ["unit:it:2nd-libyan-infantry-hq", ["C4020", "C4021"]],
    ["unit:it:63rd-cirene-div-hq", ["C4220", "C4121", "C4122"]],
    ["unit:it:trivioli-2nd-regt-hq", ["C4320", "C4220", "C4121"]],
  ],
  18: [
    ["unit:it:2nd-libyan-infantry-hq", ["C4020", "C4021"]],
    ["unit:it:1st-libyan-infantry-hq", ["C3921", "C3821", "C3722", "C3723", "C3623", "C3524", "C3424", "C3425", "C3426", "C3427"]],
    ["unit:it:trivioli-2nd-regt-hq", ["C4221", "C4122"]],
  ],
}

export function grazianiOpening(seed) {
  const planned = routes[seed]
  assert.equal(planned.length, 3)
  let step = 0
  return (v, suggestion) => {
    // Halfaya Pass must say whether its zone reaches Sollum (10.16). It
    // declares none, and the march goes on from the hex it stopped in.
    if (v.pending?.['declare-zoc']?.hexes.includes('C3922')) return {'declare-zoc': {exerting: []}}
    const [last, route] = planned[step - 1] ?? []
    const left = last ? route.slice(route.indexOf(v.pieces[last]?.location.hex) + 1) : []
    if (left.length && step === 1 && v.to_act === 'axis' && !v.pending && v.clock.segment === 'movement')
      return {move: {pieces: [last], path: left}}
    if (v.to_act !== 'axis' || v.pending || v.support || v.clock.segment !== 'movement'
        || (!suggestion.move && suggestion !== 'end-segment') || step > planned.length) return suggestion
    if (step++ === planned.length) return 'end-segment'
    const [id, path] = planned[step - 1]
    return {move: {pieces: [id], path: [...path]}}
  }
}
