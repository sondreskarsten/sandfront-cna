import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {test} from 'node:test'
import {Game} from '../land-runtime.mjs'
import {Game as Native} from '../land/src/pkg/cna_web.js'

const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8')
const saves=readdirSync(new URL('../theatre3d/',import.meta.url))
  .filter(name=>/^service-.*\.json$/.test(name)).map(name=>'theatre3d/'+name)
saves.push('examples/campaign-game-7-last-order.json','examples/campaign-game-7.json')

test('Rust and the JS adapter reopen the original combined saves byte for byte',()=>{
  for(const name of saves){
    const original=read(name)
    for(const engine of [Native,Game]){
      const game=engine.load(original)
      try{
        assert.ok(original===game.save(),name)
      }finally{game.free()}
    }
  }
})

test('Invalid campaign histories cannot displace the native log cursor',()=>{
  const state=JSON.parse(read('theatre3d/service-cargo.json'))
  for(const invalid of [
    [[state.log.length+1,'axis','coastal','end']],
    [[2,'axis','coastal','end'],[1,'axis','coastal','end']],
    [[0,'axis','raid','']]
  ]){
    state.sandfront.actions=invalid
    assert.throws(()=>Native.load(JSON.stringify(state)),/Invalid campaign history/)
  }
})

test('Coastal reports are detached and hidden when the Commonwealth acts',()=>{
  const game=Game.load(read('theatre3d/service-cargo.json'))
  try{
    const original=game.save(),report=game.coastal()
    report.ships[0].amount=99999
    report.ports[0].hexes?.push('X0000')
    assert.ok(original===game.save())
    assert.notEqual(game.coastal().ships[0].amount,99999)
  }finally{game.free()}
  const other=Game.load(read('theatre3d/service-fleet.json'))
  try{
    assert.equal(JSON.parse(other.view()).to_act,'cw')
    assert.equal(other.coastal(),null)
  }finally{other.free()}
})
