// Run with node --test test-land-bridge.mjs. Set LAND_BRIDGE_LONG_TEST=1
// to run every post-deployment decision of The Last Chance over loopback.
import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { gameServer, planLand } from './server.mjs'
import { Game, LandOrders, LandBatch, apply, brief } from './land-runtime.mjs'

const scenario = 'grazianis-offensive'
function deployed(t, slug = scenario) {
  const game = Game.newGame(slug, 7n)
  t.after(() => game.free())
  LandOrders.deploy(game)
  return game
}

async function listen(t, server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise(resolve => {
    server.close(resolve)
    server.closeAllConnections()
  }))
  return 'http://127.0.0.1:' + server.address().port
}

// Each mock is a separate loopback HTTP service. By default it follows the
// recommendation, but individual tests can queue faulty or alternate replies.
const recommended = b => ({ ids: [b.recommended], ply: b.ply, side: b.side })
async function endpoint(t) {
  const requests = [], replies = []
  const url = await listen(t, createServer(async (req, res) => {
    let input = ''
    for await (const part of req) input += part
    const { messages, model } = JSON.parse(input)
    const b = JSON.parse(messages[1].content)
    requests.push({ auth: req.headers.authorization, path: req.url, model, b, system: messages[0].content })
    const reply = (replies.shift() ?? recommended)(b)
    if (reply === null) {
      res.writeHead(429)
      return res.end('private provider error')
    }
    const content = typeof reply === 'string' ? reply : JSON.stringify(reply)
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ choices: [{ message: { content } }] }))
  }))
  return { requests, replies, url }
}

async function bridge(t) {
  const axis = await endpoint(t), cw = await endpoint(t)
  const env = {
    SANDFRONT_URL: axis.url + '/v1', SANDFRONT_MODEL: 'west', SANDFRONT_KEY: 'west-test',
    SANDFRONT_ALLIES_URL: cw.url, SANDFRONT_ALLIES_MODEL: 'east', SANDFRONT_ALLIES_KEY: 'east-test'
  }
  return { axis, cw, env, url: await listen(t, gameServer(env)) }
}

async function post(url, save, status = 200, headers = {}) {
  const res = await fetch(url + '/api/land', {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ save })
  })
  const result = await res.json()
  assert.equal(res.status, status, JSON.stringify(result))
  return result
}

// Optional end-to-end campaign. Every decision goes through the real server,
// a mock chat-completions endpoint and the same validation as a local client.
test('The Last Chance finishes over HTTP with two model controllers',
  { skip: !process.env.LAND_BRIDGE_LONG_TEST }, async t => {
    const game = deployed(t, 'the-last-chance')
    const { axis, cw, url } = await bridge(t)
    let count = 0
    for (;;) {
      const view = JSON.parse(game.view())
      if (!view.to_act) break
      assert.ok(++count <= 500, 'Campaign failed to terminate')
      const save = game.save()
      const batch = await post(url, save)
      assert.equal(batch.side, view.to_act)
      assert.equal(batch.ply, JSON.parse(save).log.length)
      apply(game, batch)
    }
    const result = brief(game)
    assert.ok(result.over)
    assert.equal(result.side, null)
    assert.deepEqual(result.legal, {})
    assert.match((await post(url, game.save(), 400)).error, /game over/i)
    assert.equal(axis.requests.length + cw.requests.length, count)
    for (const [side, { requests }] of Object.entries({ axis, cw })) {
      assert.ok(requests.length)
      assert.ok(requests.every(r => r.b.side === side))
    }
    t.diagnostic(JSON.stringify({ count, axis: axis.requests.length, cw: cw.requests.length, over: result.over }))
  })

