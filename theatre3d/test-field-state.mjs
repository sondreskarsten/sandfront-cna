// The field reader keeps only what the view states and never guesses.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {Game} from '../land-runtime.mjs'
import {unitStates} from './unit-state.js'
import {readField,armOf,strengthBand,stockBand,airBand} from './field-state.js'
import {traceFrom,lastTrace,clearTrace,turnRecord,viewed,ordering} from './field-overlay.js'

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
// A unit the tables give no type is read from its name.
assert.equal(armOf({kind:'combat',unit_type:null,name:'III(M) Tank Bn'}),'armor')
assert.deepEqual([0,3,20,64].map(airBand),[0,1,2,3])
assert.deepEqual([strengthBand(6,6),strengthBand(4,6),strengthBand(2,6),strengthBand(1,6),strengthBand(undefined,6)],[3,2,1,0,null])
assert.deepEqual([0,10,100,5000].map(stockBand),[0,1,2,3])
const leader={id:'unit:de:rommel',side:'axis',kind:'commander',location:{hex:'C2004'}}
const leave={pieces:{[leader.id]:leader},rommel_recalled:true}
assert.equal(readField(leave).ids.has(leader.id),false)
assert.equal(readField(leave).hexes.has('C2004'),false)
assert.equal(unitStates(leave).has(leader.id),false)
leader.location={hex:'C2006'}
leave.rommel_recalled=false
assert.equal(readField(leave).hexes.get('C2006').pieces[0].arm,'commander')
assert.equal(unitStates(leave).get(leader.id).hex,'C2006')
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
    // A stack's band needs every rated member's strength; one unknown withholds it.
    if(cell.pieces.some(p=>p.toe===null&&p.toeMax!==0))assert.equal(cell.band,null)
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

  // A headquarters, whose ceiling is 0, does not void the band of its stack.
  const staffed=readField({pieces:{a:{id:'a',side:'axis',kind:'hq',toe:0,toe_max:0,location:{hex:'C1010'}},b:{id:'b',side:'axis',kind:'combat',unit_type:'Infantry Bn-Eq',toe:3,toe_max:6,location:{hex:'C1010'}}}})
  assert.equal(staffed.hexes.get('C1010').band,1)
  // Zones take the colour of the army that exerts them; a key names the army affected.
  const zoned=readField({...view,zoc:{C1111:true},campaign_zoc:{axis:['C2020','C2021'],cw:['C2021','C2022']}})
  assert.deepEqual([...zoned.zoc],[['C2020','cw'],['C2021','both'],['C2022','axis']])
  // The order takes priority over queued assaults. Never put the answer
  // on a pursuer when the ordered pieces have no visible position.
  const queued={pieces:{},to_act:'cw',assaults_to_resolve:['C3030']}
  const waiting=readField({...queued,pending:{'forced-retreat':{side:'cw',pieces:[],hexes:3,from:['C3131']}}})
  assert.deepEqual(waiting.pending,[])
  assert.equal(waiting.decision.kind,'forced-retreat')
  assert.deepEqual(readField(queued).pending.map(m=>m.hex),['C3030'])
  // Only the acting side's wrecks, prisoners and guards, and the kind of a cut.
  const works=readField({...view,to_act:'axis',destroyed_tanks:{C3232:[{side:'cw',points:1},{side:'axis',points:2}],C3233:[{side:'cw',points:1}]},prisoners:{axis:{C3234:59},cw:{C3234:7}},guards:{cw:{C3234:2}},field:{markers:[],damage:[{hex:'C3235',rail:true},{hex:'C3236',road:true},{hex:'C3237',work:true}]}})
  assert.equal(works.hexes.get('C3232').wrecks,1)
  assert.equal(works.hexes.get('C3233'),undefined)
  assert.equal(works.hexes.get('C3234').prisoners,59)
  assert.equal(works.hexes.get('C3234').guards,undefined)
  assert.deepEqual(['C3235','C3236','C3237'].map(h=>works.hexes.get(h).cut),['rail','road','work'])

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
  // An order with no marks keeps the side's earlier orders in its run.
  traceFrom([])
  assert.equal(lastTrace().items.length,0)
  assert.equal(turnRecord().run.length,5)
  traceFrom([{'facility-barrage':{side:'axis',hex:other.location.hex,kind:'port',points:2,shift:0}},{'broke-down':{piece:id,weapon:'x',reading:1,percent:1,points:1}}])
  assert.deepEqual(lastTrace().items.map(i=>i.kind),['burst','stall'])
  // The other side's orders in the same stage join the same run.
  readField({...view,to_act:view.to_act==='axis'?'cw':'axis'})
  traceFrom([])
  assert.equal(turnRecord().run.length,6)
  // The first order of a new operations stage turns the run into the stage before.
  readField({...view,clock:{...view.clock,stage:view.clock.stage+1}})
  traceFrom([{moved:{pieces:[other.id],from:other.location.hex,to:piece.location.hex}}])
  assert.equal(turnRecord().last.length,6)
  assert.equal(turnRecord().run.length,0)
  assert.equal(turnRecord().now.length,1)
  // Pieces standing elsewhere with no order reported mean another game: the record is dropped.
  viewed(view);ordering();viewed(view)
  assert.equal(turnRecord().now.length,1)
  viewed({pieces:{[id]:{...piece,location:{hex:other.location.hex}}}})
  assert.equal(turnRecord().now.length+turnRecord().last.length,0)
  // A prisoner march is the hexes the game reports, step by step; a walk, a tow and an airlift join their two hexes.
  traceFrom([{'prisoners-marched':{side:'cw',path:['E2901','E3001','E3101'],points:5,cp:4}},
    {'escapees-walked':{side:'axis',from:'C1010',to:'C1011',points:2,lost:0,rejoined:false}},
    {towed:{side:'cw',from:'C2010',to:'C2011',weapon:'x',points:1}},
    {'air-lifted':{piece:id,from:{hex:'C3010'},to:{hex:'C3012'}}},
    {'air-lifted':{piece:id,from:{box:'x'},to:{hex:'C3012'}}},
    {'prisoners-left-map':{side:'axis',points:4,stages:3}}])
  assert.deepEqual(lastTrace().items.map(i=>[i.kind,i.from,i.to]),
    [['march','E2901','E3001'],['march','E3001','E3101'],['march','C1010','C1011'],['haul','C2010','C2011'],['lift','C3010','C3012']])
  // A move held up for the other side's answer, and a warship on its way to the other port.
  traceFrom([{'move-interrupted':{pieces:[id],at:'C2010',before:'C2011',declare:['C2012']}},{transferred:{ship:'x',to:'valletta'}}])
  assert.deepEqual(lastTrace().items.map(i=>[i.kind,i.hex,i.text]),[['halt','C2010',undefined],['sail','E3613','sailed for Valletta']])
}finally{game.free()}
console.log('Field state and order trace: allow-list, bands, withheld values and events verified.')
