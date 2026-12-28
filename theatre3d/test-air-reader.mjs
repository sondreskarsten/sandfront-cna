import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {currentAirOrder} from '../audit/2026-12-26-play/air-orders.mjs'
import {Game,LandOrders} from '../land-runtime.mjs'
import {airReader} from './air-reader.js'

function inspect(game){
  const save=game.save(),view=JSON.parse(game.view()),report=game.situation()
  const source=JSON.stringify([view,report])
  const rows=airReader(view,report)
  assert.equal(JSON.stringify([view,report]),source)
  assert.ok(save===game.save())
  assert.equal(rows.length,report.pages.air.length)
  assert.equal(new Set(rows.map(r=>r.id)).size,rows.length)
  for(const row of rows){
    assert.equal(row.side,view.to_act)
    assert.deepEqual(row.metrics.map(m=>m.icon),['fuel','ammo','flight','readiness'])
    assert.ok(row.location&&row.name&&row.note)
    for(const m of row.metrics){
      assert.ok(m.ratio>=0&&m.ratio<=1&&m.title.length<=10&&m.label.length<=10&&m.detail)
      assert.notEqual(m.level,'unknown')
    }
  }
  return {view,report,rows}
}

function replay(game,opening,archived){
  const {view,report,rows}=opening
  const bomber=rows.find(r=>r.id===(archived?'A22':'A21'))
  assert.equal(bomber.hex,'B4933')
  assert.equal(bomber.variant,'triple')
  assert.deepEqual(bomber.metrics.map(m=>m.level),['full','full','info','empty'])
  assert.deepEqual(bomber.metrics.map(m=>m.ratio),[1,1,0,0])
  assert.match(bomber.metrics[3].detail,/0 of 12/)
  assert.equal(rows.find(r=>r.id==='A7').biplane,true)
  for(const patch of [{side:'cw'},{turn:10},{stage:3},{pages:null}]){
    assert.deepEqual(airReader(view,{...report,...patch}),[])
  }
  assert.deepEqual(airReader({...view,combined:false},report),[])
  assert.deepEqual(airReader({...view,over:true},report),[])
  assert.deepEqual(airReader({...view,clock:{game_turn:2,stage:1},support:{turn:1,stage:3}},
    {...report,stage:3}),rows)
  const sample=patch=>airReader(view,{...report,pages:{air:[{...report.pages.air[0],...patch}]}})[0]
  assert.equal(sample({id:'C8'}),undefined)
  assert.equal(sample({hex:'Sicily'}).hex,null)
  assert.equal(sample({hex:'Sicily'}).location,'Sicily')
  assert.equal(sample({title:'A22 · Sunderland'}).variant,'quad')
  assert.equal(sample({title:'A22 · Cant Z. 506B Airone/35'}).floats,true)
  assert.deepEqual(sample({detail:'fuel missing · 0 armed · 0 flying'}).metrics.map(m=>m.level),
    ['unknown','empty','info','empty'])
  assert.ok(sample({label:'No report'}).metrics.every(m=>m.level==='unknown'))

  // Exercise the recorded flight, handover and resolution even if the current
  // commander now ranks another mission first. The archived save retains
  // the original planes. New games have two different flights.
  const trace=new URL('../audit/2026-12-26-play/round1-frozen.json',import.meta.url)
  const rowsByPly=JSON.parse(readFileSync(trace,'utf8'))['grazianis-offensive']
  assert.deepEqual(rowsByPly[26].order,{campaign:'A7.pin.day.D3701'})
  for(let i=1;i<=39;i++){
    let v=JSON.parse(game.view())
    const action=rowsByPly[i-1]
    // The rations window now stays open for the units that go short (51.23).
    if(v.support?.phase==='stores'&&!action.order.campaign){
      assert.ok(JSON.parse(game.apply(v.to_act,JSON.stringify({campaign:'end'}))).ok)
      v=JSON.parse(game.view())
    }
    const order=archived?action.order:currentAirOrder(action.order)
    assert.ok(JSON.parse(game.apply(v.to_act,JSON.stringify(order))).ok,'air order '+i)
    // Each side now closes the window for the air battles before they are fought.
    while(game.state.air.joined)
      assert.ok(JSON.parse(game.apply(JSON.parse(game.view()).to_act,JSON.stringify({campaign:'end'}))).ok)
    if(i===27||i===39){
      const row=inspect(game).rows.find(r=>r.id===(archived?'A7':'A13'))
      if(!archived){
        assert.equal(row.location,'Bir el Gubi · C4108')
        assert.deepEqual(row.metrics.map(m=>m.ratio),[1,1,i===27?2/10:0,0])
        assert.deepEqual(row.metrics.map(m=>m.level),['full','full','info','empty'])
        assert.match(row.metrics[3].detail,i===27?/0 of 10/:/0 of 8/)
        continue
      }
      assert.equal(row.location,'Gambut · C4414')
      assert.deepEqual(row.metrics.map(m=>m.ratio),i===27?[1,1,9/12,0]:[3/10,3/10,0,3/10])
      assert.deepEqual(row.metrics.map(m=>m.level),i===27?
        ['full','full','info','empty']:['low','low','info','low'])
    }
    if(i===33){
      const current=inspect(game)
      assert.deepEqual(airReader(current.view,report),[])
      assert.ok(current.rows.every(r=>r.side==='cw'&&r.id.startsWith('C')))
      assert.equal(current.rows.find(r=>r.id==='C8').variant,'twin')
      // The old save distributes the four flights across three fields.
      // In the corrected opening all four fly from Luqa.
      const malta=current.rows.filter(r=>r.hex?.startsWith('M')).map(r=>[r.id,r.location]).sort()
      const bases=archived?['Takali · M0802','Takali · M0802','Luqa · M0704','Safi · M0604']:Array(4).fill('Luqa · M0704')
      assert.deepEqual(malta,bases.map((location,i)=>['C'+(16+i),location]))
    }
  }
}
const files=readdirSync(new URL('../vendor/cna/data/scenarios/',import.meta.url)).filter(f=>f.endsWith('.json'))
for(const file of files){
  const game=Game.combinedGame(file.slice(0,-5),7n)
  try{
    LandOrders.deploy(game)
    const opening=inspect(game)
    if(file==='grazianis-offensive.json')replay(game,opening,false)
  }finally{game.free()}
}
const archived=Game.load(gunzipSync(readFileSync(new URL('../audit/2026-12-26-play/openings/grazianis-offensive.json.gz',import.meta.url))).toString())
try{replay(archived,inspect(archived),true)}finally{archived.free()}
console.log('PASS',files.length,'air rosters, two 39-order flights, handover, depletion, incomplete reports and save integrity')