test('Combined Last Chance finishes over HTTP with two model controllers',
  { skip: !process.env.COMBINED_BRIDGE_LONG_TEST }, async t => {
    const game=Game.combinedGame('the-last-chance',7n)
    t.after(()=>game.free())
    LandOrders.deploy(game)
    const { axis, cw, url } = await bridge(t)
    let count = 0
    for (;;) {
      const view = JSON.parse(game.view())
      if (!view.to_act) break
      assert.ok(++count <= 1500, 'Campaign failed to terminate')
      const save = game.save()
      const batch = await post(url, save)
      assert.equal(batch.side, view.to_act)
      assert.equal(batch.ply, JSON.parse(save).log.length+game.ply)
      apply(game, batch)
    }
    const result = brief(game)
    assert.ok(result.over)
    assert.equal(result.side, null)
    assert.deepEqual(result.legal, {})
    assert.match((await post(url, game.save(), 400)).error, /game over/i)
    assert.equal(axis.requests.length + cw.requests.length, count)
    for (const [side, { requests }] of Object.entries({ axis, cw })) {
      assert.ok(requests.length)
      assert.ok(requests.every(r => r.b.side === side))
      assert.ok(requests.some(r=>r.b.phase==='air'))
      assert.ok(requests.every(r=>!('rng' in r.b||'sandfront' in r.b||'pieces' in r.b)))
    }
    t.diagnostic(JSON.stringify({ count, axis: axis.requests.length, cw: cw.requests.length, over: result.over }))
  })

test('Land Game rejects whole stale, illegal and cross-seat batches without mutating the save', t => {
  const game = deployed(t)
  const { side, ply } = brief(game)
  assert.equal(side, 'axis')
  const start = game.save()
  const initiative = { 'declare-initiative': { player_a: 'axis' } }
  const failures = [
    [{ ids: [] }, /1 and 24/],
    [Array(25).fill('pass'), /1 and 24/],
    [{ ids: ['first-axis'], side: 'cw' }, /wrong commander/i],
    [{ ids: ['first-axis'], ply: ply - 1 }, /stale/i],
    [['first-axis', 'first-cw'], /order 2/i],
    [['first-axis', 'pass', 'pass'], /other side/i],
    [{ orders: [initiative, initiative] }, /§/],
    [{ orders: [initiative, 'pass', 'pass'] }, /other side/i]
  ]
  for (const [body, reason] of failures) {
    assert.throws(() => apply(game, body), reason)
    assert.ok(game.save() === start, 'A rejected batch changed the game')
  }
  const native = { orders: [initiative, 'pass'], side, ply }
  const keyed = { ids: ['first-axis', 'pass'], side, ply }
  assert.deepEqual(LandBatch.validate(game, keyed).map(x => x.order), native.orders)
  assert.ok(game.save() === start, 'Validation committed an order')
  assert.ok(apply(game, native).length)
  assert.equal(brief(game).side, 'cw')
  assert.equal(brief(game).ply, ply + 2)
  const after = game.save()
  assert.throws(() => apply(game, keyed), /stale/i)
  assert.ok(game.save() === after)
})

test('HTTP routes the current seat to its own provider and only sends the compact decision', async t => {
  const { url, axis, cw, env } = await bridge(t)
  const game = deployed(t)
  const status = await fetch(url + '/api/status')
  assert.equal(status.status, 200)
  assert.deepEqual(await status.json(), { axis: 'west', allies: 'east' })
  for (const client of [axis, axis, cw]) {
    const b = brief(game)
    const batch = await post(url, game.save())
    assert.deepEqual(batch, recommended(b))
    const { model, auth, path, b: payload } = client.requests.at(-1)
    assert.equal(model, client === axis ? 'west' : 'east')
    assert.equal(auth, 'Bearer ' + model + '-test')
    assert.equal(path, '/v1/chat/completions')
    assert.deepEqual(payload, b)
    for (const key of ['rng', 'save', 'pieces', 'log']) assert.ok(!(key in payload))
    if (client === cw) {
      // This host has its own URL but no key. It must not get the shared key.
      const { SANDFRONT_ALLIES_KEY, ...withoutKey } = env
      const anonymous = await listen(t, gameServer(withoutKey))
      assert.deepEqual(await post(anonymous, game.save()), batch)
      assert.equal(cw.requests.at(-1).auth, undefined)
    }
    apply(game, batch)
  }
  assert.equal(axis.requests.length, 2)
  assert.equal(cw.requests.length, 2)
  assert.equal(brief(game).side, 'axis')
})

