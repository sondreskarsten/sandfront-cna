import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game, LandOrders} from '../land-runtime.mjs'

const {SandLogistics:L, SandWorks:W} = globalThis
const hex = 'C4707', crew = 'unit:it:64th-engineer-bn', infantry = 'unit:it:i-141-infantry-bn'
const extend = 'pipe-' + hex

function send(g, order) {
  const side = g.current?.side ?? g.board.to_act
  const result = JSON.parse(g.apply(side, JSON.stringify(order)))
  assert.ok(Array.isArray(result.ok), JSON.stringify(result.illegal))
  return result.ok
}
const act = (g,id) => send(g,{campaign:id})

function reach(g, done) {
  for (let i = 0; i < 250; i++) {
    if (done()) return
    if (g.current) act(g,'end')
    else if (g.board.clock.phase === 'initiative-declaration') send(g,{'declare-initiative':{player_a:'axis'}})
    else {
      const choices = LandOrders.candidates(g,JSON.parse(g.view()))
      send(g, (choices.find(x => x.order === 'pass') || choices[0]).order)
    }
  }
  assert.fail('Missed required campaign step at ' + JSON.stringify(g.board.clock))
}

test('GT1 Combined | the 64th Engineer cannot hydrate its stack before the stage ends', t => {
  function keep(g) {
    t.after(() => g.free())
    return g
  }
  const g = keep(Game.combinedGame('campaign-game',5n))
  LandOrders.deploy(g)
  reach(g, () => g.current?.phase === 'logistics' && g.current.side === 'axis')
  assert.equal(g.board.clock.game_turn, 1)
  assert.equal(g.board.clock.stage, 1)
  assert.equal(g.board.weather, 'normal')
  assert.equal(g.board.pieces[crew].location.hex, hex)
  const saved = g.save()
  const fresh = () => keep(Game.load(saved))
  const army = game => game.state.logistics.axis
  const truck = game => army(game).trucks.find(x => x.id === 'T17').cargo.water
  const onHand = game => L.available(game.ctx({side:'axis'}),hex,'water')
  assert.equal(truck(g),141)
  assert.equal(onHand(g),188)
  const control = fresh()
  act(control,'water-now')
  assert.equal(truck(control),116)

  act(g,extend)
  assert.equal(army(g).dumps[hex].stores,754)
  assert.equal(onHand(g),188)
  assert.ok(g.state.works.some(p => p.kind === 'pipeline' && p.hex === hex && p.builders.includes(crew)))
  const pending = g.save()
  const resumed = keep(Game.load(pending))
  assert.ok(resumed.save() === pending)
  assert.equal(onHand(resumed),188)
  act(resumed,'water-now')
  assert.equal(truck(resumed),truck(control))
  assert.equal(truck(g),141)
  act(g,'stop.'+crew)
  assert.equal(g.state.works.length,0)
  assert.equal(army(g).dumps[hex].stores,754)
  assert.ok(!g.choices().some(x => x.id === extend))
  reach(resumed, () => resumed.board.clock.stage === 2)
  assert.ok(resumed.board.workers_rested.includes(crew))
  assert.equal(resumed.board.clock.phase,'initiative-declaration')
  assert.equal(onHand(resumed),188)
  assert.equal(resumed.state.works.find(p => p.hex === hex).left,0)
  const counted = keep(Game.load(resumed.save()))
  assert.equal(onHand(counted),188)
  reach(counted, () => counted.board.clock.phase === 'organisation')
  assert.equal(counted.board.clock.stage,2)
  assert.equal(onHand(counted),Infinity)
  assert.ok(!counted.state.works.some(p => p.hex === hex))
  const complete = keep(Game.load(counted.save()))
  assert.equal(onHand(complete),Infinity)

  // Preserve the early format of an already completed pipe. The paid water
  // connection has no pending engineering entry and must never be charged again.
  const legacy = JSON.parse(saved)
  const old = legacy.sandfront.logistics.axis
  old.pipeline[hex] = old.pipe[hex] = true
  old.pipeBuilt = '1.1'
  old.builders = [crew]
  old.dumps[hex].stores -= 10
  const reopened = keep(Game.load(JSON.stringify(legacy)))
  assert.equal(onHand(reopened),Infinity)
  assert.equal(reopened.state.works.length,0)
  act(reopened,'water-now')
  assert.equal(truck(reopened),141)
  assert.equal(army(reopened).dumps[hex].stores,754)

  // Control only the two local water stocks. Both possible issue paths
  // must still leave the units dry in this first stage.
  const dry = JSON.parse(saved)
  const a = dry.sandfront.logistics.axis
  a.dumps[hex].water = 0
  for (const t of a.trucks.filter(x => x.hex === hex)) t.cargo.water = 0
  const dryControl = keep(Game.load(JSON.stringify(dry)))
  assert.ok(act(dryControl,'water-now').some(e => e.campaign?.includes('492 points issued, 13 dry units')))
  for (const order of ['water-now','end']) {
    const trial = keep(Game.load(JSON.stringify(dry)))
    act(trial,extend)
    const events = act(trial,order)
    assert.ok(events.some(e => e.campaign?.includes('492 points issued, 13 dry units')))
    assert.equal(army(trial).units[crew].dry,1)
    assert.equal(army(trial).units[infantry].dry,1)
    assert.equal(onHand(trial),0)
  }
})

