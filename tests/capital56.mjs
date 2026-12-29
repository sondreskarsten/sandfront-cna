// §64.71 and §64.74. Controlled positions on real deployed campaigns.
// Reposition units and the clock, then issue the actual side's last
// patrol order at each boundary. No edits to scores or victory history.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Game,LandOrders} from '../land-runtime.mjs'
import {fixture,issue,roundTrip,view} from './video-tools.mjs'

const read=path=>JSON.parse(readFileSync(new URL('../'+path,import.meta.url),'utf8'))
const {places}=read('vendor/cna/data/map/places.json')
const cities=['alexandria-west','alexandria-east','cairo'].flatMap(id=>{
  const p=places.find(x=>x.id===id)
  return p.hexes??[p.hex]
})
const credits=g=>['axis','cw'].map(side=>globalThis.SandProduction.score(g.ctx({side})))
const cases=[
  {slug:'campaign-game',opening:[2493,958],balance:[2493,958],
    soldiers:['114th-infantry-bn','116th-infantry-bn','118th-infantry-bn','119th-infantry-bn',
      '129th-infantry-bn','133rd-infantry-bn','146th-infantry-bn']},
  {slug:'short-campaign-game',opening:[2401,878],balance:[2396,878],
    soldiers:['32nd-ccnn-bn','33rd-ccnn-bn','56th-ccnn-bn','59th-ccnn-bn',
      '60th-ccnn-bn','7th-ccnn-bn','3rd-bersaglieri-mitrg-bn']}
]

function closeWindows(g){
  for(let i=0;i<30;i++){
    const v=view(g)
    if(!v.support)return
    issue(g,v.to_act,{campaign:'end'})
  }
  assert.fail('support windows did not close')
}

function deployment({slug,opening,balance}){
  const g=Game.combinedWithOpening(slug,7n,true,{})
  try{
    LandOrders.deploy(g)
    assert.deepEqual(credits(g),opening)
    if(slug==='short-campaign-game'){
      const offer=view(g).support.commands.find(o=>o.id==='buy-it16-5')
      assert.match(offer.detail,/Turn 27/)
      issue(g,'axis',{campaign:offer.id})
      assert.deepEqual(g.state.production.axis.orders.it16,{25:5})
    }
    assert.deepEqual(credits(g),balance)
    closeWindows(g)
    issue(g,view(g).to_act,{'declare-initiative':{player_a:'cw'}})
    closeWindows(g)
    assert.equal(view(g).clock.phase,'organisation')
    const s=JSON.parse(g.save())
    if(slug==='short-campaign-game')return s
    // Send the real September preplay plans through both booking windows
    // before making the later jump. Preserve the save validation evidence.
    Object.assign(s.clock,{stage:3,phase:'patrol',half:'B',segment:null})
    const q=Game.load(JSON.stringify(s))
    try{
      issue(q,view(q).to_act,'pass')
      closeWindows(q)
      assert.equal(view(q).clock.game_turn,2)
      return JSON.parse(q.save())
    }finally{q.free()}
  }finally{g.free()}
}

function position(spec){
  const s=deployment(spec)
  for(const p of Object.values(s.pieces))if(p.side==='cw'&&p.location?.hex)p.location='eliminated'
  for(const [i,id] of spec.soldiers.entries()){
    const p=s.pieces['unit:it:'+id]
    assert.ok(p.location.hex)
    assert.equal(p.kind,'combat')
    assert.deepEqual([p.id_code,p.toe],id==='3rd-bersaglieri-mitrg-bn'?['n',6]:['x',5])
    p.location={hex:cities[i]}
    delete p.attached_to
    s.sandfront.logistics.axis.dumps[cities[i]]={ammo:20,fuel:100,stores:100,water:100}
  }
  return s
}

function patrol(s,turn,stage,balance){
  const clock={game_turn:turn,stage,phase:'patrol',half:'B',segment:null}
  const g=Game.load(JSON.stringify({...s,clock,player_a:'cw'}))
  try{
    const before=view(g)
    assert.equal(before.to_act,'axis')
    assert.ok(!before.support&&!before.over)
    assert.deepEqual(credits(g),balance)
    const events=issue(g,'axis','pass')
    const over=view(g).over
    if(over){
      assert.deepEqual(events.filter(e=>e['game-over']).map(e=>e['game-over'].report),[over])
      assert.equal(view(g).to_act,null)
      assert.deepEqual(LandOrders.candidates(g,view(g)),[])
      roundTrip(g)
    }else{
      closeWindows(g)
      assert.ok(view(g).to_act)
      if(stage===3){
        assert.ok(LandOrders.candidates(g,view(g)).length)
        roundTrip(g)
      }
    }
    return JSON.parse(g.save())
  }finally{g.free()}
}