test('HTTP retries only one invalid model answer and filters provider output', async t => {
  const { url, axis, cw } = await bridge(t)
  const game = deployed(t)
  const start = game.save()
  const b = brief(game)
  for (const bad of [
    () => 'invalid JSON',
    () => ({ ids: ['illegal-key'] }),
    () => ({ ids: ['first-axis', 'pass'] }),
    b => ({ ...recommended(b), side: 'cw' }),
    b => ({ ...recommended(b), ply: b.ply + 1 })
  ]) {
    const old = axis.requests.length
    axis.replies.push(bad, () => '```json\n{"ids":["first-cw"],"note":"private"}\n```')
    const batch = await post(url, start)
    assert.deepEqual(batch, { side: 'axis', ply: b.ply, ids: ['first-cw'] })
    assert.equal(axis.requests.length, old + 2)
    assert.match(axis.requests.at(-1).system, /previous choice was invalid/i)
    assert.deepEqual(axis.requests.at(-1).b, b)
  }
  const old = axis.requests.length
  axis.replies.push(() => 'private error', () => ({ ids: ['bad'] }), () => null)
  const invalid = await post(url, start, 502)
  assert.match(invalid.error, /two invalid/i)
  assert.doesNotMatch(invalid.error, /private/)
  assert.equal(axis.requests.length, old + 2)
  const refused = await post(url, start, 502)
  assert.match(refused.error, /HTTP 429/)
  assert.doesNotMatch(refused.error, /private/)
  assert.equal(axis.requests.length, old + 3)
  assert.equal(cw.requests.length, 0)
})

test('HTTP rejects missing or malformed saves and requests outside the local JSON interface', async t => {
  const { url, axis, cw } = await bridge(t)
  const game = deployed(t)
  for (const save of [undefined, {}, 'not json', '{}']) await post(url, save, 400)
  await post(url, game.save(), 415, { 'content-type': 'text/plain' })
  await post(url, game.save(), 403, { origin: 'https://other.example' })
  const empty = await listen(t, gameServer({}))
  assert.deepEqual(await (await fetch(empty + '/api/status')).json(), { axis: null, allies: null })
  assert.match((await post(empty, game.save(), 503)).error, /no model configured/i)
  assert.equal(axis.requests.length + cw.requests.length, 0)
})

// Spawn the shipped CLI without a shell. Never inherit real provider settings.
const executable = fileURLToPath(new URL('./land.mjs', import.meta.url))
const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^SANDFRONT_/i.test(k)))
function command(args, env = {}, expectedExit = 0) {
  const options = {
    windowsHide: true, timeout: 60000, maxBuffer: 4 * 1024 * 1024,
    env: { ...cleanEnv, ...env }
  }
  return new Promise((resolve, reject) => {
    execFile(process.execPath, [executable, ...args], options, (error, stdout, stderr) => {
      try {
        assert.equal(error?.code ?? 0, expectedExit, args[0] + ' ' + (stderr || stdout).slice(0, 350))
        resolve(JSON.parse(stdout))
      } catch (cause) { reject(cause) }
    })
  })
}

test('CLI lists playable scenarios and resolves rule searches', async () => {
  const { rules, scenarios } = await command(['list'])
  assert.equal(rules, Game.rulesCommit())
  assert.deepEqual(scenarios, JSON.parse(Game.scenarios()))
  assert.ok(scenarios.some(x => x.slug === scenario))
  const rule = await command(['rule', '60.22'])
  assert.match(rule.title, /Graziani/)
  assert.ok((await command(['search', 'Graziani'])).some(x => x.key === rule.key))
})

