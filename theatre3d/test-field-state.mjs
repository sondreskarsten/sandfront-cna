// The field reader keeps only what the view states and never guesses.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {Game} from '../land-runtime.mjs'
import {readField,armOf,strengthBand,stockBand} from './field-state.js'
import {traceFrom,lastTrace,clearTrace} from './field-overlay.js'

assert.equal(armOf({kind:'combat',unit_type:'Heavy Anti-air Battalion-Eq'}),'flak-heavy')
assert.equal(armOf({kind:'combat',unit_type:'Light Anti-air Bn-Eq'}),'flak-light')
assert.equal(armOf({kind:'combat',unit_type:'Anti-tank Coy-Eq'}),'antitank')
assert.equal(armOf({kind:'combat',unit_type:'Artillery Bn-Eq'}),'guns')
assert.equal(armOf({kind:'combat',unit_type:'Tank Bn-Eq'}),'armor')
assert.equal(armOf({kind:'combat',unit_type:'Engineer Battalion-Eq'}),'engineer')
assert.equal(armOf({kind:'combat',unit_type:'Reconnaissance Company-Eq'}),'scout')
assert.equal(armOf({kind:'hq',unit_type:'Headquarters'}),'hq')
assert.equal(armOf({kind:'commander'}),'commander')
assert.equal(armOf({kind:'combat',unit_type:'Infantry Bn-Eq'}),'infantry')
assert.deepEqual([strengthBand(6,6),strengthBand(4,6),strengthBand(2,6),strengthBand(1,6),strengthBand(undefined,6)],[3,2,1,0,null])
assert.deepEqual([0,10,100,5000].map(stockBand),[0,1,2,3])
assert.equal(readField(null).hexes.size,0)

const game=Game.load(await readFile(new URL('./units-example.json',import.meta.url),'utf8'))
try{
  const view=JSON.parse(game.view())
  const field=readField(view)
  const onMap=Object.values(view.pieces).filter(p=>p.location?.hex&&p.kind!=='ship'&&p.kind!=='blockship')
  assert.equal([...field.hexes.values()].reduce((n,c)=>n+c.pieces.length,0),onMap.length)
  for(const [hex,cell] of field.hexes){
    if(!cell.pieces.length)continue
    assert.ok(cell.arm,hex)
    assert.equal(cell.count,cell.pieces.length)
    assert.equal(cell.tally.reduce((n,[,k])=>n+k,0),cell.count)
    // A stack's band needs every member's strength; one unknown withholds it.
    if(cell.pieces.some(p=>p.toe===null))assert.equal(cell.band,null)
    for(const p of cell.pieces)assert.deepEqual(Object.keys(p).sort(),
      ['arm','cohesion','contact','engaged','id','morale','nation','pinned','reserve','side','toe','toeMax'])
  }
  for(const [hex,level] of Object.entries(view.fortifications||{}))if(level>0)assert.equal(field.hexes.get(hex).fort,Math.min(3,level))
  // A minefield row carries its owner and nothing about being real.
  const mined=readField({...view,minefields:{C4020:{side:'cw',real:false}}}).hexes.get('C4020')
  assert.deepEqual(mined.mine,{side:'cw'})
  // A withheld strength is never filled in.
  const [id,piece]=Object.entries(view.pieces).find(([,p])=>p.location?.hex&&p.kind==='combat')
  const hidden=readField({...view,pieces:{...view.pieces,[id]:{...piece,toe:undefined,toe_max:undefined}}})
  assert.equal(hidden.hexes.get(piece.location.hex).band,null)

  readField(view)
  clearTrace()
  const other=Object.values(view.pieces).find(p=>p.location?.hex&&p.location.hex!==piece.location.hex&&p.kind==='combat')
  traceFrom([
    {moved:{pieces:[id],from:piece.location.hex,to:other.location.hex}},
    {moved:{pieces:[id],from:piece.location.hex,to:other.location.hex}},
    {losses:{piece:id,points:1,toe:3}},{losses:{piece:id,points:2,toe:1}},
    {barrage:{side:'axis',target:other.id,points:3,shift:0,reading:4,result:'none'}},
    {assault:{target:other.location.hex,attackers:[id],probe:false}},
    {eliminated:{piece:other.id}},{'weather-set':{weather:'hot'}}
  ])
  const kinds=lastTrace().items.map(i=>i.kind)
  assert.deepEqual(kinds,['move','loss','burst','clash','gone'])
  assert.equal(lastTrace().items[1].points,3)
  assert.equal(lastTrace().items[1].hex,other.location.hex)
  traceFrom([])
  assert.equal(lastTrace().items.length,0)
}finally{game.free()}
console.log('Field state and order trace: allow-list, bands, withheld values and events verified.')
