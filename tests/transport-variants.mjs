// Run from the repository root. Set SANDFRONT_RULES for a live check of both readings.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import {Game,LandOrders} from '../land-runtime.mjs'

const L = globalThis.SandLogistics
const dir = 'audit/2026-12-27-transport/'
const oracle = JSON.parse(readFileSync(dir+'readings.json','utf8'))
const rules = process.env.SANDFRONT_RULES
if (rules) test('Chart 54.2 and setup pools | live R readings A and B', () => {
  const git = (...args) => execFileSync('git',['-C',rules,...args],{encoding:'utf8'}).trim()
  assert.equal(git('rev-parse','HEAD'),'3a7317f801a2e5466500f9679fcfa5083a1d14fc')
  assert.equal(git('status','--porcelain','--','R','data','NAMESPACE','inst/variants'),'')
  const live = execFileSync(process.env.RSCRIPT || 'Rscript',['--vanilla',dir+'probe.R',rules],{encoding:'utf8'})
  assert.deepEqual(JSON.parse(live),oracle)
})

// Use the native logistics commands with a detached board, no opposing units
// and a controlled roll. The route network is the engine's actual printed map.
function start(hex,trucks,phase,carriable='infantry') {
  const gun = carriable==='gun'
  const i = {id:'i',name:gun?'Artillery':'Infantry',unit_type:gun?'Artillery Bn-Eq':'Infantry Bn-Eq',
    kind:'combat',nation:'it',equivalent:'battalion',location:{hex},toe:4,cp_spent:0,
    cpa:gun?'0+':'10',side:'axis',carriable}
  const changes = []
  const c = {scenario:'grazianis-offensive',turn:1,stage:1,group:1,phase,side:'axis',changes,
    view:{pieces:{i},weather:'normal',zoc:{}},emit(){},effect:e=>changes.push(e),roll:()=>6}
  c.logistics = L.create(c)
  for (const side of ['axis','cw']) Object.assign(c.logistics[side],{trucks:[],dumps:{}})
  L.deposit(c,hex,{trucks,stores:500,fuel:3000,water:2000,ammo:500})
  L.begin(c)
  return c
}

function dispatch(c,path,kind) {
  const t = c.logistics.axis.trucks[0]
  L.act(c,'plot-'+t.id)
  L.act(c,'cargo-'+kind)
  L.act(c,'retain-load')
  for (const h of path) L.act(c,'step-'+h)
  L.act(c,'dispatch-route')
  assert.equal(t.hex,path.at(-1))
  assert.ok(L.validate(c.logistics))
  return t
}

