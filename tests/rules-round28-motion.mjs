import test from 'node:test'
import assert from 'node:assert/strict'
import {compare} from '../audit/2026-12-28-air135/compare.mjs'
import {Game,LandOrders} from '../land-runtime.mjs'
import {view,issue,reopen,roundTrip} from './video-tools.mjs'

const expected=compare('motion',{survived:[true,false,false,true],missing:'27.43',cap:'27.37',
  occupied:'27.42',cliff:['27.32','ok'],
  pins:{clear:['ok','12.44','ok'],watched:['ok','12.44','41.91']},hq:[{offered:false,applied:'10.29'},{offered:true,applied:'ok'}]})
const id='unit:cw:lrdg-1',hq='unit:cw:1-sa-bde-hq'
function position(t){
  const g=Game.newGame('operation-crusader',5n)
  t.after(()=>g.free())
  LandOrders.deploy(g)
  issue(g,view(g).to_act,{'declare-initiative':{player_a:'cw'}})
  issue(g,'cw',{'form-raider':{raider:id,from:'unit:cw:11-hus'}})
  for(let i=0;i<15;i++){
    const v=view(g)
    if(v.clock.segment==='movement'&&!v.pending)break
    issue(g,v.to_act,v.pending?.['declare-zoc']?{'declare-zoc':{exerting:[]}}:'pass')
  }
  assert.equal(view(g).clock.segment,'movement')
  // Keep the deployed counters. Isolate one road and an exerting tank stack.
  const s=JSON.parse(g.save())
  for(const q of Object.values(s.pieces))if(q.location.hex)q.location.hex=q.side==='axis'?'B1705':'D3615'
  for(const tank of ['unit:de:i-5-pz-bn','unit:de:ii-5-pz-bn']){
    s.pieces[tank].location.hex='C3826'
    delete s.pieces[tank].attached_to
  }
  s.pieces[id].location.hex='C3824'
  s.minefields={}
  s.zoc={C3826:true}
  s.rng={seed:9,draws:0}
  return s
}
const move=(piece,...path)=>({move:{pieces:[piece],path}})
const route=(g,piece,hex)=>JSON.parse(g.reachable('cw',JSON.stringify([piece]),'move')).ok.find(q=>q.hex===hex)
function reject(g,order,section){
  const before=g.save()
  assert.equal(JSON.parse(g.apply('cw',JSON.stringify(order))).illegal?.case,section)
  assert.ok(g.save()===before)
}

test('§10.29 | a formed headquarters can enter an empty enemy-controlled hex',t=>{
  const s=position(t)
  s.pieces[hq].location.hex='C3824'
  delete s.pieces[hq].attached_to
  const troops=Object.values(s.pieces).filter(q=>q.attached_to===hq)
  assert.equal(troops.length,3)
  for(const q of troops)q.location.hex='C3824'
  for(const formed of [true,false]){
    if(!formed)for(const q of troops)delete q.attached_to
    const g=reopen(t,JSON.stringify(s)),r=route(g,hq,'C3825')
    const ref=expected.hq[Number(formed)]
    assert.equal(!!r,ref.offered)
    if(!formed)reject(g,move(hq,'C3825'),ref.applied)
    else{
      assert.ok(r.ends_in_zoc)
      assert.equal(ref.applied,'ok')
      issue(g,'cw',move(hq,...r.path))
      const {pieces}=JSON.parse(g.save())
      for(const q of [s.pieces[hq],...troops])assert.equal(pieces[q.id].location.hex,'C3825')
    }
  }
})

test('§27.41, §27.43 | normal move rolls once per watched step until elimination',t=>{
  const s=position(t)
  for(const [i,[draws,dice]] of [[0,[4]],[1,[6]],[0,[4,6]],[2,[3,3]]].entries()){
    s.rng.draws=draws
    const g=reopen(t,JSON.stringify(s))
    const path=['C3825','C3926'].slice(0,dice.length)
    const events=issue(g,'cw',move(id,...path))
    const spots=events.filter(e=>e['raider-spotted']).map(e=>e['raider-spotted'])
    assert.deepEqual(spots.map(x=>x.roll),dice)
    assert.deepEqual(spots.map(x=>x.hex),path)
    const patrol=JSON.parse(g.save()).pieces[id]
    assert.deepEqual(patrol.location,expected.survived[i]?{hex:path.at(-1)}:'eliminated')
    if(expected.survived[i])assert.ok(patrol.hidden)
    roundTrip(g)
  }
})

test('§27.37 | the last road half point is legal but a raider cannot exceed 50 CP',t=>{
  const s=position(t)
  for(const spent of [49.5,50]){
    s.pieces[id].cp_spent=spent
    const g=reopen(t,JSON.stringify(s)),r=route(g,id,'C3823')
    if(spent===50){
      assert.equal(r,undefined)
      reject(g,move(id,'C3823'),expected.cap)
    }else{
      assert.equal(r.cp,0.5)
      issue(g,'cw',move(id,'C3823'))
      assert.equal(JSON.parse(g.save()).pieces[id].cp_spent,50)
    }
  }
})

test('§27.32, §27.42 | ordinary patrol cannot cross the cliff directly or march into enemy armour',t=>{
  const s=position(t)
  const g=reopen(t,JSON.stringify(s))
  assert.equal(route(g,id,'C3826'),undefined)
  reject(g,move(id,'C3825','C3826'),'8.1x')
  s.pieces[id].location.hex='C3425'
  const cliff=reopen(t,JSON.stringify(s))
  reject(cliff,move(id,'C3526'),'8.4x')
  const detour=route(cliff,id,'C3526')
  assert.ok(detour.path.length>1)
  issue(cliff,'cw',move(id,...detour.path))
  assert.equal(JSON.parse(cliff.save()).pieces[id].location.hex,'C3526')
  issue(reopen(t,JSON.stringify(s)),'cw',move(id,'C3424'))
})

test('§41.91 | an air pin still permits a short march away from enemy zones',t=>{
  const g=Game.combinedGame('grazianis-offensive',9n)
  t.after(()=>g.free())
  LandOrders.deploy(g)
  for(let i=0;i<30;i++){
    const v=view(g)
    if(!v.support&&v.clock.segment==='movement'&&!v.pending)break
    const order=v.pending?.['declare-zoc']?{'declare-zoc':{exerting:['C4020']}}
      :v.support?{campaign:'end'}:v.clock.phase==='initiative-declaration'?{'declare-initiative':{player_a:'cw'}}:'pass'
    issue(g,v.to_act,order)
  }
  assert.equal(view(g).clock.segment,'movement')
  const rifle='unit:cw:1-krrc'
  for(const [mode,from,to] of [['clear','C2020','C2019'],['watched','C3922','C3921']]){
    for(const pin of [false,true]){
      const s=JSON.parse(g.save())
      s.pieces[rifle].location={hex:from}
      for(const truck of s.sandfront.logistics.cw.trucks)if(truck.attached===rifle)truck.hex=from
      if(pin)s.sandfront.pins=[rifle]
      s.weather='normal'
      const game=reopen(t,JSON.stringify(s))
      if(expected.pins[mode][pin?2:0]==='ok'){
        issue(game,'cw',move(rifle,to))
        assert.equal(view(game).pieces[rifle].location.hex,to)
      }else reject(game,move(rifle,to),'41.9')
    }
  }
})
