import {test} from 'node:test'
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {Game,LandOrders} from '../land-runtime.mjs'
import {railOrder,railDetail} from './rail-orders.js'

const line=['D3602','D3603','D3604','D3605','D3606']
const id='unit:de:200-pi-bn'
const ride='train-'+id+'-D3605',freight='rail-D3602-D3603-ammo'
const view=g=>JSON.parse(g.view())
const orders=g=>view(g).support.commands.map(c=>({...c,rail:railOrder(c,h=>line.includes(h))}))
function play(g,order){
  const result=JSON.parse(g.apply(view(g).to_act,JSON.stringify(order)))
  assert.ok(result.ok,JSON.stringify(result.illegal))
}

// Same controlled five-station line as tests/axis-rail.mjs. Enter the
// window through the controller so the UI sees a genuine offer list.
function windowAt(t,tons){
  const base=Game.combinedGame('operation-crusader',7n)
  t.after(()=>base.free())
  LandOrders.deploy(base)
  const s=JSON.parse(base.save())
  s.sandfront.queue=[]
  s.player_a='cw'
  Object.assign(s.clock,{phase:'truck-convoy',half:'B'})
  for(const [k,p] of Object.entries(s.pieces))if(p.side==='cw'&&/^D3[56]/.test(p.location?.hex||''))delete s.pieces[k]
  Object.assign(s.pieces[id],{location:{hex:'D3603'},attached_to:null})
  const a=s.sandfront.logistics.axis
  Object.assign(a,{rail:Object.fromEntries(line.map(h=>[h,true])),rolling:{D3604:tons}})
  a.dumps.D3602={fuel:250,ammo:50,stores:250,water:0}
  a.dumps.D3603={fuel:0,ammo:0,stores:20,water:0}
  a.trucks.find(t=>!t.attached).hex='D3602'
  const g=Game.load(JSON.stringify(s))
  t.after(()=>g.free())
  for(let i=0;i<20;i++){
    const v=view(g)
    if(v.support?.phase==='axis-rail')return g
    play(g,v.support?{campaign:'end'}:'pass')
  }
  assert.fail('Missing rail window')
}
function capture(g,name){
  if(process.env.RAIL_SAVES)writeFileSync(process.env.RAIL_SAVES+'/'+name+'.json',g.save())
}

test('Naval railway exposes both ends and actual freight capacity',t=>{
  const g=windowAt(t,900),rows=orders(g)
  capture(g,'start')
  assert.ok(rows.every(r=>r.rail))
  const ammo=rows.find(r=>r.id===freight)
  assert.deepEqual(ammo.rail,{from:'D3602',to:'D3603',kind:'Freight',cargo:'50 ammo',action:'Send freight'})
  assert.match(railDetail(ammo),/200 of 900 tons/)
  const truck=rows.find(r=>r.rail.kind==='Trucks')
  assert.match(truck.rail.cargo,/^T\d+ · 9 light trucks$/)
  assert.equal(truck.rail.from,'D3602')
  const train=rows.find(r=>r.id===ride)
  assert.equal(train.rail.from,'D3603')
  assert.equal(train.rail.to,'D3605')
  assert.equal(train.rail.cargo,'200th Pioneer Bn')
  assert.equal(train.rail.count,1)
  assert.match(railDetail(ammo),/Return capacity is separate/)
  for(const c of [ammo,train,truck]){
    assert.equal(railOrder({...c,hex:'D3606'},()=>true),null)
    assert.equal(railOrder(c,()=>false),null)
    assert.equal(railOrder({...c,title:'Unknown'},()=>true),null)
  }
  play(g,{campaign:freight})
  capture(g,'sent')
  const back=orders(g)
  assert.deepEqual(back.filter(r=>r.rail.kind==='Troops').map(r=>r.id),['train-'+id+'-D3602'])
  assert.ok(back.some(r=>r.id==='rail-D3603-D3602-stores'))
  assert.ok(!back.some(r=>r.id==='rail-D3602-D3603-fuel'))
})

test('Only the controller can open troop orders after a stock purchase',t=>{
  const g=windowAt(t,600)
  capture(g,'low')
  assert.ok(!orders(g).some(r=>r.id===ride))
  const buy=orders(g).find(r=>r.rail.kind==='Rolling stock')
  assert.match(railDetail(buy),/250 stores and 100 fuel/)
  play(g,{campaign:buy.id})
  capture(g,'bought')
  assert.ok(orders(g).some(r=>r.id===ride))
  play(g,{campaign:ride})
  capture(g,'rode')
  assert.equal(view(g).pieces[id].location.hex,'D3605')
})
