import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Game,LandOrders} from '../land-runtime.mjs'
import {issue,reopen,roundTrip,view,movement} from './video-tools.mjs'

const data=name=>JSON.parse(readFileSync(new URL('../vendor/cna/data/'+name+'.json',import.meta.url)))
const cw=n=>'unit:cw:'+n
const routes=[
  {units:['1-dur-lt','4-rtr','2-sctgds','3-cldgds','22-gds'],from:'C3723',path:['C3722','C3821']},
  {units:['2-rflbde','8-fld','2-3-laa'],from:'C3824',path:['C3823','C3822']},
  {units:['6-auscav','11-hus','3-rha','4-rha','2-rtr','7th-armored-div-hq'],from:'C3521',path:['C3620']}
]

// A reduced movement exercise. The log supplies stacks and endpoints.
// Use actual campaign and Crusader counters, make the cavalry available,
// and build the missing LAA record from the CW roster and its own row.
// Intermediate hexes, fuel and strengths are controls. There is no enemy
// opposition or formal Brevity victory condition in this position.
function controlled(t){
  const initial=movement('cw')
  const game=Game.newGame('operation-crusader',5n)
  t.after(()=>game.free())
  LandOrders.deploy(game)
  const later=JSON.parse(game.save())
  const row=data('oa/cw').formations.flatMap(f=>f.units).find(x=>x.id===cw('2-3-laa'))
  const stats=data('tables/unit-characteristics').rows.find(r=>r.nation==='cw'&&r.id_code===row.id_code)
  const laa={...initial.pieces[cw('8-fld')],id:row.id,parent:row.parent,id_code:row.id_code,toe:row.toe[0].points,
    weapons:row.toe,cpa:String(stats.cpa),equivalent:stats.equivalent}
  const pieces={}
  for(const {units,from} of routes)for(const id of units.map(cw)){
    const p=structuredClone(id===row.id?laa:(initial.pieces[id]??later.pieces[id]))
    p.location={hex:from}
    delete p.attached_to
    pieces[id]=p
  }
  pieces[cw('6-auscav')].status=null
  const trains=Object.values(initial.pieces).filter(p=>p.kind==='supply-unit'&&p.side==='cw')
  for(const [i,{from}] of routes.entries()){
    const p=trains[i]
    p.location={hex:from}
    p.load={fuel:60,ammo:0}
    pieces[p.id]=p
  }
  initial.pieces=pieces
  initial.fleet={}
  initial.fleet_strikes={}
  initial.planned=[]
  initial.motorisation={cw:{},axis:{}}
  initial.initiative='cw'
  initial.clock.game_turn=32
  return initial
}

test('39:08–39:28 | three movement entries visible at 39:22 in a controlled GT32 movement window',t=>{
  const sides=data('map/hexsides').hexsides
  const features=(a,b)=>sides.find(e=>e.key===[a,b].sort().join('|'))?.features??[]
  assert.deepEqual(features('C3723','C3722'),['track'])
  assert.deepEqual(features('C3722','C3821'),['track','unfinished-railroad'])
  assert.ok(features('C3824','C3823').includes('unfinished-road'))
  assert.ok(features('C3823','C3822').includes('unfinished-road'))
  assert.deepEqual(features('C3521','C3620'),[])
  const initial=controlled(t)
  const g=reopen(t,JSON.stringify(initial))
  assert.equal(view(g).clock.game_turn,32)
  assert.equal(view(g).to_act,'cw')
  const breakdown=[]
  for(const [i,{units,from,path}] of routes.entries()){
    const pieces=units.map(cw)
    const events=issue(g,'cw',{move:{pieces,path}})
    const moves=events.map(e=>e.moved).filter(Boolean)
    assert.deepEqual(moves,path.map((to,k)=>({from:k?path[k-1]:from,to,pieces,cost:i===2?2:1})))
    const debits=events.map(e=>e['fuel-spent']).filter(Boolean)
    assert.deepEqual(debits.map(e=>e.fuel),[[2],[1,1],[1,1,1,1,2]][i])
    breakdown.push(...events.map(e=>e['broke-down']).filter(Boolean))
    const after=JSON.parse(g.save())
    for(const id of pieces){
      assert.equal(after.pieces[id].location.hex,path.at(-1))
      assert.equal(after.pieces[id].cp_spent,2)
    }
    roundTrip(g)
  }
  // Control consequences of these borrowed forces and the continuous
  // opening seed. The recording gives no breakdown results for these moves.
  assert.deepEqual(breakdown.map(b=>[b.piece,b.reading,b.percent,b.points]),
    [[cw('4-rtr'),64,25,3],[cw('2-rtr'),12,0,0]])
  issue(g,'cw','end-segment')
  roundTrip(g)
})

test('39:36–40:05 | four logged d66 pairs cannot establish damage without target class and fire strength',()=>{
  // The frame at 39:45 supplies the four readings. There is no demonstrated
  // assignment from any of them to one of these 36 class and column pairs.
  const {columns,rows}=data('tables/barrage-results')
  assert.equal(columns.length,9)
  const dice=[22,44,65,36]
  const partitions=dice.map(n=>{
    const selected=rows.filter(r=>r.dice.from<=n&&n<=r.dice.to)
    assert.equal(selected.length,36)
    assert.equal(new Set(selected.map(r=>r.class+'/'+r.column)).size,36)
    return ['no-effect','pinned','lose-1','lose-2'].map(k=>selected.filter(r=>r.result===k).length)
  })
  assert.deepEqual(partitions,[[26,7,3,0],[15,10,10,1],[1,9,14,12],[19,8,9,0]])
})
