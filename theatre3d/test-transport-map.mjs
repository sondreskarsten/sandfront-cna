import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readField} from './field-state.js'
import {transportText,visibleTransport} from './transport.js'

const home='A4827',away='A4828'
const supply={id:'supply:axis:6',location:{hex:away},kind:'supply-unit',motorised:30,side:'axis'}
const escort={id:'escort',location:{hex:away},kind:'combat',side:'axis',unit_type:'Artillery',toe:4,toe_max:6}
const convoy=(medium,heavy,light=0)=>({hex:home,trucks:{light,medium,heavy}})
const position={to_act:'axis',pieces:{supply,escort},supply_convoys:{axis:[convoy(0,10)]}}

test('The escort keeps its own arm, visible supply and convoy stay at their respective hexes',()=>{
  const {hexes,transport}=readField(position)
  const cell=hexes.get(away)
  assert.equal(cell.arm,'guns')
  assert.equal(cell.band,2)
  assert.deepEqual(cell.tally,[['guns',1],['supply',1]])
  assert.equal(transportText(transport.get(away)),'Supply 6 · 30/30 transport')
  assert.equal(transportText(transport.get(home)),'Convoy 1 · 10 heavy parked')
  assert.equal(hexes.has(home),false,'parked trucks do not create a combat counter')
  const foot={...supply,id:'supply:axis:7',motorised:0}
  for(const pieces of [{foot,supply},{supply,foot}]){
    const moved=readField({...position,pieces}).transport.get(away)
    assert.equal(transportText(moved),'Supply 6 · 30/30 transport')
  }
})

test('Depleted rows survive, lost rows disappear and remaining rows keep their order numbers',()=>{
  const rows=[{...convoy(0,15),eliminated:true},convoy(0,0),convoy(5,2,3)]
  const {transport}=readField({...position,supply_convoys:{axis:rows}})
  const site=transport.get(home)
  assert.equal(transportText(site),'Convoy 2 · Empty · return point   /   Convoy 3 · 5 medium, 2 heavy, 3 light (no lift) parked')
  assert.equal(site.medium+site.heavy,7)
  assert.equal(readField({...position,supply_convoys:{axis:rows.slice(0,1)}}).transport.has(home),false)
})

test('Enemy sees the same supply arm for a dummy, never the capacity or exact convoy position',()=>{
  for(const kind of ['dummy-supply-unit','supply-unit']){
    const own={...supply,kind,motorised:4}
    const view={...position,pieces:{own}}
    const mine=readField(view)
    assert.equal(mine.hexes.get(away).arm,'supply')
    assert.equal(mine.transport.get(away).loads[0].need,kind==='dummy-supply-unit'?6:30)
    for(const guard of [{to_act:'cw'},{to_act:null},{over:true},{combined:true}]){
      const next=readField({...view,...guard})
      assert.equal(next.transport.size,0)
      assert.equal(next.hexes.get(away).arm,'supply')
      assert.equal(next.hexes.has(home),false)
    }
  }
  const {transport}=readField(position)
  for(const selector of ['data-watching','inert','online']){
    const matches=x=>x.includes(selector)
    const board={closest:x=>x==='.body'?{querySelector:matches}:matches(x)}
    assert.equal(visibleTransport(board,transport),null)
  }
  assert.equal(readField(null).transport.size,0)
})
