import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Game,LandOrders} from '../land-runtime.mjs'
import {roundTrip,issue,view} from './video-tools.mjs'

const data=path=>JSON.parse(readFileSync(new URL('../vendor/cna/data/'+path+'.json',import.meta.url)))
const light='unit:it:lxiiil-tank-bn'
const medium='unit:it:im-tank-bn'
const move=(piece,...path)=>({move:{pieces:[piece],path}})

function firstMove(t,seed,side,pieces){
  const g=Game.newGame('grazianis-offensive',BigInt(seed))
  t.after(()=>g.free())
  LandOrders.deploy(g)
  const events=issue(g,'axis',{'declare-initiative':{player_a:side}})
  const dice=events.map(e=>e['die-rolled']?.value).filter(Boolean)
  // Wait for the chosen player's reorganisation. Every detachment is paid.
  let reorganised=false
  for(let i=0;i<12;i++){
    const v=view(g)
    if(v.clock.segment==='movement'){
      assert.equal(v.to_act,side)
      assert.ok(reorganised)
      return {g,dice,weather:v.weather}
    }
    if(v.clock.phase==='organisation'&&v.to_act===side){
      for(const piece of pieces)issue(g,side,{detach:{piece}})
      reorganised=true
    }
    issue(g,v.to_act,'pass')
  }
  assert.fail('Movement did not open')
}

test('0:41:51, 2:15:15 | rain prices a road as track, sand doubles local movement, distant storms leave it unchanged',t=>{
  const rows=data('tables/terrain-effects').rows
  const road=rows.find(r=>r.terrain==='road'),clear=rows.find(r=>r.terrain==='clear')
  assert.deepEqual([road.cp.mot,road.breakdown],[0.5,0.5])
  assert.deepEqual([clear.cp.mot/2,clear.breakdown/2],[1,2])
  const edges=data('map/hexsides').hexsides
  const step=(a,b)=>edges.find(e=>e.key===[a,b].sort().join('|')).features
  assert.ok(step('C4120','C4020').includes('road'))
  assert.ok(step('C4218','C4118').includes('track'))
  for(const [seed,sky,roll,roadCost,roadBP,trackCost] of [
    [5,'normal',[2,1],0.5,0.5,1],
    [1,{rainstorm:{sheets:['B','C','D']}},[6,3,6],1,2,1],
    [43,{sandstorm:{sheets:['B','C','D']}},[6,1,6],1,0.5,2],
    [4,{sandstorm:{sheets:['B','D']}},[5,5,5],0.5,0.5,1]
  ]){
    const {g,dice,weather}=firstMove(t,seed,'axis',[light,medium])
    assert.deepEqual(weather,sky)
    assert.deepEqual(dice,roll)
    for(const [id,from,to,cost,points] of [
      [light,'C4120','C4020',roadCost,roadBP],[medium,'C4218','C4118',trackCost,2]
    ]){
      const events=issue(g,'axis',move(id,to))
      assert.deepEqual(events.find(e=>e.moved).moved,{from,to,cost,pieces:[id]})
      const p=view(g).pieces[id]
      assert.equal(p.cp_spent,1+cost)
      assert.equal(p.breakdown_halves/2,points)
    }
    roundTrip(g)
  }
})

test('2:14:03–2:15:45 | identical breakdown reading in heat and normal weather, then a local sandstorm',t=>{
  const bar=data('tables/weapon-systems').rows.find(r=>r.nation==='it'&&r.weapon==='M 11/39').bar
  assert.equal(bar,'1R')
  const {columns,rows}=data('tables/breakdown')
  const rate=(index,die)=>rows.find(r=>r.column===columns[index].id&&r.dice.from<=die&&die<=r.dice.to).percent
  for(const [seed,sky,die,pct,loss] of [[5,'normal',64,25,2],[33,'hot',64,33,3],[233,'sandstorm',32,10,1]]){
    const {g,weather}=firstMove(t,seed,'axis',[medium])
    if(sky==='sandstorm')assert.ok(weather.sandstorm.sheets.includes('C'))
    else assert.equal(weather,sky)
    const events=issue(g,'axis',move(medium,'C4118','C4017'))
    const p=view(g).pieces[medium]
    const bp=p.breakdown_halves/2
    assert.equal(bp,4)
    const band=columns.findIndex(c=>bp>=c.min&&bp<=c.max)
    assert.equal(columns[band].id,'4-10')
    assert.equal(rate(band+1+(sky==='normal'?0:1),die),pct)
    if(sky==='sandstorm')assert.equal(rate(band+1,die),0)
    const result=events.find(e=>e['broke-down'])['broke-down']
    assert.deepEqual(result,{piece:medium,weapon:'M11/39',reading:die,percent:pct,points:loss})
    assert.equal(Math.ceil(7*pct/100),loss)
    assert.equal(p.toe,7-loss)
    assert.equal(p.weapons[0].points,p.toe)
    roundTrip(g)
  }
})

test('2:15:15–2:15:45 | the Nile Delta is sheltered from sand, rain blocks an unbridged river crossing',t=>{
  const cavalry='unit:cw:2-nz-cv', foot='unit:cw:1-wlch'
  const hexes=data('map/hexes').hexes
  assert.equal(hexes.find(h=>h.id==='E3614').terrain,'delta')
  assert.equal(hexes.find(h=>h.id==='E3513').terrain,'clear')
  const edges=data('map/hexsides').hexsides
  assert.deepEqual(edges.find(e=>e.key==='E1729|E1730').features,['major-river'])
  for(const [seed,sky] of [[5,'normal'],[39,'rainstorm'],[245,'sandstorm']]){
    const {g,weather}=firstMove(t,seed,'cw',[cavalry])
    if(sky==='normal')assert.equal(weather,sky)
    else assert.deepEqual(weather[sky].sheets,['D','E'])
    const from=view(g).pieces
    assert.equal(from[cavalry].location.hex,'E3613')
    assert.equal(from[foot].location.hex,'E1730')
    // Split only by the order being considered, with identical fuel and CP.
    function check(piece,to,cost){
      const trial=g.fork()
      try{
        const order=move(piece,to)
        if(cost===null){
          const before=trial.save()
          const result=JSON.parse(trial.apply('cw',JSON.stringify(order)))
          assert.equal(result.illegal?.case,'29.5x')
          assert.ok(before===trial.save())
        }else{
          const events=issue(trial,'cw',order)
          const step=events.find(e=>e.moved).moved
          assert.equal(step.to,to)
          assert.equal(step.cost,cost)
          assert.equal(view(trial).pieces[piece].location.hex,to)
        }
      }finally{trial.free()}
    }
    check(cavalry,'E3614',sky==='rainstorm'?null:4)
    check(cavalry,'E3513',sky==='normal'?0.5:1)
    check(foot,'E1729',sky==='rainstorm'?null:10)
    roundTrip(g)
  }
})