async function scratch(t) {
  const dir = await mkdtemp(join(tmpdir(), 'sandfront-land-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return { file: join(dir, 'test game.json'), body: join(dir, 'new orders.json') }
}

test('CLI saves, stops at human seats, runs model orders, previews and executes a native move', async t => {
  const { env, axis, cw } = await bridge(t)
  const { file, body } = await scratch(t)
  const cli = (op, ...args) => command([op, file, ...args], env)
  const fail = (op, ...args) => command([op, file, ...args], env, 1)
  const saved = () => readFile(file, 'utf8')
  const manual = await cli('new', scenario, '7', '--manual','--land')
  assert.equal(manual.pending, 'set-up')
  assert.equal(manual.ply, 0)
  const start = await saved()
  assert.match((await fail('new', scenario, '8')).error, /EEXIST|exists/i)
  assert.ok(await saved() === start)
  const ready = await cli('deploy')
  assert.equal(ready.phase, 'initiative-declaration')
  assert.ok(ready.ply > 0)
  assert.deepEqual(await cli('brief'), ready)
  const before = await saved()
  const illegal = { side: ready.side, ply: ready.ply, ids: [ready.recommended, 'bad'] }
  assert.match((await fail('play', JSON.stringify(illegal))).error, /order 2/i)
  assert.ok(await saved() === before)
  const handover = await cli('run', '10', '--axis=model', '--cw=human')
  assert.equal(handover.side, 'cw')
  assert.equal(handover.ply, ready.ply + 2)
  assert.deepEqual(axis.requests.map(r => r.b.ply), [ready.ply, ready.ply + 1])
  assert.equal(cw.requests.length, 0)
  const unchanged = await saved()
  assert.match((await fail('play', JSON.stringify(recommended(ready)))).error, /stale/i)
  assert.deepEqual(await cli('run', '10', '--cw=human'), handover)
  assert.ok(await saved() === unchanged)
  let reserve = await cli('run', '10', '--cw=model', '--axis=human')
  assert.equal(reserve.side, 'axis')
  assert.equal(reserve.pending, 'fleet-strike')
  while (reserve.phase === 'cw-fleet') reserve = await cli('play', JSON.stringify(recommended(reserve)))
  assert.equal(reserve.side, 'axis')
  assert.equal(reserve.phase, 'reserve-designation')
  assert.deepEqual(cw.requests.map(r => r.b.ply), [handover.ply])
  const movement = await cli('run', '1')
  assert.equal(movement.phase, 'movement-combat')
  const original = await saved()
  const game = Game.load(original)
  t.after(() => game.free())
  const moves = c => c.order.move && JSON.parse(game.preview(movement.side, JSON.stringify(c.order))).ok?.some(e => e.moved)
  const { order } = LandOrders.candidates(game).find(moves)
  const { pieces, path } = order.move
  const view = await cli('inspect')
  assert.equal(view.to_act, movement.side)
  assert.equal(view.clock.phase, movement.phase)
  assert.ok(view.pieces[pieces[0]])
  assert.ok(!('log' in view) && !('rng' in view))
  const reach = await cli('reach', JSON.stringify(pieces), 'move')
  assert.ok(reach.ok.some(item => item.hex === path.at(-1)))
  const preview = await cli('preview', JSON.stringify(order))
  assert.ok(preview.ok.some(e => e.moved))
  assert.ok(await saved() === original)
  const direct = { orders: [order], side: movement.side, ply: movement.ply }
  await writeFile(body, JSON.stringify(direct))
  const after = await cli('play', '@' + body)
  assert.equal(after.ply, movement.ply + 1)
  apply(game, direct)
  assert.ok(await saved() === game.save(), 'CLI commit differs from the same native order in memory')
  assert.deepEqual(after, brief(game))
})

test('The final model order closes the game and further requests do not call either provider', async t => {
  const { url, env, axis, cw } = await bridge(t)
  const { file } = await scratch(t)
  const fixture = new URL('./land/fixtures/graziani-victory.json', import.meta.url)
  const { scenario, seed, orders } = JSON.parse(await readFile(fixture, 'utf8'))
  const game = Game.newGame(scenario, BigInt(seed))
  t.after(() => game.free())
  for (const { player, order } of orders.slice(0, -1)) {
    assert.ok(JSON.parse(game.apply(player, JSON.stringify(order))).ok)
  }
  await writeFile(file, game.save())
  const run = () => command(['run', file, '10', '--axis=model', '--cw=model'], env)
  const result = await run()
  assert.equal(result.side, null)
  assert.equal(result.over.axis, 'tactical')
  assert.equal(result.ply, orders.length)
  assert.deepEqual(result.legal, {})
  const end = await readFile(file, 'utf8')
  assert.match((await post(url, end, 400)).error, /game over/i)
  assert.deepEqual(await run(), result)
  assert.deepEqual(await command(['brief', file]), result)
  const rejected = await command(['play', file, '["pass"]'], env, 1)
  assert.match(rejected.error, /game ends/i)
  assert.ok(await readFile(file, 'utf8') === end)
  assert.equal(axis.requests.length, 0)
  assert.deepEqual(cw.requests.map(r => r.b.ply), [orders.length - 1])
})

test('Optional single-choice shortcut validates the one proposed order locally', async t => {
  const {axis,cw,env} = await bridge(t)
  const game = deployed(t)
  const expected = {axis:0, cw:0}
  for(let n=0;n<50;n++){
    const b=brief(game)
    const only=Object.keys(b.legal).length===1
    const order=await planLand(game.save(),{...env,SANDFRONT_AUTO_SINGLE:'1'})
    if(!only)expected[b.side]++
    assert.equal(axis.requests.length,expected.axis)
    assert.equal(cw.requests.length,expected.cw)
    apply(game,order)
    if(only)return
  }
  assert.fail('Expected a decision with a single candidate')
})
test('Combined remote support batches are validated together, including retries after conflicting plans',async t=>{
  const game=Game.combinedGame('grazianis-offensive',7n)
  t.after(()=>game.free())
  LandOrders.deploy(game)
  for(let v=JSON.parse(game.view());v.support.phase!=='convoys';v=JSON.parse(game.view()))
    assert.ok(JSON.parse(game.apply(v.to_act,JSON.stringify(LandOrders.candidates(game,v)[0].order))).ok)
  const {axis,cw,url}=await bridge(t)
  const start=game.save(),b=brief(game)
  const ids=['campaign-dispatch-1-front','campaign-dispatch-2-front','campaign-end']
  axis.replies.push(()=>({ids:[ids[0],'campaign-dispatch-1-fuel']}),()=>({ids}))
  const batch=await post(url,start)
  assert.deepEqual(batch,{ids,side:b.side,ply:b.ply})
  assert.equal(axis.requests.length,2)
  assert.equal(cw.requests.length,0)
  assert.ok(start===game.save())
  apply(game,batch)
  assert.equal(brief(game).side,'cw')
  assert.equal(brief(game).ply,b.ply+3)
})
test('The acting model can search beyond a short menu and issue the result without receiving either private ledger',async t=>{
  const g=Game.combinedGame('short-campaign-game',7n)
  t.after(()=>g.free())
  let {view}=LandOrders.deploy(g)
  for(let i=0;i<20&&view.support?.phase!=='production';i++){
    const p=LandOrders.candidates(g,view)[0]
    assert.ok(JSON.parse(g.apply(view.to_act,JSON.stringify(p.order))).ok)
    view=JSON.parse(g.view())
  }
  assert.equal(view.support.phase,'production')
  const {axis,cw,url}=await bridge(t)
  const b=brief(g)
  const missing=view.support.commands.find(c=>c.id.startsWith('buy-')&&!Object.hasOwn(b.legal,'campaign-'+c.id))
  assert.ok(missing)
  const id='campaign-'+missing.id
  axis.replies.push(()=>({find:missing.id}),()=>({ids:[id]}))
  const batch=await post(url,g.save())
  assert.equal(axis.requests.length,2)
  assert.equal(cw.requests.length,0)
  const more=axis.requests[1].b
  assert.ok(more.legal[id])
  assert.equal(more.ply,b.ply)
  assert.equal(more.side,b.side)
  for(const key of ['rng','pieces','logistics','orders','sandfront','log'])assert.ok(!(key in more))
  apply(g,batch)
  assert.equal(brief(g).ply,b.ply+1)
})
test('A model receives only the decision brief on the final order of a full combined campaign',async t=>{
  const before=await readFile(new URL('./examples/campaign-game-7-last-order.json',import.meta.url),'utf8')
  const expected=await readFile(new URL('./examples/campaign-game-7.json',import.meta.url),'utf8')
  const game=Game.load(before)
  t.after(()=>game.free())
  assert.ok(Buffer.byteLength(before)>2*1024*1024)
  const v=JSON.parse(game.view())
  assert.equal(v.clock.game_turn,111)
  assert.equal(v.clock.stage,3)
  assert.equal(v.scenario,'campaign-game')
  const {axis,cw,url}=await bridge(t)
  const movers=v.to_act==='axis'?axis:cw
  const batch=await post(url,before)
  assert.equal(movers.requests.length,1)
  assert.equal(axis.requests.length+cw.requests.length,1)
  const decision=movers.requests[0].b
  assert.equal(decision.ply,brief(game).ply)
  for(const key of ['rng','pieces','logistics','orders','sandfront','log']) assert.ok(!(key in decision))
  const bytes=Buffer.byteLength(JSON.stringify(decision))
  assert.ok(bytes<16384)
  apply(game,batch)
  assert.ok(game.save()===expected,'Model response changed the expected terminal position')
  assert.ok(JSON.parse(game.view()).over)
  assert.deepEqual(brief(game).legal,{})
  t.diagnostic('Final order used '+bytes+' bytes of game data from a '+Buffer.byteLength(before)+' byte position')
})
