// Read-only probes for air.md. Export lexical helpers only inside a throwaway realm.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import test from 'node:test'
import '../sim-data.js'

const realm = {SimData: globalThis.SimData}
const source = readFileSync(new URL('../air-game.js', import.meta.url), 'utf8')
runInNewContext(source.replace('globalThis.SandAir={create,',
  'globalThis.SandAir={limits,matchup,shoot,killLimit,wave,aircraft,bombard,loadout,refit,recover,resolve,aaOf,reactionFlak,strike,create,'), realm)
const a = realm.SandAir
const game = () => {
  const c = {group:3, scenario:'operation-crusader', stage:3, turn:57, phase:'air', side:'axis',
    view:{pieces:{},weather:'normal',initiative:'axis'},logs:[],effects:[],emit:t=>c.logs.push(t),
    effect:o=>c.effects.push(o),roll:max=>Math.min(max,3)}
  c.air = a.create(c)
  return c
}
function dice(c,...rolls) {
  c.roll = n => {
    const next = rolls.shift()
    assert.ok(next >= 1 && next <= n, 'Expected a valid scripted roll for d'+n)
    return next
  }
  return rolls
}
function flight(model,count,mission,side='axis',pilots=[]) {
  const q={model},cfg=a.loadout(q,mission,1,false)
  assert.ok(cfg)
  return {q,cfg,count,mission,side,pilots,lost:[],survivors:count}
}
const h='C4029'
const put = (c,id,unit_type) => c.view.pieces[id]={id,nation:'cw',side:'cw',kind:'combat',unit_type,toe:6,location:{hex:h}}

