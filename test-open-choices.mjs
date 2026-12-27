// The choices the print gives the owner before play and over the target:
// dumps and trucks (59.4, 59.45, 59.5), refit of single planes (38.39), two
// types in one squadron (60.42), trucks at a ground support unit (35.15) and
// the orders for a battle over a hex (45.14 to 45.33).
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,LandOrders} from './land-runtime.mjs'

const setup=slug=>{const g=Game.combinedGame(slug,7n);LandOrders.deploy(g);return g}
const read=g=>JSON.parse(g.view())
const state=g=>JSON.parse(g.save()).sandfront
const offers=g=>read(g).support?.commands??[]
const issue=(g,id)=>{const r=JSON.parse(g.apply(read(g).to_act,JSON.stringify({campaign:id})));assert.ok(r.ok,id+' '+JSON.stringify(r.illegal));Game.load(g.save()).free()}
const steer=(g,target,count=200)=>{
  for(let n=0;n<count;n++){
    const v=read(g)
    if(target(v))return v
    const r=JSON.parse(g.apply(v.to_act,JSON.stringify(v.support?{campaign:'end'}:LandOrders.candidates(g,v)[0].order)))
    assert.ok(r.ok,JSON.stringify(r.illegal))
  }
  assert.fail('Missed target')
}
const total=army=>Object.values(army.dumps).reduce((t,d)=>{for(const [k,n] of Object.entries(d))t[k]=(t[k]??0)+n;return t},{})

test('The owner moves and swaps dumps and dummies before play, without a change in supplies',t=>{
  const g=setup('rommels-arrival');t.after(()=>g.free())
  const v=steer(g,v=>v.support?.phase==='logistics'),side=v.to_act
  const before=state(g).logistics[side],from=before.placed.find(d=>before.dumps[d.hex]).hex
  issue(g,'place-'+from)
  const to=offers(g).find(c=>c.id.startsWith('place-to-')).id
  issue(g,to)
  const after=state(g).logistics[side]
  assert.deepEqual(total(after),total(before))
  assert.ok(after.dumps[to.slice(9)]&&!after.dumps[from])
  const dummy=after.dummies[0]
  issue(g,'place-'+dummy)
  issue(g,offers(g).find(c=>c.id.startsWith('place-to-')).id)
  assert.ok(!state(g).logistics[side].dummies.includes(dummy))
  const load=offers(g).find(c=>/^start-.*-fuel$/.test(c.id))
  issue(g,load.id)
  const truck=state(g).logistics[side].trucks.find(x=>load.id.startsWith(`start-${x.id}-`))
  assert.ok(truck.cargo.fuel>0)
  steer(g,v=>v.clock.phase==='movement-combat')
  assert.ok(!offers(g).some(c=>/^(place|start)-/.test(c.id)))
})

test('At El Alamein the Axis has ten dumps, three of them dummies and at most five on map D',t=>{
  const g=setup('the-long-retreat');t.after(()=>g.free())
  const {dumps,dummies,placed}=state(g).logistics.axis
  const real=placed.filter(d=>dumps[d.hex]).map(d=>d.hex)
  assert.equal(real.length,7)
  assert.equal(dummies.length,3)
  assert.ok([...real,...dummies].filter(h=>h[0]==='D').length<=5)
})

test('Single refit, a mixed squadron and trucks at a ground support unit',t=>{
  const g=setup('grazianis-offensive');t.after(()=>g.free())
  steer(g,()=>offers(g).some(c=>/^attach-.*sgsu/.test(c.id)))
  const attach=offers(g).find(c=>/^attach-.*sgsu/.test(c.id)),side=read(g).to_act
  issue(g,attach.id)
  const truck=()=>state(g).logistics[side].trucks.find(x=>attach.id.startsWith(`attach-${x.id}-`))
  assert.match(truck().attached,/sgsu/)
  steer(g,()=>offers(g).some(c=>c.id==='refit.method'))
  issue(g,'refit.method')
  assert.equal(state(g).air.single,true)
  issue(g,'refit.method')
  assert.ok(!state(g).air.single)
  steer(g,()=>offers(g).some(c=>c.id.startsWith('squadron.join')))
  issue(g,offers(g).find(c=>c.id.startsWith('squadron.join')).id)
  const [a,b]=state(g).air.cw.squadrons.filter(q=>q.mate)
  assert.deepEqual([a.mate,b.mate,a.crew,a.base],[b.id,a.id,b.crew,b.base])
  assert.equal(Object.values(read(g).pieces).filter(p=>p.kind==='ground-support'&&p.id===a.crew).length,1)
})

test('Both sides see the planes over a hex and order the battle there',t=>{
  const g=setup('rommels-arrival');t.after(()=>g.free())
  for(let n=0;n<400&&!state(g).air?.joined;n++){
    const v=read(g)
    assert.ok(JSON.parse(g.apply(v.to_act,JSON.stringify(LandOrders.candidates(g,v)[0].order))).ok)
  }
  const v=read(g),wing=()=>state(g).air[v.to_act]
  assert.equal(v.support.phase,'scramble')
  const none=offers(g).find(c=>/^fight\.\d+\.spare\.none$/.test(c.id))
  assert.ok(none&&/ against /.test(none.detail)&&!/pilot/i.test(none.detail))
  issue(g,none.id)
  assert.equal(wing().fights[Number(none.id.split('.')[1])].spare,'none')
  const recall=offers(g).find(c=>c.id.startsWith('recall.'))
  issue(g,recall.id)
  issue(g,offers(g).find(c=>c.id.startsWith('abort.now')).id)
  assert.equal(wing().orders[Number(recall.id.split('.')[1])].abort.condition,'now')
  while(read(g).support?.phase==='scramble')issue(g,'end')
  const air=state(g).air
  assert.ok(!air.joined&&!air.axis.orders.length&&!air.cw.orders.length&&!air.axis.fights&&!air.cw.fights)
})
