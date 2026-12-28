import assert from 'node:assert/strict'
import {test} from 'node:test'
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {Game,LandOrders} from '../land-runtime.mjs'
import {view,issue,reopen,roundTrip,movement} from './video-tools.mjs'

const audit = new URL('../audit/2026-12-27-recovery/',import.meta.url)
const r = JSON.parse(readFileSync(new URL('oracle.json',audit),'utf8'))
const rules = process.env.SANDFRONT_RULES
if (rules) test('Reproduce recovery samples against clean R 15c342c', () => {
  const git = (...args) => execFileSync('git',['-C',rules,...args],{encoding:'utf8'}).trim()
  assert.equal(git('rev-parse','HEAD'),'15c342cad04e06f800bce5d1847d7692d3af5384')
  assert.equal(git('status','--porcelain','--','R','data','NAMESPACE','data-raw/json'),'')
  const output = execFileSync(process.env.RSCRIPT || 'Rscript',
    ['--vanilla',fileURLToPath(new URL('check.R',audit))],
    {cwd:fileURLToPath(new URL('../',import.meta.url)),encoding:'utf8'})
  assert.deepEqual(JSON.parse(output),r)
})

const L = globalThis.SandLogistics
function repair(hex,side='axis',sites={}) {
  const c = {scenario:'grazianis-offensive',turn:1,stage:1,group:1,phase:'truck-repair',side,
    view:{pieces:{},weather:'normal',zoc:{},repair_sites:{[side]:sites}},emit(){},effect(){},roll:()=>1}
  c.logistics = L.create(c)
  Object.assign(c.logistics[side],{trucks:[],dumps:{},wrecks:[{hex,type:'light',count:2,fuel:3}]})
  return c
}
const has = (c,id) => L.options(c).some(o=>o.id===id)
function denied(c,id) {
  assert.ok(!has(c,id),id)
  const before = JSON.stringify(c.logistics)
  assert.throws(()=>L.act(c,id))
  assert.equal(JSON.stringify(c.logistics),before)
}
function next(c) {
  L.finish(c)
  if (++c.stage>3) {c.stage=1;c.turn++}
  c.logistics = JSON.parse(JSON.stringify(c.logistics))
  assert.ok(L.validate(c.logistics))
  L.begin(c)
}
const trip = 'tow-0-Tripoli'
const shop = 'workshop-Tripoli-light-axis'

test('8.85 | the road from Nofilia ends at A2802, no direct jump from A2703', () => {
  const c = repair('A2703')
  L.begin(c)
  assert.equal(r.nofilia,'8.85')
  denied(c,trip)
  // R separately uses an air chart for direction and refuses this approach.
  assert.deepEqual(r.distance,[65,64,65])
  assert.equal(r.approach,'21.67')
  L.act(c,'tow-0-A2802')
  assert.equal(c.logistics.axis.wrecks[0].hex,r.exit[0])
  denied(c,trip)
  next(c)
  assert.ok(has(c,trip))
})

test('F214 A | depart from A2802, arrive in stage six, repair in the next phase', () => {
  assert.deepEqual(r.exit,['A2802','light truck','Tripoli','axis'])
  const c = repair(r.exit[0])
  L.deposit(c,'Tripoli',{fuel:10,stores:10})
  L.begin(c)
  assert.ok(has(c,trip))
  L.act(c,trip)
  for (const [i,stage] of r.stages.entries()) {
    if (i) next(c)
    const w = c.logistics.axis.wrecks[0]
    assert.equal(w.fuel,3)
    assert.equal(w.count,2)
    if (stage==='Tripoli') {
      assert.equal(w.hex,stage)
      assert.ok(!w.towRoad)
    } else {
      assert.equal(w.hex,'A2802')
      assert.equal('in tow to Tripoli, stage '+(6-w.towRoad.left)+' of 6',stage)
    }
    denied(c,trip)
    denied(c,shop)
  }
  assert.equal(r.early,'22.13')
  next(c)
  assert.deepEqual(r.offer,['Tripoli','axis'])
  L.act(c,shop)
  const {trucks,dumps} = c.logistics.axis
  assert.deepEqual([trucks[0].count,dumps.Tripoli.fuel,dumps.Tripoli.stores],r.repair)
  assert.equal(trucks[0].fuel,3)
})

test('8.82 | no Commonwealth Tripoli tow, no transport out of an enemy zone', () => {
  assert.equal(r.other,'8.82')
  assert.equal(r.variant,'21.63') // R B is a separate ruling, no native toggle.
  const cw = repair('A2802','cw')
  L.begin(cw)
  denied(cw,trip)
  const c = repair('A2802')
  c.view.campaign_zoc = {axis:['A2802']}
  L.begin(c)
  denied(c,trip)
})