test('P1 Crusader opening rosters, pilot counts and the cap transition',()=>{
  const c=game()
  const cw=c.air.cw.squadrons,axis=c.air.axis.squadrons
  const stats = qs => [qs.reduce((n,q)=>n+q.qty,0), ...[1,2,3,4,5,6].map(k=>qs.flatMap(q=>q.pilots).filter(v=>v===k).length)]
  assert.deepEqual(stats(cw.filter(q=>!q.base.startsWith('M'))),[628,20,15,5,1,0,0])
  assert.equal(cw.reduce((n,q)=>n+q.qty,0),702)
  assert.deepEqual(stats(axis.filter(q=>q.nation==='de')),[286,12,6,3,2,0,1])
  assert.deepEqual(stats(axis.filter(q=>q.nation==='it')),[145,11,5,0,0,0,0])
  assert.equal(axis.some(q=>q.model===45),false)
  for(const [nation,turn,ready,total] of [['it',57,9,12],['de',57,12,16],['cw',38,12,16],['cw',39,18,24]]) {
    const l=a.limits({nation},turn)
    assert.deepEqual([l.ready,l.total],[ready,total])
  }
})
test('P2 Individual duel, order of fire and d66 limits',()=>{
  const c=game()
  const hurricane=a.aircraft(flight(5,1,'cap','cw',[4]),0,0)
  const bf=a.aircraft(flight(65,1,'escort'),0,0)
  assert.deepEqual([bf.pilot,bf.tacair,bf.maneuver,hurricane.tacair,hurricane.maneuver],[0,6,34,4,32])
  assert.equal(a.matchup(hurricane,bf),1)
  assert.deepEqual([-13,-12,-5,-1,1].map(a.killLimit),[0,11,11,13,15])
  const rolls=dice(c,6,1,4,1,1,3)
  a.shoot(c,hurricane,bf,'single',true)
  assert.equal(rolls.length,2)
  a.shoot(c,hurricane,bf,'single',true)
  assert.equal(hurricane.dead,true)
  assert.equal(rolls.length,0)
  const cr=a.aircraft(flight(45,1,'escort'),0,0)
  assert.deepEqual([cr.tacair,cr.maneuver],[3,25])
})
test('P3 Fighter screen and bomber formation bonuses',()=>{
  const c=game()
  const ju=flight(77,24,'pin'),bf=flight(65,18,'escort'),hur=flight(5,21,'cap','cw')
  let n=0
  c.roll=()=>{n++;return 6}
  a.wave(c,[ju,bf,hur])
  // Each escort shoots once, 21 Hurricanes shoot, three excess fighters meet three bombers.
  assert.equal(n,2*(18+21+3+3))
  for(const [count,kills] of [[5,0],[6,1],[17,1],[18,2],[23,2]]) {
    const group=flight(77,count,'pin')
    const attacker=flight(5,1,'cap','cw',[2])
    assert.equal(a.matchup(a.aircraft(attacker,0,0),a.aircraft(group,0,kills)),3-kills)
    const limit=a.killLimit(kills-3)
    dice(c,1,limit-10)
    a.wave(c,[attacker,group])
    assert.deepEqual(attacker.lost,[2])
    const next=flight(5,1,'cap','cw',[2])
    dice(c,1,limit-9,6,6)
    a.wave(c,[next,group])
    assert.equal(next.lost.length,0)
  }
})
test('P4 Failed scramble with no enemy still spends readiness and fuel',()=>{
  const c=game(),q=c.air.axis.squadrons.find(q=>q.model===65)
  const before=q.fuelled
  q.flying=1
  c.air.axis.orders.push({id:q.id,mission:'scramble',count:1,extra:0,h:'B5520',night:false})
  dice(c,6)
  a.resolve(c)
  assert.match(c.logs.join(' '),/scramble fails/)
  assert.equal(c.air.axis.sorties,1)
  assert.equal(q.fuelled,before-1)
  assert.equal(q.fuelDebt.length,1)
  assert.equal(q.armed,before-1)
})
test('P5 Six Bofors points across two mission groups and independent abort roll',()=>{
  const c=game()
  put(c,'aa','Light AA').weapons=[{weapon:'Light AA (Bofors 40mm)',points:6}]
  assert.equal(a.aaOf(c.view.pieces.aa,false),6)
  a.reactionFlak(c,[flight(65,12,'escort'),flight(77,22,'pin')],h,'axis',false)
  assert.equal(c.logs.filter(x=>x.includes('6 AA')).length,2)
  for(const [r,expected] of [[1,0],[4,1]]){
    dice(c,4,6,r,r===1?1:6)
    const hit=a.flak(c,6,22)
    assert.deepEqual([hit.destroyed,hit.aborted],[1,expected])
  }
})
test('P6 Twenty or twenty-one Ju 88D and pin costs',()=>{
  const c=game()
  for(const n of [20,21]){
    const group=flight(77,n,'pin')
    assert.equal(group.cfg.bombload,33)
    dice(c,1,5)
    assert.equal(a.bombard(c,n*33,'pin'),4)
  }
  for(const [id,type] of [['x','Tank'],['y','Artillery'],['z','Infantry']])put(c,id,type)
  dice(c,1,5)
  a.strike(c,[flight(77,21,'pin')],'axis',h,false,new Set())
  assert.deepEqual(c.effects.map(o=>o.piece),['x','y'])
  assert.match(c.logs[0],/693 bomb points/)
})
test('P7 Air recon uses one modified die for eight survivors and prioritises tanks',()=>{
  const c=game()
  put(c,'i','Infantry')
  put(c,'t','Tank')
  const rolls=dice(c,1)
  a.strike(c,[{side:'axis',mission:'recon',survivors:8,cfg:{}}],'axis',h,false,new Set())
  assert.equal(rolls.length,0)
  assert.match(c.logs[0],/Tank 6/)
  assert.doesNotMatch(c.logs[0],/Infantry/)
})
test('P8 Recovery and the German squadron refit example',()=>{
  const c=game(),side=c.air.axis,q=side.squadrons.find(q=>q.model===65)
  dice(c,1,2,3,1)
  for(let i=1;i<=3;i++)a.recover(c,side,q,2)
  assert.deepEqual(Array.from(side.queue,x=>[x.plane,x.pilot,x.due]),[[true,2,174],[false,2,174]])
  c.stage=1
  c.turn=58
  side.squadrons=[q]
  q.base='Crete'
  q.ready=0
  q.qty=q.armed=q.fuelled=12
  a.refit(c,side,false)
  assert.equal(q.ready,10)
})