const edges = {
  track:['A0127','A0227'], slope:['A1729','A1629'], unfinished:['B5527','B5627'],
  wadi:['A4033','A4133'], road:['C4020','C4021'], rain:['C4020','C4021'],
  destroyed:['C4020','C4021'], country:['A0227','A0228'],
  marsh:['A0119','A0118'], desert:['A0127','A0128']
}
const journey = ['A4133','A4232','A4333']
for (const [type,load] of Object.entries(oracle.loads)) {
  const expected = type==='light'?oracle.B:oracle.other
  test('F152 | '+type+' routes, weather, road damage and impassable ground', () => {
    const c = start('C4020',{[type]:4},'convoy')
    const reach = L.reachDraft(c,'C4020',type)
    assert.equal(Math.max(...Array.from(reach.values(),q=>q.cp)),load.cpa)
    for (const [key,[a,b]] of Object.entries(edges)) {
      c.view.weather = key==='rain'?{rainstorm:{sheets:['C']}}:'normal'
      c.view.destroyed_roads = key==='destroyed'?[a]:[]
      const q = L.route(c,a,b,type)
      if (q) assert.deepEqual(q.path,[b],key)
      assert.deepEqual(q && [q.cp,q.bp],expected[key],key)
    }
  })
  test('§54.2 | '+type+' freight capacity and one clear track step', () => {
    for (const kind of ['ammo','stores','water','fuel']) {
      const c = start('A0127',{[type]:4},'convoy')
      const t = dispatch(c,['A0227'],kind)
      assert.equal(t.cargo[kind],4*load[kind])
      assert.deepEqual([t.cp-2,t.bp],expected.track)
    }
  })
  test('§21.38 | '+type+' plotted convoy, rough tracks and wreck cargo on 66', () => {
    const [cp,bp,lost] = expected.journey
    const c = start('A4033',{[type]:10},'convoy')
    const t = dispatch(c,journey,'stores')
    assert.deepEqual([t.cp,t.bp,t.count],[cp+2,bp,10-lost])
    const wrecks = c.logistics.axis.wrecks
    assert.equal(wrecks.length,lost?1:0)
    assert.equal(wrecks[0]?.count??0,lost)
    assert.equal(t.cargo.stores,(10-lost)*load.stores)
    assert.equal(t.cargo.stores+(wrecks[0]?.cargo.stores??0),10*load.stores)
  })
  test('§53.22 | '+type+' first-line riders on the same rough tracks', () => {
    const [cp,bp,,lost] = expected.journey
    const c = start('A4033',{[type]:10},'logistics')
    const s = c.logistics.axis
    L.act(c,'mount-i-'+s.trucks[0].id)
    const t = s.trucks.find(t=>t.rider==='i')
    assert.equal(t.count,load.riders)
    assert.deepEqual(c.changes[0],{kind:'motorise',piece:'i',amount:4,cpa:load.infantry})
    c.view.pieces.i.motorised = 4
    L.finish(c)
    L.escort(c,['i'],cp,journey)
    assert.equal(t.hex,journey.at(-1))
    assert.deepEqual([t.bp,t.count,s.wrecks[0]?.count??0],[bp,load.riders-lost,lost])
    assert.equal(t.rider,lost?undefined:'i')
    if (lost) assert.deepEqual(c.changes.at(-1),{kind:'motorise',piece:'i',amount:0})
    assert.ok(L.validate(c.logistics))
  })
  test('§54.2 | '+type+' artillery carriage', () => {
    const c = start('A0127',{[type]:4},'logistics','gun')
    const t = c.logistics.axis.trucks[0]
    const order = 'mount-i-'+t.id
    if (load.guns===null) {
      assert.throws(()=>L.act(c,order),/unavailable/)
      assert.equal(t.rider,undefined)
    } else {
      L.act(c,order)
      assert.equal(t.rider,'i')
      assert.deepEqual(c.changes[0],{kind:'motorise',piece:'i',amount:4,cpa:load.guns})
    }
  })
}

test('F152 | a mixed first line charges only its light trucks, once', () => {
  const c = start('A4033',{light:10,medium:10,heavy:10},'logistics')
  const trucks = c.logistics.axis.trucks
  for (const t of trucks) L.act(c,'attach-'+t.id)
  L.escort(c,['i'],10,journey)
  const groups = ['light','medium','heavy'].map(type=>trucks.find(t=>t.type===type))
  const result = {bp:groups.map(t=>t.bp),left:groups.map(t=>t.count)}
  assert.deepEqual(result,{bp:[25,20,20],left:[6,10,10]})
  // R also takes the maximum BP of the column, then adds light BP again.
  // Preserve that observation separately from the class-specific chart.
  assert.deepEqual(oracle.mixed.B,{bp:[30,25,25],left:[6,7,7]})
  assert.ok(L.validate(c.logistics))
})

for (const slug of ['short-campaign-game','operation-crusader']) {
  test('§§61.35, 62.34 | '+slug+' deployed pools, excluding first line from convoy counts', () => {
    const game = Game.combinedGame(slug,7n)
    try {
      LandOrders.deploy(game)
      const s = game.ctx().logistics
      const trucks = (side,all=false) => ['light','medium','heavy'].map(type=>
        s[side].trucks.filter(t=>t.type===type && (all || !t.attached)).reduce((n,t)=>n+t.count,0))
      if (slug==='operation-crusader') {
        assert.deepEqual(trucks('cw'),oracle.crusader)
        assert.deepEqual(trucks('axis'),oracle.axis)
      } else {
        assert.deepEqual(trucks('cw'),oracle.short)
        // Both R revisions agree on the future production cap (§64.53).
        // Opening stocks come from the Rommel roster, including its attached trucks.
        const setup=JSON.parse(readFileSync('audit/2026-12-28-setup37/reference.json','utf8'))
        assert.deepEqual(oracle.adjusted,setup.short.production)
        for(const side of ['axis','cw']){
          const loose=setup.loose[1][side]
          assert.deepEqual(trucks(side),loose)
          assert.deepEqual(trucks(side,true),loose.map((n,i)=>n+setup.short.attached[side][i]))
        }
      }
    } finally {game.free()}
  })
}
