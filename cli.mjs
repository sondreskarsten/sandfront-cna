#!/usr/bin/env node
// Shared JSON saves, one writer at a time. All successful commands emit a
// machine-readable brief for the next decision (or final result).
import { randomInt, randomUUID } from 'node:crypto'
import { open, readFile, rename, unlink, writeFile, link } from 'node:fs/promises'
import { resolve } from 'node:path'
import { plan, playBatch } from './server.mjs'
import './advisor.js'

const { Sand, Planner } = globalThis
const stop = new AbortController()
const usage = [
  'node cli.mjs new SAVE.json [seed]',
  'node cli.mjs view SAVE.json',
  'node cli.mjs act SAVE.json ID [ID ...]     or pipe {"ids":[...]} to act SAVE.json -',
  'node cli.mjs bot SAVE.json                play the active side turn locally',
  'node cli.mjs model SAVE.json              play it via the configured model',
  'node cli.mjs run SAVE.json [axis] [allies]    controllers: bot (default), model, human',
  'Append --compact to any command to list legal actions and previews together.'
].join('\n')

async function save(path, state, create) {
  Sand.validate(state)
  const temp = path + '.' + randomUUID() + '.tmp'
  await writeFile(temp, JSON.stringify(state) + '\n', { flag: 'wx', mode: 0o600 })
  try {
    // Linking instead of replacing makes accidental "new" overwrites impossible.
    if (create) await link(temp, path)
    else await rename(temp, path)
  } finally {
    await unlink(temp).catch(() => {})
  }
}

async function load(path) {
  const state = JSON.parse(await readFile(path, 'utf8'))
  Sand.validate(state)
  return state
}

async function orders(args) {
  if (args[0] !== '-') return args
  if (args.length !== 1) throw new Error('Provide either action IDs or - for stdin.')
  let data = ''
  process.stdin.setEncoding('utf8')
  for await (const chunk of process.stdin) {
    data += chunk
    if (data.length > 16384) throw new Error('Orders exceed 16 KiB.')
  }
  return JSON.parse(data.trim())
}

async function playSide(state, mode) {
  let next = state
  for (let i = 0; i <= Sand.orders; i++) {
    stop.signal.throwIfAborted()
    const ids = mode === 'bot' ? [Planner.choose(next)] : (await plan(next, process.env, stop.signal)).ids
    next = playBatch(next, ids)
    if (next.over || next.side !== state.side || next.turn !== state.turn) return next
  }
  throw new Error('Side exceeded its order limit. No changes saved for this side.')
}

async function command([verb, file, ...args]) {
  if (!file || !['new', 'view', 'act', 'bot', 'model', 'run'].includes(verb)) throw new Error(usage)
  const path = resolve(file)
  if (!['new', 'act', 'run'].includes(verb) && args.length) throw new Error(usage)
  if (verb === 'view') return load(path)
  const lockPath = path + '.lock'
  const lock = await open(lockPath, 'wx').catch(error => {
    if (error.code === 'EEXIST') throw new Error('Save is busy. Another writer holds ' + lockPath)
    throw error
  })
  try {
    process.once('SIGINT', () => { stop.abort(); process.stdin.destroy() })
    process.once('SIGTERM', () => { stop.abort(); process.stdin.destroy() })
    if (verb === 'new') {
      const seed = args.length ? Number(args[0]) : randomInt(1, 2147483648)
      if (args.length > 1 || !Number.isInteger(seed) || seed < 1 || seed > 2147483647)
        throw new Error('Seed must be an integer from 1 to 2147483647.')
      const fresh = Sand.newGame(seed)
      await save(path, fresh, true)
      return fresh
    }
    let state = await load(path)
    if (verb === 'act') {
      state = playBatch(state, await orders(args))
      await save(path, state)
    } else if (verb === 'run') {
      if (args.length > 2 || args.some(arg => !['bot', 'model', 'human'].includes(arg))) throw new Error(usage)
      const [axis = 'bot', allies = 'bot'] = args
      const modes = { axis, allies }
      while (!state.over && modes[state.side] !== 'human') {
        state = await playSide(state, modes[state.side])
        await save(path, state)
      }
    } else if (!state.over) {
      state = await playSide(state, verb)
      await save(path, state)
    }
    return state
  } finally {
    await lock.close()
    await unlink(lockPath)
  }
}

const args = process.argv.slice(2)
const compact = args.length > 2 && args.at(-1) === '--compact'
if (compact) args.pop()
if (!args.length || ['help', '-h', '--help'].includes(args[0])) console.log(usage)
else {
  try {
    const state = await command(args)
    console.log(JSON.stringify(compact ? Sand.modelBrief(state) : Sand.brief(state)))
  } catch (error) {
    const message = error.code === 'EEXIST' ? 'Save already exists. Choose a different filename.' : error.message
    console.error(JSON.stringify({ error: message }))
    process.exitCode = 1
  }
}