// Closing phases. Start from deployed Combined games in memory, then isolate
// the phase, seed and (for P11) raider location. Do not touch browser saves.
import {Game, LandOrders} from '../land-runtime.mjs'
function scene(phase,side,slug='grazianis-offensive'){
  const g=Game.combinedGame(slug,7n)
  try {
    LandOrders.deploy(g)
    const s=JSON.parse(g.save())
    s.sandfront.queue=[]
    s.player_a=side
    s.clock.phase=phase
    if(phase==='organisation')s.initiative=side
    else s.clock.half='A'
    if(phase==='movement-combat')s.clock.segment='movement'
    return s
  } finally {g.free()}
}
function run(s,fn) {
  const g=Game.load(JSON.stringify(s))
  try {return fn(g,order=>JSON.parse(g.apply(s.player_a,JSON.stringify(order))))}
  finally {g.free()}
}
test('P9 Actual Aresca and CV33 eligibility, a 4/4/6 patrol, disclosure, stock and exclusions',()=>{
  const s=scene('patrol','axis'),hq='unit:it:aresca-1st-regt-hq',tank='unit:it:xxil-tank-bn'
  const scout='unit:it:63-bersaglieri-mitrg-coy',target='C3922'
  assert.equal(s.pieces[hq].kind,'hq')
  assert.deepEqual(s.pieces[hq].weapons,[{weapon:'CV33',points:1}])
  assert.equal(s.pieces[tank].weapons[0].weapon,'CV33')
  assert.equal(s.pieces['unit:cw:3-cldgds'].toe,6)
  s.rng.seed=28
  const patrol=(id,exclude=[])=>({patrol:{target,sources:[[id,1]],exclude}})
  run(s,(g,apply)=>{
    assert.equal(apply(patrol(hq)).illegal.case,'16.11')
    assert.equal(apply(patrol(tank)).illegal.case,'16.11')
    const stocks=JSON.stringify(g.state.logistics)
    const p=apply(patrol(scout)).ok.find(e=>e.patrolled).patrolled
    assert.deepEqual([p.survival_die,p.recon_die,p.objective_die],[4,4,6])
    assert.deepEqual([p.captured,p.killed,p.objective_killed],[0,0,1])
    assert.deepEqual(p.described,[{piece:'unit:cw:1-krrc',toe:6}])
    const total=(l,k)=>[...Object.values(l.dumps),...Object.values(l.units),...l.trucks.map(t=>t.cargo)].reduce((n,x)=>n+(x[k]||0),0)
    const was=JSON.parse(stocks).axis,is=g.state.logistics.axis
    assert.deepEqual(['ammo','fuel','stores','water'].map(k=>total(was,k)-total(is,k)),[1,2,0,0])
  })
  run(s,(_,apply)=>{
    const p=apply(patrol(scout,['unit:cw:1-krrc'])).ok.find(e=>e.patrolled).patrolled
    assert.equal(p.described.length,1)
    assert.notEqual(p.described[0].piece,'unit:cw:1-krrc')
  })
})
test('P10 Three dummy formations cost ten stores each and a fourth is refused',()=>{
  run(scene('organisation','cw'),(g,apply)=>{
    const ledger=structuredClone(g.state.logistics),dumps=ledger.cw.dumps,hexes=['C3922','C3020','C3721','C3520']
    for(const h of hexes)(dumps[h]??={ammo:0,fuel:0,stores:0,water:0}).stores=25
    g.state.logistics=ledger
    const place=hex=>apply({'place-dummy-tank':{hex}})
    for(const h of ['C3922','C3020','C3721'])assert.ok(place(h).ok)
    assert.equal(place('C3520').illegal.case,'16.43')
    assert.deepEqual(hexes.map(h=>g.state.logistics.cw.dumps[h].stores),[15,15,15,25])
  })
})
test('P11 Adjacent LRDG raid on guarded Rommel, all two-dice totals and short-game cap',()=>{
  const s=scene('movement-combat','cw','rommels-arrival'),piece='unit:cw:lrdg-1',order={'raid-rommel':{piece}}
  const rommel='unit:de:rommel'
  assert.equal(s.pieces[rommel].location.hex,'A1816')
  assert.ok(s.pieces[piece].hidden)
  s.pieces[piece].location.hex='A1816'
  run(s,(_,apply)=>assert.equal(apply(order).illegal.case,'27.61'))
  s.pieces[piece].location.hex='A1817'
  for(const [i,seed] of [54,5,6,7,2,3,17,1,4,94,117].entries()){
    s.rng.seed=seed
    run(s,(g,apply)=>{
      const event=apply(order).ok.find(e=>e['rommel-raided'])['rommel-raided']
      const roll=i+2,after=JSON.parse(g.save())
      assert.equal(event.roll,roll)
      assert.equal(event.lrdg_eliminated,[3,9,11].includes(roll))
      assert.equal(after.pieces[rommel].location==='eliminated',roll===12)
      assert.equal(after.axis_initiative_pinned_through,roll===2?28:undefined)
      if(roll===4||roll===10){
        assert.equal(event.result,'none')
        assert.equal(after.pieces[piece].cp_spent,10)
        assert.ok(!after.pieces[piece].hidden)
        assert.equal(apply(order).illegal.case,'27.64')
      }
    })
  }
})