function automatic(s,turn){
  assert.equal(s.clock.game_turn,turn+1)
  assert.equal(s.clock.stage,1)
  assert.equal(s.over.axis,'strategic')
  assert.match(s.over.automatic,/^64\.71:/)
  assert.ok(s.over.automatic.includes('through Game-Turn '+turn))
  assert.ok(!s.over.points&&!s.over.scored)
}

test('§64.71 | reference hexes and game weeks',()=>{
  assert.deepEqual(cities,['E3613','E3714','E1730','E1829','E1830','E1930','E1931'])
  const {rows}=read('vendor/cna/data/tables/calendar.json')
  assert.deepEqual(rows.filter(r=>[40,41,42,110,111].includes(r.game_turn))
    .map(r=>[r.game_turn,r.year,r.month,r.week]),[
    [40,1941,7,2],[41,1941,7,3],[42,1941,7,4],[110,1942,12,4],[111,1943,1,1]])
})

for(const spec of cases)test('§64.71 | '+spec.slug+' uninterrupted hold, broken hold and final points',()=>{
  const first=position(spec)
  const close=(s,gt,stage)=>patrol(s,gt,stage,spec.balance)
  const seventh='unit:it:'+spec.soldiers[6]
  const at41=close(first,40,3)
  assert.deepEqual(at41.axis_held_since,{game_turn:41,opstage:1})
  const a=close(at41,41,1), b=close(a,41,2)
  assert.deepEqual(a.axis_held_since,at41.axis_held_since)
  assert.deepEqual(b.axis_held_since,at41.axis_held_since)
  automatic(close(b,41,3),41)

  // Missing a single Cairo hex resets the period. Restoring its unit
  // before the next turn end gives two positive turn-end observations
  // but no full calendar turn held.
  const gap=structuredClone(at41)
  gap.pieces[seventh].location='eliminated'
  const lost=close(gap,41,1)
  assert.ok(!lost.axis_held_since)
  lost.pieces[seventh].location={hex:cities[6]}
  const restored=close(lost,41,2)
  const later=close(restored,41,3)
  assert.deepEqual(later.axis_held_since,{game_turn:41,opstage:3})
  assert.ok(!later.over)

  // Supply also matters. Keep the men in all seven hexes.
  const dry=structuredClone(at41)
  for(const [h,stock] of Object.entries(dry.sandfront.logistics.axis.dumps)){
    if(h!=='Tripoli')Object.assign(stock,{ammo:0,fuel:0,stores:0,water:0})
  }
  assert.ok(!close(dry,41,1).axis_held_since)

  const at111=close(first,110,3)
  const final=close(close(at111,111,1),111,2)
  automatic(close(final,111,3),111)
  // Change just one holder at the final patrol. Now ordinary scoring
  // applies. Only unused production scores in this isolated position.
  final.pieces[seventh].location='eliminated'
  const report=close(final,111,3).over
  assert.ok(!report.automatic)
  const [axis,cw]=spec.balance
  assert.deepEqual(report.points,{axis,cw})
  assert.deepEqual(report.scored.filter(x=>x.points).map(x=>[x.objective,x.holder,x.points]),[
    ['Unused production (§64.74)','axis',axis],['Unused production (§64.74)','cw',cw]])
})

test('§64.74 | archived final patrol and four separate standard campaign reports',()=>{
  const g=Game.load(fixture('campaign-game-7-last-order.json'))
  try{
    assert.deepEqual(credits(g),[2247,870])
    issue(g,'axis','pass')
    const report=view(g).over
    assert.ok(!report.automatic)
    assert.deepEqual(report.points,{axis:2322,cw:870})
    assert.equal(report.scored.find(x=>x.objective==='benghazi').points,75)
  }finally{g.free()}
  const runs=read('audit/2026-12-28-campaign-comparison/campaigns.json')
  assert.deepEqual(runs.map(x=>x.seed),[7,19,23,41])
  const totals=[0,0]
  for(const {standard:{axis,cw}} of runs){
    assert.equal(axis.score,axis.objectives+axis.unused)
    assert.equal(cw.score,cw.objectives+cw.unused)
    assert.ok(axis.cp>0&&axis.resolvedAssaults>0)
    totals[0]+=axis.unused
    totals[1]+=axis.score
  }
  assert.deepEqual(totals,[8907,9287])
})
