import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,LandOrders,brief,apply} from './land-runtime.mjs'
const setup=(slug='grazianis-offensive')=>{const g=Game.combinedGame(slug,7n);LandOrders.deploy(g);return g}
const steer=(g,target,count=220)=>{
 let v
 for(let n=0;n<count;n++){
  v=JSON.parse(g.view())
  if(target(v))return v
  let ord=v.support?{campaign:'end'}:LandOrders.candidates(g,v)[0]?.order
  const r=JSON.parse(g.apply(v.to_act,JSON.stringify(ord)))
  if(!r.ok)throw Error(JSON.stringify([v.clock,ord,r.illegal]))
 }
 throw Error('Missed target '+JSON.stringify(v.clock))
}
const read=g=>JSON.parse(g.view())
function reload(g){
 const saved=g.save(),copy=Game.load(saved)
 try{
   assert.ok(copy.save()===saved,'Lossless save')
   assert.ok(g.view()===copy.view(),'Same view')
   assert.deepEqual(brief(g),brief(copy))
 }finally{copy.free()}
}
function issue(g,id){
 const r=JSON.parse(g.apply(read(g).to_act,JSON.stringify({campaign:id})))
 assert.ok(r.ok,JSON.stringify(r.illegal))
 return r.ok
}
const workWindow=v=>v.support?.phase==='works'
test('A fork and a reopened campaign give the same orders without sharing mutable state',t=>{
 const g=setup(),v=steer(g,workWindow),a=g.fork(),b=Game.load(g.save())
 t.after(()=>[a,b,g].forEach(x=>x.free()))
 const original=g.save(),pick=v.support.commands.find(o=>o.id.startsWith('road-build.'))
 assert.ok(pick)
 assert.deepEqual(issue(a,pick.id),issue(b,pick.id))
 assert.ok(a.save()===b.save())
 assert.ok(a.view()===b.view())
 assert.ok(original===g.save())
 const prior=a.save()
 assert.throws(()=>apply(a,{orders:[{campaign:'end'},{campaign:'invalid'}]}))
 assert.ok(prior===a.save())
 assert.equal(a.logSize(),b.logSize())
})
test('§§24.1–5 road construction uses stores and hot-weather water now, completes after the actual stage',t=>{
 const g=setup(),v=steer(g,workWindow)
 t.after(()=>g.free())
 const id='unit:it:1st-marine-bn',h='C4807',key='road-build.'+id+'.'+h
 assert.equal(v.weather,'hot')
 const stock=k=>SandLogistics.available(g.ctx(),h,k,[id])
 const [s,w]=['stores','water'].map(stock)
 const log=issue(g,key)
 assert.match(log[0].campaign,/2 stores, 10 water/)
 assert.equal(stock('stores'),s-2)
 assert.equal(stock('water'),w-10)
 assert.ok(read(g).field.damage.some(d=>d.hex===h&&d.work))
 assert.equal(g.state.works.length,1)
 assert.ok(JSON.parse(g.apply('axis',JSON.stringify({campaign:key}))).illegal)
 reload(g)
 const cancel=g.fork()
 try{
   issue(cancel,'stop.'+id)
   assert.equal(cancel.state.works.length,0)
   assert.equal(SandLogistics.available(cancel.ctx(),h,'stores',[id]),s-2)
 }finally{cancel.free()}
 assert.ok(!(steer(g,v=>v.clock.stage===2).completed_roads||[]).includes(h))
 const next=steer(g,v=>v.clock.phase==='organisation')
 assert.ok(next.completed_roads.includes(h))
 assert.deepEqual(next.built_hexsides.roads,[['C4707','C4807']])
 assert.ok(next.workers_rested.includes(id))
 assert.equal(g.state.works.length,0)
 reload(g)
})
test('§24.3 charges real minefield construction and rolls back a native project when supplies are short',t=>{
 const g=setup(),v=steer(g,v=>v.clock.phase==='organisation'&&!v.support)
 t.after(()=>g.free())
 assert.equal(v.to_act,'axis')
 const order=(hex,id)=>JSON.stringify({build:{item:'real-minefield',hex,builders:['unit:it:'+id+'-engineer-bn']}})
 const short=order('C4507','204th'),saved=g.save()
 assert.match(JSON.parse(g.preview('axis',short)).illegal.reason,/stores/)
 assert.match(JSON.parse(g.apply('axis',short)).illegal.reason,/stores/)
 assert.ok(saved===g.save())
 const h='C4218',ok=order(h,'201st')
 const stock=()=>['stores','ammo','water'].map(k=>SandLogistics.available(g.ctx(),h,k,['unit:it:201st-engineer-bn']))
 const before=stock()
 assert.ok(JSON.parse(g.preview('axis',ok)).ok)
 assert.ok(saved===g.save())
 assert.ok(JSON.parse(g.apply('axis',ok)).ok)
 assert.deepEqual(stock(),before.map((n,i)=>n-[15,15,10][i]))
 assert.ok(read(g).projects[h])
 reload(g)
})
test('§24.6 rail fixture extends one printed edge and stops at a cut, never following a Delta branch',t=>{
 // Put the actual OA railroad companies at the head to isolate construction
 // from their later scheduled arrival. Preserve the native seed verbatim.
 const g=setup()
 t.after(()=>g.free())
 steer(g,workWindow)
 const h='D3615',p=JSON.parse(g.save()).pieces['unit:cw:1-6-rajrf']
 const units=['10','13'].map(n=>({...p,id:'unit:cw:'+n+'-nz-rr',equivalent:'company',id_code:'uu',location:{hex:h},
   toe:1,cpa:'25',parent:null,attached_to:null,status:null}))
 const save=g.save().replace(/"pieces":\s*\{/,s=>s+units.map(u=>JSON.stringify(u.id)+':'+JSON.stringify(u)).join(',')+',')
 const sim=Game.load(save)
 t.after(()=>sim.free())
 SandLogistics.deposit(sim.ctx({side:'cw'}),h,{stores:100,water:100})
 const v=steer(sim,v=>workWindow(v)&&v.to_act==='cw')
 const choices=v.support.commands.filter(o=>o.id.startsWith('rail-build.'))
 // The construction chart: one company builds a hex in one stage.
 assert.equal(choices.length,2)
 const one=sim.fork()
 try{
   issue(one,choices[1].id)
   assert.equal(one.state.works[0].left,1)
   one.ctx().effect({kind:'cp',piece:units[1].id,amount:1});one.flush()
   const n=steer(one,v=>v.clock.stage===2)
   assert.equal(one.state.works[0].left,1)
   assert.ok(!n.workers_rested.includes(units[1].id))
   reload(one)
 }finally{one.free()}
 issue(sim,choices[0].id)
 assert.equal(sim.state.works[0].left,1)
 reload(sim)
 const after=steer(sim,v=>v.clock.stage===2&&v.clock.phase==='organisation')
 assert.deepEqual(after.completed_railroads,[['D3515',h]])
 assert.deepEqual(after.rail_extension,['D3514','D3515'])
 assert.equal(after.rail_line[0],'D3515')
 assert.ok(after.built_hexsides.railroads.some(r=>r.includes(h)&&r.includes('D3515')))
 const effect=kind=>{sim.ctx().effect({kind,hex:h});sim.flush();return read(sim)}
 const cut=effect('railroad')
 assert.equal(cut.rail_extension,null)
 assert.ok(!cut.rail_line.includes(h))
 assert.ok(cut.field.damage.some(d=>d.hex===h&&d.rail))
 assert.equal(effect('rail-repair').rail_line[0],'D3515')
 reload(sim)
})
test('§12.5 a named site is in range, charged and sealed until the second plot, and replayable',t=>{
 const g=setup(),v=steer(g,v=>v.pending?.sealed?.step==='barrage')
 t.after(()=>g.free())
 const o=LandOrders.candidates(g,v).find(x=>x.id.startsWith('site-'))
 assert.ok(o)
 const {piece,target}=o.order.barrage.fires[0]
 const [_,h,k]=target.split(':')
 const before=g.save()
 const forged=JSON.stringify({barrage:{fires:[{piece,target:'site:A0101:base',points:1}]}})
 assert.ok(JSON.parse(g.apply(v.to_act,forged)).illegal)
 assert.ok(before===g.save())
 const events=JSON.parse(g.apply(v.to_act,JSON.stringify(o.order))).ok
 assert.ok(events.some(e=>e.sealed))
 assert.ok(!events.some(e=>e['facility-barrage']))
 reload(g)
 const twin=g.fork()
 try{
   const reveal=game=>JSON.parse(game.apply('cw',JSON.stringify({barrage:{fires:[]}}))).ok
   const result=reveal(g)
   assert.deepEqual(result,reveal(twin))
   assert.ok(result.some(e=>e['facility-barrage']?.hex===h&&e['facility-barrage']?.kind===k))
   assert.ok(result.some(e=>e.campaign?.includes('ammunition for barrage')))
   assert.ok(result.some(e=>e.campaign?.includes('barrage on')))
   reload(g)
 }finally{twin.free()}
})
test('The field report belongs to the active commander and does not alter the position',t=>{
  const g=setup()
  t.after(()=>g.free())
  for(const side of ['axis','cw']){
    const v=steer(g,v=>v.to_act===side&&v.support)
    const save=g.save(),s=g.situation()
    assert.equal(s.side,side)
    for(const row of s.pages.ground)assert.equal(v.pieces[row.id].side,side)
    assert.ok(s.pages.air.length&&s.pages.supplies.length&&s.pages.transport.length)
    assert.ok(s.ready>=0&&s.ready<=s.aircraft)
    assert.ok(s.pages.supplies.every(row=>Object.hasOwn(g.state.logistics[side].dumps,row.hex)))
    assert.ok(g.save()===save)
    assert.ok(!JSON.stringify(s).includes('undefined'))
  }
})
