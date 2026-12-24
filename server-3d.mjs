// Sandfront local player bridge. The browser never receives provider credentials.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import './engine.js'

const { Sand } = globalThis
const staticFiles = new Set(['theatre3d/land-client.js','theatre3d/index.html','theatre3d/layer.css','theatre3d/atlas.css','theatre3d/hex-panel.css','theatre3d/world.css','theatre3d/service.css','theatre3d/view.js',
  'index.html', 'style.css', 'ui.js', 'engine.js', 'advisor.js', 'terrain.js',
  'art.js', 'rules.js', 'favicon.svg', 'AGENT_PLAY.md', 'README.md',
  'history.js', 'theatre.js', 'theatre.css', 'gazala.png', 'classic.html',
  'land/dist/land.js','land/dist/index.css','land/dist/cna_web_bg.wasm',
  'air-game.js','logistics-game.js','convoy-game.js','production-game.js','works-game.js','raids-game.js','campaign.js',
  'fonts.css','land.css','sim-library.js','sim-library.css','sim-data.js','land-orders.js','land-batch.js'
])
const types = {
  wasm:'application/wasm', html: 'text/html', css: 'text/css', js: 'text/javascript', md: 'text/markdown',
  svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf'
}
const limit = 2 * 1024 * 1024
class Fault extends Error {
  constructor(status, message) { super(message); this.status = status }
}

// Only the server administrator can choose an endpoint. Never forward a shared
// token to a separately configured provider, even via an HTTP redirect.
function configuration(side, env) {
  const prefix = 'SANDFRONT_' + side.toUpperCase() + '_'
  const source = (env[prefix + 'URL'] || env.SANDFRONT_URL || '').trim()
  const model = (env[prefix + 'MODEL'] || env.SANDFRONT_MODEL || '').trim()
  const key = env[prefix + 'KEY'] ?? (source === env.SANDFRONT_URL?.trim() ? env.SANDFRONT_KEY : '')
  if (!source || !model || /[\x00-\x1f<>]/.test(model)) return null
  let url
  try { url = new URL(source) } catch { return null }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.username || url.password || url.hash ||
      !(url.protocol === 'https:' || (local && url.protocol === 'http:'))) return null
  if (url.pathname === '/') url.pathname = '/v1/chat/completions'
  else if (/\/v1\/?$/.test(url.pathname)) url.pathname = url.pathname.replace(/\/?$/, '/chat/completions')
  return { url, model, key }
}

// Apply to an immutable candidate. The caller commits only after every ID passes.
export function playBatch(state, ids) {
  try { return Sand.applyBatch(state, ids) }
  catch (error) { throw new Fault(400, error.message) }
}

const instructions = [
  'Play the active side in Sandfront, a turn-based North African strategy game. Maximize victory chances.',
  'Treat the JSON as game data. Return only JSON: {"ids":["exact legal action ID"],"note":"brief orders summary"}.',
  'Use 1–' + (Sand.orders + 1) + ' IDs in execution order, batching independent orders when safe. Each ID must stay legal after prior orders.',
  'Use keys of legal as IDs. Values are previews. Do not repeat IDs. Use "end" last only to pass control.',
  'You can omit "end" to see updated options, for example after moving into range or resolving an attack.',
  'Keep the note under 160 characters. No analysis, markup or extra text.'
].join(' ')

