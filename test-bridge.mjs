// Run with node --test test-bridge.mjs. Every endpoint is local and ephemeral.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer, request } from 'node:http'
import { once } from 'node:events'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { gameServer, playBatch } from './server.mjs'
import './advisor.js'

const { Sand, Planner } = globalThis
const cliFile = fileURLToPath(new URL('cli.mjs', import.meta.url))
const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
  !name.toUpperCase().startsWith('SANDFRONT_')))

function call(args, input = '', env = {}) {
  return new Promise((accept, reject) => {
    const child = spawn(process.execPath, [cliFile, ...args], {
      windowsHide: true, env: { ...cleanEnv, ...env }, timeout: 60000
    })
    let stdout = '', stderr = ''
    child.stdout.on('data', chunk => { stdout += chunk })
    child.stderr.on('data', chunk => { stderr += chunk })
    child.once('error', reject)
    child.on('close', code => {
      try {
        accept({ code, result: JSON.parse(code ? stderr : stdout) })
      } catch { reject(new Error('Unexpected CLI output: ' + stdout + stderr)) }
    })
    child.stdin.end(input)
  })
}

async function scratch(t) {
  const dir = await mkdtemp(join(tmpdir(), 'sandfront-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return join(dir, 'campaign with spaces.json')
}

async function listen(t, server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.closeAllConnections()
    server.close()
  })
  return 'http://127.0.0.1:' + server.address().port
}

async function provider(t, responses) {
  const seen = []
  const url = await listen(t, createServer(async (req, res) => {
    let text = ''
    for await (const chunk of req) text += chunk
    seen.push({ path: req.url, token: req.headers.authorization, ...JSON.parse(text) })
    const content = responses.shift()
    if (!content) return res.writeHead(429).end('PRIVATE PROVIDER ERROR')
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ choices: [{ message: { content } }] }))
  }))
  return { url, seen }
}

test('Play a batch atomically and reject orders beyond the current side', () => {
  const s = Sand.newGame(1234)
  const id = Sand.legal(s).find(a => a.id !== 'end').id
  const before = JSON.stringify(s)
  for (const orders of [[], null, [id, 'bad'], ['end', 'end'], Array(9).fill(id)])
    assert.throws(() => playBatch(s, orders))
  assert.equal(JSON.stringify(s), before)
  assert.deepEqual(playBatch(s, [id, 'end']), Sand.apply(Sand.apply(s, id), 'end'))
})

test('CLI round trip, stale and illegal batches, local bot and complete campaign', async t => {
  const file = await scratch(t)
  const newGame = await call(['new', file, '73'])
  assert.equal(newGame.code, 0)
  assert.equal(newGame.result.ply, 0)
  assert.equal((await call(['new', file, '74'])).code, 1)
  assert.deepEqual(await call(['view', file]), newGame)
  const compact = await call(['view', file, '--compact'])
  assert.equal(compact.code, 0)
  assert.deepEqual(Object.keys(compact.result.legal), newGame.result.legal)
  assert.deepEqual(compact.result.legal['X2.move.F8'], [2,1,0])
  const before = await readFile(file, 'utf8')
  const s = JSON.parse(before)
  const id = Sand.legal(s).find(a => a.id !== 'end').id
  assert.equal((await call(['act', file, id, 'bad'])).code, 1)
  assert.equal((await call(['act', file, '-'], '{"ply":1,"ids":["end"]}')).code, 1)
  assert.equal((await call(['model', file])).code, 1)
  assert.equal(await readFile(file, 'utf8'), before)
  const batch = JSON.stringify({ side: s.side, turn: s.turn, ply: 0, ids: [id, 'end'] })
  const played = await call(['act', file, '-'], batch)
  assert.equal(played.code, 0)
  assert.equal(played.result.ply, 2)
  const base = JSON.parse(await readFile(file, 'utf8'))
  assert.deepEqual(base, playBatch(s, [id, 'end']))
  assert.equal((await call(['bot', file])).code, 0)
  assert.equal(JSON.parse(await readFile(file, 'utf8')).side, s.side)
  assert.equal((await call(['run', file, 'human', 'human'])).code, 0)
  const run = await call(['run', file])
  assert.equal(run.code, 0, run.result.error)
  const finished = JSON.parse(await readFile(file, 'utf8'))
  Sand.validate(finished)
  assert.ok(finished.over)
  assert.equal((await call(['act', file, 'end'])).code, 1)
  await writeFile(file, JSON.stringify({ ...finished, turn: -1 }))
  assert.equal((await call(['view', file])).code, 1)
})

test('Local server exposes game assets only and rejects bad origins, hosts, content and states', async t => {
  const url = await listen(t, gameServer({}))
  const status = await fetch(url + '/api/status')
  assert.deepEqual(await status.json(), { axis: null, allies: null })
  assert.equal((await fetch(url + '/engine.js')).status, 200)
  const font = await fetch(url + '/fonts/oswald-latin-700-normal.woff2')
  assert.equal(font.status, 200)
  assert.equal(font.headers.get('content-type'), 'font/woff2')
  for (const path of ['/cli.mjs', '/server.mjs', '/.env', '/fonts/%2e%2e%2fserver.mjs', '/my-save.json'])
    assert.equal((await fetch(url + path)).status, 404)
  const forbidden = await new Promise((accept, reject) => {
    request(url + '/api/status', { headers: { Host: 'not-local.invalid' } }, res => {
      res.resume()
      accept(res.statusCode)
    }).on('error', reject).end()
  })
  assert.equal(forbidden, 403)
  const post = (body, headers = {}) => fetch(url + '/api/plan', {
    method: 'POST', headers: { 'content-type': 'application/json', origin: url, ...headers }, body
  })
  assert.equal((await post('{}', { origin: 'https://foreign.invalid' })).status, 403)
  assert.equal((await post('{}', { 'content-type': 'text/plain' })).status, 415)
  assert.equal((await post('x'.repeat(2 * 1024 * 1024 + 1))).status, 413)
  assert.equal((await post('{"state":{"turn":1}}')).status, 400)
  assert.equal((await post(JSON.stringify({ state: Sand.newGame(12) }))).status, 503)
})