test('Older A2703 journeys retain remaining stages and reject invalid markers', () => {
  const c = repair('A2703')
  const w = c.logistics.axis.wrecks[0]
  Object.assign(w,{towRoad:{left:3},towed:'1.1'})
  const invalid = structuredClone(c.logistics)
  invalid.axis.wrecks[0].hex='A2704'
  assert.throws(()=>L.validate(invalid),/broken truck/)
  assert.ok(L.validate(c.logistics))
  L.begin(c)
  for (const left of [3,2,1]) {
    assert.equal(c.logistics.axis.wrecks[0].towRoad.left,left)
    denied(c,trip)
    next(c)
  }
  assert.equal(c.logistics.axis.wrecks[0].hex,'Tripoli')
})

for (const partial of [true,false]) test('21.63 | '+(partial?'partial':'whole')+' tow conserves all four commodities and onboard fuel', () => {
  const c = repair('A2704','axis',{A2703:'temporary'})
  Object.assign(c.logistics.axis.wrecks[0],{type:'medium',count:3,fuel:8,cargo:{ammo:3,fuel:5,stores:4,water:7}})
  L.begin(c)
  L.act(c,'tow-0-A2703'+(partial?'-part':''))
  const rows = c.logistics.axis.wrecks
  assert.deepEqual(rows.map(w=>[w.hex,w.count,w.fuel]),partial?[['A2704',1,3],['A2703',2,5]]:[['A2703',3,8]])
  const stocks = rows.map(({cargo:x})=>[x.ammo,x.fuel,x.stores,x.water])
  assert.deepEqual(stocks,partial?r.split:[r.whole])
  assert.deepEqual(r.whole.map((_,i)=>stocks.reduce((v,x)=>v+x[i],0)),r.whole)
  assert.ok(L.validate(JSON.parse(JSON.stringify(c.logistics))))
  denied(c,'tow-'+(rows.length-1)+'-A2802')
})

function refused(g,o) {
  const before = g.save()
  const result = JSON.parse(g.apply('cw',JSON.stringify(o)))
  assert.ok(result.illegal)
  assert.equal(g.save(),before)
  return result.illegal.case
}

test('22.65 | squadron load limit and prohibition against retowing moved points', t => {
  const game = Game.newGame('operation-crusader',5n)
  t.after(()=>game.free())
  LandOrders.deploy(game)
  const s = JSON.parse(game.save())
  s.clock={game_turn:s.clock.game_turn,stage:1,phase:'repair',half:'A'}
  s.player_a='cw'
  const piece = 'unit:cw:tank-delivery-a'
  s.pieces[piece].location={hex:'E2020'}
  s.broken_down={E2020:[{side:'cw',nation:'cw',weapon:'Matilda',points:4,this_stage:0}]}
  const tow = (points,to)=>({'move-workshop':{piece,path:[to],tow:[{weapon:'Matilda',points}],reserve:[]}})
  const g = reopen(t,JSON.stringify(s))
  assert.equal(refused(g,tow(4,'E2021')),r.tooMany)
  issue(g,'cw',tow(2,'E2021'))
  const rows = JSON.parse(g.save()).broken_down
  assert.deepEqual([rows.E2020[0].points,rows.E2021[0].points],r.loads)
  assert.equal(r.second,'ok') // Direct R call ignores the moved marker.
  assert.equal(r.callbackAgain,0)
  assert.equal(refused(g,tow(1,'E2022')),'21.6x')
  roundTrip(g)
  const alternative = reopen(t,JSON.stringify(s))
  assert.deepEqual(r.squadDistance,[10,10,9])
  assert.equal(r.suggested,'ok')
  assert.equal(refused(alternative,tow(3,r.squad[1])),'21.6x')
  const event = issue(alternative,'cw',tow(3,'E2021')).find(e=>e.towed)
  assert.equal(event.towed.points,3)
})

test('28.13 | guard CPA, prisoner charge and second-march refusal survive reload', t => {
  const s = movement('cw')
  s.clock.phase='truck-convoy'
  delete s.clock.segment
  const piece = 'unit:cw:1-krrc'
  s.pieces[piece].location={hex:'E2020'}
  s.prisoners={cw:{E2020:5}}
  const g = reopen(t,JSON.stringify(s))
  issue(g,'cw',{'detail-guards':{piece,points:1}})
  const guard = game => Object.values(view(game).pieces).find(x=>x.guard===piece)
  assert.deepEqual(r.foot,[true,true,true,true,false,false])
  assert.equal(Number(guard(g).cpa),r.guard)
  const march = (from,path)=>({'march-prisoners':{points:5,from,path}})
  const path = ['E2021','E2022','E2023','E2024']
  assert.equal(refused(g,march('E2020',[...path,'E2025'])),r.refusals[0])
  const e = issue(g,'cw',march('E2020',path)).find(e=>e['prisoners-marched'])['prisoners-marched']
  const loaded = reopen(t,g.save())
  assert.deepEqual([view(loaded).prisoners.cw.E2024,e.cp,Number(guard(loaded).cp_spent)],r.march)
  assert.equal(refused(loaded,march('E2024',['E2025'])),r.refusals[1])
})