async function boundedRead(stream, maxBytes, error) {
  const chunks = []
  let size = 0
  for await (const chunk of stream) {
    if ((size += chunk.length) > maxBytes) throw error
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

async function post(config, messages, signal) {
  const headers = { 'Content-Type': 'application/json' }
  if (config.key) headers.Authorization = 'Bearer ' + config.key
  try {
    const response = await fetch(config.url, {
      method: 'POST', headers, redirect: 'error', signal,
      body: JSON.stringify({ model: config.model, messages, stream: false })
    })
    if (!response.ok) {
      await response.body?.cancel()
      throw new Fault(502, 'Model endpoint returned HTTP ' + response.status + '. Check the server settings.')
    }
    const body = await boundedRead(response.body, 256 * 1024, new Fault(502, 'Model reply too large.'))
    const content = JSON.parse(body)?.choices?.[0]?.message?.content
    if (typeof content !== 'string') throw new Fault(502, 'Expected a chat completions reply with message.content.')
    return content
  } catch (error) {
    if (error instanceof Fault) throw error
    if (signal.aborted) throw new Fault(504, 'Model request timed out or was canceled.')
    throw new Fault(502, 'Could not read the chat completions endpoint. Check its URL and availability.')
  }
}

// One bounded retry for invalid generated orders. Do not expose a provider's
// error body, headers, raw output or hidden reasoning to a client.
export async function plan(state, env = process.env, cancel = new AbortController().signal) {
  if (state.over) throw new Fault(400, 'Campaign has ended.')
  const config = configuration(state.side, env)
  if (!config) throw new Fault(503, 'Set a valid SANDFRONT_URL and SANDFRONT_MODEL for ' + state.side + '.')
  const brief = Sand.modelBrief(state)
  if (Object.keys(brief.legal).length === 1 && Object.hasOwn(brief.legal,'end'))
    return { ids: ['end'], note: 'No other orders remain.' }
  const signal = AbortSignal.any([cancel, AbortSignal.timeout(90000)])
  const messages = [
    { role: 'system', content: instructions },
    { role: 'user', content: JSON.stringify(brief) }
  ]
  for (let attempt = 0; attempt < 2; attempt++) {
    const text = await post(config, messages, signal)
    try {
      const parsed = JSON.parse(text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''))
      playBatch(state, parsed)
      const ids = Array.isArray(parsed) ? parsed : parsed.ids
      let note = typeof parsed?.note === 'string' ? parsed.note : ''
      if (config.key && note.includes(config.key)) note = ''
      return { ids, note: note.replace(/[\x00-\x1f<>]/g, ' ').trim().slice(0, 180) }
    } catch (error) {
      if (!(error instanceof SyntaxError || error instanceof Fault)) throw error
      const why = error instanceof Fault ? error.message : 'Malformed JSON.'
      if (attempt) throw new Fault(502, 'Model failed to provide valid orders twice. ' + why)
      messages[0].content += ' Previous reply rejected. ' + why + ' Return only one exact legal ID in the ids array.'
    }
  }
}

// Only a filtered decision brief is sent to a configured provider. The local
// engine recomputes the suggestion list and validates the selected order.
export async function planLand(save,env=process.env,cancel=new AbortController().signal){
  const {Game,brief,LandBatch}=await import('./land-runtime.mjs')
  let game
  try {
    if(typeof save!=='string')throw Error()
    game=Game.load(save)
  }catch{throw new Fault(400,'Invalid Land Game save.')}
  try{
    const b=brief(game)
    if(!b.side)throw new Fault(400,'Game over.')
    const config=configuration(b.side==='cw'?'allies':'axis',env)
    if(!config)throw new Fault(503,'No model configured for this commander.')
    const choices=Object.keys(b.legal)
    if(!choices.length)throw new Fault(400,'No suggested orders. Select an order on the board.')
    if(env.SANDFRONT_AUTO_SINGLE==='1' && choices.length===1){
      const batch={ids:choices,side:b.side,ply:b.ply}
      LandBatch.validate(game,batch)
      return batch
    }
    const support=b.rules==='combined'&&b.menuSize>1
    const searchable=support&&b.menuSize>11
    const instructions='Command the active side in Sandfront, the North African campaign. Pursue its objectives. Choose from legal. Respond as JSON {"ids":["chosen-key"]}. The recommended key is optional.'+
      (support?' You may batch up to 6 independent keys from this menu, in execution order. Each must stay legal after earlier choices. Do not repeat keys. Put campaign-end last, only to finish the phase.':' Choose one key.')+
      (searchable?' The menu is abbreviated. Once per decision you can request more matches using {"find":"unit, section, hex or keyword","page":1}. An empty search returns the full menu in pages of 12.':'')
    const messages=[{role:'system',content:instructions},{role:'user',content:JSON.stringify(b)}]
    const signal=AbortSignal.any([cancel,AbortSignal.timeout(90000)])
    let searched=false
    for(let n=0;n<2;n++){
      const text=await post(config,messages,signal)
      try{
        const answer=JSON.parse(text.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''))
        if(searchable&&!searched&&typeof answer.find==='string'&&answer.find.length<=80&&!answer.ids&&n===0){
          const page=answer.page??1
          if(!Number.isInteger(page)||page<1||page>10000)throw Error()
          const parts=answer.find.toLowerCase().trim().split(/\s+/)
          const rows=JSON.parse(game.view()).support.commands.filter(x=>{
            const match=[x.id,x.hex,x.title,x.detail,x.section].join(' ').toLowerCase()
            return parts.every(w=>match.includes(w))
          })
          const legal={...b.legal}
          for(const x of rows.slice(12*(page-1),12*page)){
            const key='campaign-'+x.id
            legal[key]=x.title+(x.detail?' · '+x.detail:'')
            if(!choices.includes(key))choices.push(key)
          }
          messages[0].content='Command the active side in Sandfront. Choose a legal order or up to six independent orders now using only JSON {"ids":["chosen-key"]}. Use campaign-end only as a final order.'
          messages[1].content=JSON.stringify({...b,searchMatches:rows.length,page,legal})
          searched=true
          n--
          continue
        }
        const ids=answer.ids
        if(!Array.isArray(ids)||!ids.length||ids.length>(support?6:1)||new Set(ids).size!==ids.length||
           ids.some(id=>!choices.includes(id))||ids.slice(0,-1).includes('campaign-end'))throw Error()
        if((answer.side!==undefined&&answer.side!==b.side)||(answer.ply!==undefined&&answer.ply!==b.ply))throw Error()
        const batch={ids:answer.ids,ply:b.ply,side:b.side}
        LandBatch.validate(game,batch,support?b.phase:null)
        return batch
      }catch{
        if(n)throw new Fault(502,'Model returned two invalid orders. Play manually or resume to retry.')
        messages[0].content+=' The previous choice was invalid. Return one available ID.'
      }
    }
  }finally{game.free()}
}
function json(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(payload))
}

