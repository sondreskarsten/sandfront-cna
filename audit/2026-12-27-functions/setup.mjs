// Slower setup comparison for #95, separate from the ordinary offline tests.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {test} from 'node:test'
import {Game,LandOrders} from '../../land-runtime.mjs'

const r = {
  short:[70,275,60], crusader:[150,480,170], mines:[7,18,5,10],
  listed:'D2429 D2433 D2533 D2632 D2633 D2731 D2733 D2831 D2832 D2833 D2933 D3032 D3133 D3233'.split(' '),
  rough:['D2429','D2433','D2533']
}
if (process.env.SANDFRONT_RULES) test('R 15c342c printed-map setup', () => {
  const source = fileURLToPath(new URL('setup.R',import.meta.url))
  const live = JSON.parse(execFileSync(process.env.RSCRIPT || 'Rscript',
    ['--vanilla',source],{encoding:'utf8'}))
  assert.deepEqual(live,r)
})
for (const [slug,key,totals] of [
  ['short-campaign-game','short',[70,275,60]],
  ['operation-crusader','crusader',[150,480,170]]
]) test(slug+' | independent Commonwealth trucks by class', () => {
  const g = Game.combinedGame(slug,7n)
  try {
    LandOrders.deploy(g)
    const trucks = g.ctx().logistics.cw.trucks
    assert.ok(trucks.some(t => t.attached))
    const loose = trucks.filter(t => !t.attached)
    assert.deepEqual(r[key],totals)
    assert.deepEqual(['light','medium','heavy'].map(type =>
      loose.filter(t => t.type===type).reduce((sum,t) => sum+t.count,0)),r[key])
  } finally { g.free() }
})

test('§63.76–77 | listed mines, then decline or place the four optional dummies', () => {
  const g = Game.combinedGame('the-last-chance',7n)
  const count = fields => ['axis','cw'].flatMap(side => [false,true].map(real =>
    Object.values(fields).filter(x => x.side===side && x.real===real).length))
  let beforePass
  try {
    let placed = 0
    LandOrders.deploy(g,undefined,(side,order) => {
      if (side==='axis' && order?.['place-work']?.item.endsWith('minefield') && ++placed===21)
        beforePass = g.save()
    })
    const auto = JSON.parse(g.save())
    assert.deepEqual(count(auto.minefields),[3,18,5,10])
    const printed = auto.works_to_place.find(x => x.side==='axis' && x.minefields && x.index===1)
    assert.deepEqual(printed.placed.slice().sort(),r.listed)
    assert.equal(printed.real,11)
    const {hexes} = JSON.parse(readFileSync(new URL('../../vendor/cna/data/map/hexes.json',import.meta.url)))
    assert.ok(r.rough.length>0)
    assert.deepEqual(r.listed.filter(h => hexes.find(x => x.id===h).terrain==='rough'),r.rough)
  } finally { g.free() }
  const manual = Game.load(beforePass)
  try {
    const options = JSON.parse(manual.view()).work_options
    assert.equal(options.may_pass,true)
    assert.equal(options.required_left,0)
    for (const hex of ['C4001','C4002','C4506','C4605']) {
      assert.ok(options['dummy-minefield'].includes(hex))
      const order = {'place-work':{item:'dummy-minefield',hex}}
      const result = JSON.parse(manual.apply('axis',JSON.stringify(order)))
      assert.ok(result.ok,JSON.stringify(result.illegal))
    }
    // The branch starts on the Axis turn. Complete Commonwealth setup too.
    LandOrders.deploy(manual)
    assert.deepEqual(r.mines,[7,18,5,10])
    assert.deepEqual(count(JSON.parse(manual.save()).minefields),r.mines)
  } finally { manual.free() }
})