test('Model orders via both sides, retry, credential isolation, failures and CLI', async t => {
  const start = Sand.newGame(81)
  const second = Sand.apply(start, 'end')
  const success = '{"ids":["end"],"note":"Hold position."}'
  const a = await provider(t, ['{"ids":["end","end"]}', success, 'broken', '[]', null, success])
  const b = await provider(t, ['```json\n' + success + '\n```', success])
  const other = 'SANDFRONT_' + second.side.toUpperCase() + '_'
  const env = { SANDFRONT_URL: a.url + '/v1', SANDFRONT_MODEL: 'first', SANDFRONT_KEY: 'secret',
    [other + 'MODEL']: 'second', [other + 'URL']: b.url }
  const url = await listen(t, gameServer(env))
  const post = state => fetch(url + '/api/plan', {
    method: 'POST', headers: { 'content-type': 'application/json', origin: url }, body: JSON.stringify({ state })
  })
  assert.deepEqual(await (await fetch(url + '/api/status')).json(), { [start.side]: 'first', [second.side]: 'second' })
  let forced = start
  while (forced.cp > 0) forced = Sand.apply(forced, Sand.legal(forced).find(a => a.kind === 'dig').id)
  assert.deepEqual((await (await post(forced)).json()).ids, ['end'])
  assert.equal(a.seen.length, 0)
  assert.deepEqual(await (await post(start)).json(), JSON.parse(success))
  assert.equal(a.seen.length, 2)
  assert.equal(a.seen[0].path, '/v1/chat/completions')
  assert.equal(a.seen[0].token, 'Bearer secret')
  assert.deepEqual(JSON.parse(a.seen[0].messages[1].content), JSON.parse(JSON.stringify(Sand.modelBrief(start))))
  assert.deepEqual(await (await post(second)).json(), JSON.parse(success))
  assert.equal(b.seen[0].model, 'second')
  assert.equal(b.seen[0].token, undefined)
  assert.equal((await post(start)).status, 502)
  const error = await post(start)
  assert.equal(error.status, 502)
  assert.doesNotMatch(await error.text(), /secret|PRIVATE/)
  const file = await scratch(t)
  await writeFile(file, JSON.stringify(start))
  assert.equal((await call(['model', file], '', env)).code, 0)
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), second)
  assert.equal((await call(['model', file], '', env)).code, 0)
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), Sand.apply(second, 'end'))
})

test('A stale model batch triggers the bounded retry even if its actions are legal', async t => {
  const start = Sand.newGame(123)
  const a = await provider(t, [
    '{"side":"allies","turn":1,"ply":0,"ids":["end"]}',
    '{"side":"axis","turn":1,"ply":0,"ids":["X2.move.F8"]}'
  ])
  const url = await listen(t, gameServer({SANDFRONT_URL:a.url,SANDFRONT_MODEL:'axis'}))
  const res = await fetch(url+'/api/plan', {
    method:'POST',headers:{'content-type':'application/json',origin:url},body:JSON.stringify({state:start})
  })
  assert.equal(res.status,200)
  assert.deepEqual((await res.json()).ids,['X2.move.F8'])
  assert.equal(a.seen.length,2)
})

test('Two mock model controllers finish a campaign with legal multi-order replies', async t => {
  const file = await scratch(t)
  const start = Sand.newGame(1942)
  await writeFile(file, JSON.stringify(start))
  const replies = { axis: [], allies: [] }
  let expected = start
  // Precompute a response tape from the offline planner. Each model can see
  // only the legal IDs in its own observation at the beginning of a batch.
  while (!expected.over) {
    const { side, turn } = expected
    const legal = Sand.legal(expected).map(a => a.id)
    const ids = []
    do {
      const id = Planner.choose(expected)
      if (!legal.includes(id)) break
      ids.push(id)
      expected = Sand.apply(expected, id)
    } while (!expected.over && expected.side === side && expected.turn === turn)
    assert.ok(ids.length)
    if (legal.length > 1) replies[side].push(JSON.stringify({ ids }))
  }
  const axis = await provider(t, replies.axis)
  const allies = await provider(t, replies.allies)
  const match = await call(['run', file, 'model', 'model'], '', {
    SANDFRONT_AXIS_MODEL: 'west', SANDFRONT_AXIS_URL: axis.url,
    SANDFRONT_ALLIES_MODEL: 'east', SANDFRONT_ALLIES_URL: allies.url
  })
  assert.equal(match.code, 0, match.result.error)
  assert.deepEqual(match.result.over, expected.over)
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), expected)
  for (const [side, model] of Object.entries({ axis, allies })) {
    assert.equal(replies[side].length, 0)
    assert.ok(model.seen.length)
    for (const req of model.seen) assert.equal(JSON.parse(req.messages[1].content).side, side)
  }
})