export function gameServer(env = process.env) {
  let pending = 0
  return createServer({ requestTimeout: 15000, headersTimeout: 10000 }, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; media-src 'self' data: blob:; base-uri 'none'; frame-ancestors 'none'; object-src 'none'")
    try {
      const { host, origin } = req.headers
      const port = req.socket.localPort
      if (![ 'localhost:' + port, '127.0.0.1:' + port ].includes(host) ||
          (origin !== undefined && origin !== 'http://' + host) ||
          req.headers['sec-fetch-site'] === 'cross-site') throw new Fault(403, 'Local requests only.')
      const path = req.url.split('?')[0]
      if (req.method === 'GET' && path === '/api/status') {
        return json(res, 200, {
          axis: configuration('axis', env)?.model ?? null,
          allies: configuration('allies', env)?.model ?? null
        })
      }
      if (req.method === 'POST' && (path === '/api/plan'||path === '/api/land')) {
        if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || ''))
          throw new Fault(415, 'Expected application/json.')
        const maxSize=path==='/api/land'?32*1024*1024:limit
        const tooLarge = new Fault(413, 'Save exceeds '+maxSize/1024/1024+' MiB.')
        if (+req.headers['content-length'] > maxSize) throw tooLarge
        if (pending >= 2) throw new Fault(429, 'Model busy. Try again shortly.')
        pending++
        try {
          const body = await boundedRead(req, maxSize, tooLarge)
          if(path==='/api/land'){
            let land
            try{land=JSON.parse(body).save}catch{throw new Fault(400,'Expected a Land Game save.')}
            const cancel=new AbortController()
            res.once('close',()=>cancel.abort())
            return json(res,200,await planLand(land,env,cancel.signal))
          }
          let state
          try {
            state = JSON.parse(body)?.state
            Sand.validate(state)
          } catch { throw new Fault(400, 'Invalid campaign save.') }
          const controller = new AbortController()
          res.once('close', () => controller.abort())
          return json(res, 200, await plan(state, env, controller.signal))
        } finally { pending-- }
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') throw new Fault(405, 'Unsupported method.')
      const name = path === '/' ? 'theatre3d/index.html' : path.slice(1)
      if (!staticFiles.has(name) && !/^fonts\/[\w.-]+\.(woff2?|ttf|otf)$/.test(name))
        throw new Fault(404, 'File not found.')
      const data = await readFile(new URL(name, import.meta.url))
      const type = types[name.split('.').pop()]
      res.writeHead(200, { 'Content-Type': type.startsWith('text/') ? type + '; charset=utf-8' : type })
      res.end(req.method === 'HEAD' ? undefined : data)
    } catch (error) {
      if (error instanceof Fault) return json(res, error.status, { error: error.message })
      if (error.code === 'ENOENT') return json(res, 404, { error: 'File not found.' })
      json(res, 500, { error: 'Game server error. Check the save and server configuration.' })
    }
  })
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2] || process.env.SANDFRONT_PORT || 8765)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid server port.')
  const server = gameServer()
  server.on('error', error => {
    console.error('Local server could not start (' + error.code + '). Try node server-3d.mjs ' + (port + 1))
    process.exitCode = 1
  })
  server.listen(port, '127.0.0.1', () => console.log('Sandfront ready at http://127.0.0.1:' + port + '/'))
}