function board() {
  const e = {id:'e', name:'Engineer', kind:'combat', unit_type:'Engineer battalion', equivalent:'battalion',
    side:'axis', nation:'it', location:{hex}, toe:1, cp_spent:0, cpa:'10'}
  const c = {scenario:'campaign-game',group:1,turn:1,stage:1,phase:'logistics',side:'axis',
    view:{pieces:{e},weather:'normal',zoc:{},workers_rested:['e']},roll:()=>2,emit:()=>{},effect:()=>{}}
  c.logistics = L.create(c)
  for (const side of ['axis','cw']) Object.assign(c.logistics[side],{trucks:[],dumps:{},dummies:[]})
  L.deposit(c,hex,{stores:20})
  L.begin(c)
  return c
}

test('§24.12 | interruptions delay service, lost crews abandon it, cancellation does not refund', () => {
  for (const condition of ['spent','pinned','storm','departed','occupied','cancel']) {
    const c = board()
    const available = () => L.available(c,hex,'water')
    L.act(c,extend)
    assert.equal(c.works.length,1)
    assert.equal(W.validate(c.works),true)
    assert.equal(available(),0)
    assert.equal(L.available(c,hex,'stores'),10)
    if (condition === 'cancel') {
      W.act(c,'stop.e')
      assert.ok(!L.options(c).some(x => x.id === extend))
      assert.equal(L.available(c,hex,'stores'),10)
    }
    if (condition === 'departed') c.view.pieces.e.location.hex = 'C4507'
    if (condition === 'occupied') c.worksAllowed = () => false
    if (condition === 'spent') c.view.workers_rested = []
    if (condition === 'storm') c.view.weather = {rainstorm:{sheets:['C']}}
    W.complete(c,null,condition === 'pinned' ? ['e'] : [])
    assert.equal(available(),0)
    W.complete(c,null,[],true)
    assert.equal(available(),0)
    if (['cancel','departed','occupied'].includes(condition)) {
      assert.equal(c.works.length,0)
      continue
    }
    assert.equal(c.works[0].left,1)
    c.stage++
    c.view.weather = 'normal'
    c.view.workers_rested = ['e']
    L.begin(c)
    assert.ok(!L.options(c).some(x => x.id === extend))
    W.complete(c)
    assert.equal(c.works[0].left,0)
    assert.equal(available(),0)
    W.complete(c,null,[],true)
    assert.equal(available(),Infinity)
    assert.equal(L.available(c,hex,'stores'),10)
  }
})

test('§52.24 | one job for each side and only qualified builders', () => {
  const c = board()
  const e = c.view.pieces.e
  e.equivalent = 'company'
  assert.ok(!L.options(c).some(x => x.id === extend))
  e.equivalent = 'battalion'
  L.act(c,extend)
  const invalid = structuredClone(c.works)
  invalid[0].sites = ['C4607']
  assert.throws(() => W.validate(invalid))
  c.side = 'cw'
  const cut = 'D3133'
  c.view.pieces.q = {...e,id:'q',kind:'hq',name:'Engineer ^E',unit_type:'Headquarters',
    equivalent:'headquarters',side:'cw',nation:'cw',location:{hex:cut}}
  L.begin(c)
  assert.ok(L.breakPipe({...c,side:'axis'},'cw',cut,true))
  L.refresh(c)
  L.deposit(c,cut,{stores:10})
  L.act(c,'pipe-'+cut)
  assert.equal(c.works.length,2)
  assert.equal(L.available(c,'D3714','water'),0)
  c.view.workers_rested = ['q']
  W.complete(c)
  assert.equal(L.available(c,'D3714','water'),0)
  W.complete(c,null,[],true)
  assert.equal(c.works.length,1)
  assert.equal(L.available(c,'D3714','water'),Infinity)
  c.side = 'axis'
  assert.equal(L.available(c,hex,'water'),0)
  c.stage++
  c.view.workers_rested = ['e']
  W.complete(c)
  assert.equal(L.available(c,hex,'water'),0)
  W.complete(c,null,[],true)
  assert.equal(L.available(c,hex,'water'),Infinity)
})
