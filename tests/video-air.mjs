import {test} from 'node:test'
import assert from 'node:assert/strict'
import '../land-runtime.mjs'
const air=globalThis.SandAir

function position(group,weather='normal'){
  const messages=[]
  const c={group,turn:group===1?1:26,stage:group===1?1:3,
    scenario:group===1?'grazianis-offensive':'rommels-arrival',phase:'air',side:'axis',
    roll:max=>Math.min(3,max),emit:s=>messages.push(s),effect:()=>{},messages,
    view:{initiative:'axis',weather,pieces:{}}}
  c.air=air.create(c)
  return c
}
const choices=c=>air.options(c).map(x=>x.id)
function order(c,id){
  assert.ok(choices(c).includes(id),'Air order unavailable '+id)
  air.act(c,id)
}
function finish(c){
  for(const side of ['axis','cw']){
    c.side=side
    c.lastSide=side==='cw'
    air.finish(c)
  }
}

test('1:27:32–1:30:25 | the same ship may be attacked only via land support at Valletta',()=>{
  // Controlled target. The video gives no ship or flight strength.
  const withShip=()=>{
    const c=position(2)
    const id='ship:cw:valiant'
    c.view.pieces[id]={id,side:'cw',kind:'ship',location:{port:'valletta'},toe:0,unit_type:'Warship'}
    c.view.fleet={[id]:{guns:6,aa:12}}
    return c
  }
  const land=withShip()
  order(land,'sector.M0805')
  const attack=choices(land).find(id=>id.includes('.fleet.'))
  assert.ok(attack)
  order(land,attack)
  assert.equal(land.air.axis.orders.at(-1).h,'M0805')
  finish(land)
  assert.ok(land.messages.some(s=>s.includes('gun points lost')))
  const raid=withShip()
  raid.phase='air-plan'
  for(const side of ['axis','cw']){raid.side=side;air.begin(raid)}
  raid.side='axis'
  assert.ok(!choices(raid).some(x=>x.startsWith('level.')))
  order(raid,'assign.home')
  const home=raid.air.axis.squadrons.filter(q=>q.assigned===raid.turn)
  assert.ok(home.length>1 && home.every(q=>['Italy','Sicily'].includes(q.base)))
  finish(raid)
  assert.equal(raid.air.axis.sorties,0)
  raid.side='axis'
  raid.phase='strategic-air'
  air.begin(raid)
  order(raid,'level.3')
  assert.deepEqual(raid.air.axis.commitment.row,[100,100])
  const options=choices(raid)
  assert.ok(options.some(id=>id.includes('.base.')))
  assert.ok(!options.some(id=>/\.(fleet|torpedo)\./.test(id)))
  assert.throws(()=>air.act(raid,attack))
  order(raid,options.find(id=>id.includes('.base.')))
  assert.equal(raid.air.axis.orders.length,1)
  finish(raid)
})

test('42:02, 2:15:23–2:16:35 | grounded tactical flights depend on affected sheets',()=>{
  const model=weather=>{
    const c=position(1,weather)
    const id='unit:cw:target'
    c.view.pieces[id]={id,side:'cw',kind:'combat',location:{hex:'C4021'},toe:6,unit_type:'Infantry Bn-Eq'}
    const q=c.air.axis.squadrons.find(q=>q.ready&&q.base.startsWith('C'))
    assert.ok(q)
    const before=q.ready
    air.begin(c)
    return {c,q,before}
  }
  const normal=model('normal')
  assert.ok(choices(normal.c).includes('sector.C4021'))
  const west=model({rainstorm:{sheets:['A','B']}})
  assert.ok(choices(west.c).includes('sector.C4021'))
  const rain=model({rainstorm:{sheets:['B','C','D']}})
  const sand=model({sandstorm:{sheets:['B','C','D']}})
  for(const {c} of [rain,sand]){
    assert.ok(!choices(c).includes('sector.C4021'))
    assert.throws(()=>air.act(c,'sector.C4021'))
  }
  assert.equal(rain.q.ready,rain.before)
  assert.equal(sand.q.ready,sand.before-Math.ceil(sand.before/5))
})
