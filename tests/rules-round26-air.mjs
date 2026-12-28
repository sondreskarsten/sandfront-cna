import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {Game,LandOrders} from '../land-runtime.mjs'
import {campaign,issue,movement,reopen,view} from './video-tools.mjs'

const {SandAir:air,SandLogistics:log,SimData}=globalThis
const expected={ground:['8.13','8.13','ok'],road:'ok',night:['41.44','ok','ok','41.44'],
  dual:['Skua Mk. II','ok','ok','41.12','ok','39.2','ok','39.2'],
  counts:[['37.15','37.15','39.34','35.22'],['ok','ok','ok','ok']],joined:[10,7]}
const root=process.env.SANDFRONT_RULES_127
test('R #127 | flight and movement decisions at f12ea74',{skip:!root},()=>{
  const git=(...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8'}).trim()
  assert.equal(git('rev-parse','HEAD'),'f12ea7437c367747acb0814c368a6b9841635979')
  assert.equal(git('status','--porcelain','--','R','NAMESPACE','data','inst/variants'),'')
  const file=fileURLToPath(new URL('../audit/2026-12-28-air127/oracle.R',import.meta.url))
  assert.deepEqual(JSON.parse(execFileSync(process.env.RSCRIPT||'Rscript',['--vanilla',file,root],{encoding:'utf8'})),expected)
})

function desk(){
  const c={group:3,scenario:'operation-crusader',phase:'air',stage:3,turn:57,side:'axis',
    logs:[],effects:[],view:{weather:'normal',pieces:{},initiative:'axis'},roll:max=>max,
    emit:x=>c.logs.push(x),effect:x=>c.effects.push(x)}
  c.air=air.create(c)
  c.air.start--
  c.air.cw.squadrons=c.air.cw.squadrons.slice(0,2)
  for(const [i,q] of c.air.cw.squadrons.entries()){
    Object.assign(q,{model:i?31:14,base:'C4807',qty:6,fuelled:6,ready:6,armed:6,pilots:[]})
  }
  const stock=base=>({dumps:{[base]:{fuel:100,ammo:100,stores:100,water:100}},units:{},pipe:{},trucks:[],dummies:[]})
  c.logistics={axis:stock('C4321'),cw:stock('C4807')}
  c.convoys=globalThis.SandConvoys.create(c)
  for(const [id,toe] of [['first',3],['second',6]]){
    c.view.pieces[id]={side:'axis',nation:'de',id,kind:'combat',location:{hex:'C4409'},toe,unit_type:'Infantry Bn-Eq'}
  }
  air.begin(c)
  air.finish(c)
  c.side='cw'
  c.lastSide=true
  air.begin(c)
  return c
}
const ids=c=>air.options(c).map(o=>o.id)
function act(c,...orders){
  for(const id of orders){
    assert.ok(ids(c).includes(id),id)
    air.act(c,id)
  }
}
function reject(c,id){
  const before=structuredClone(c.air)
  assert.ok(!ids(c).includes(id))
  assert.throws(()=>air.act(c,id),/Unavailable air order/)
  assert.deepEqual(c.air,before)
}
const pins=c=>c.effects.filter(e=>e.kind==='pin').map(e=>e.piece)
const losses=c=>c.effects.filter(e=>e.kind==='loss').map(e=>e.piece)
const dual='C1.pin.day.C4409.dual',sector='sector.C4409'

test('§41.44 | a partial recall leaves day bombing ahead of the earlier night order',()=>{
  for(const recalled of [0,5,6]){
    const c=desk()
    c.air.cw.squadrons[0].model=43
    act(c,'sector.C4321','C1.fort.night.C4321','sector.C4321','C2.dump.day.C4321')
    if(recalled)act(c,'recall.1','abort.now.'+recalled)
    air.finish(c)
    const day=c.logs.findIndex(x=>x.includes('Commonwealth Bomb dump'))
    const night=c.logs.findIndex(x=>x.includes('Commonwealth Bomb fortifications'))
    assert.ok(night>=0)
    assert.equal(day<0,expected.night[recalled===0?0:recalled===6?2:3]==='ok')
    if(day>=0)assert.equal(day<night,expected.night[1]==='ok')
  }
})

test('§41.12, §39.2 | dual infantry strike targets overlap, including equal strength and pooled bombs',()=>{
  for(const mode of ['alone','equal','early','late','legacy']){
    const c=desk(),mixed=['early','late'].includes(mode)
    c.view.pieces.gun={...c.view.pieces.first,id:'gun',unit_type:'Anti-air Bn-Eq'}
    assert.equal(SimData.aircraft.aircraft[c.air.cw.squadrons[0].model].name,expected.dual[0])
    if(mode==='equal')c.view.pieces.first.toe=6
    if(mode==='early')act(c,sector,'C2.pin.day.C4409')
    act(c,sector,dual)
    if(mode==='late')act(c,sector,'C2.pin.day.C4409')
    const aims=ids(c).filter(id=>id.startsWith('aim.'))
    assert.deepEqual(aims,mixed?['aim.0.infantry','aim.0.armor','aim.0.gun']:['aim.0.infantry'])
    if(!mixed)reject(c,'aim.0.armor')
    act(c,mixed?'aim.0.gun':'aim.0.infantry')
    const order=c.air.cw.orders.find(o=>o.id==='C1')
    // Earlier saves can retain a priority that the new menu omits.
    if(mode==='legacy')order.aim='gun'
    assert.deepEqual([order.mission,order.strafe],['pin','strafe-infantry'])
    const bad=structuredClone(c.air)
    bad.cw.orders.find(o=>o.id==='C1').strafe='strafe-dump'
    assert.throws(()=>air.validate(bad),/Invalid combined strike/)
    assert.ok(air.validate(c.air))
    air.finish(c)
    const target=mode==='equal'?'first':'second'
    assert.deepEqual(pins(c),[target])
    assert.deepEqual(losses(c),[target])
    assert.equal(c.air.cw.sorties,mixed?12:6)
  }
})

test('§39.2 | spreading ordinary strafers does not separate a dual flight from its bomb target',()=>{
  const c=desk()
  c.air.cw.squadrons[1].model=14
  act(c,sector,'C2.strafe-infantry.day.C4409','aim.0.spread',sector,dual)
  air.finish(c)
  assert.deepEqual(pins(c),['second'])
  assert.deepEqual(losses(c),['second'])
  assert.equal(c.air.cw.sorties,12)
})

test('§39.2 | ordinary missions, recalled dual flight and vanished infantry',()=>{
  for(const mode of ['ordinary','recalled','gone']){
    const c=desk()
    if(mode!=='ordinary')act(c,sector,dual)
    if(mode==='gone'){
      c.view.pieces.first.unit_type='Artillery Bn-Eq'
      delete c.view.pieces.second
    }else{
      c.view.pieces.gun={...c.view.pieces.first,id:'gun',unit_type:'Anti-air Bn-Eq'}
      if(mode==='recalled')act(c,'recall.0','abort.now.6')
      act(c,sector,'C2.pin.day.C4409')
      assert.ok(ids(c).includes('aim.0.armor'))
      act(c,'aim.0.gun')
    }
    air.finish(c)
    assert.deepEqual(losses(c),[])
    assert.deepEqual(pins(c),mode==='gone'?[]:['gun'])
    if(mode==='gone')assert.ok(!c.logs.some(x=>x.includes('Commonwealth Bomb troops')))
  }
})

test('§37.15, §39.34 | CAP, scramble and recall use whole aircraft',()=>{
  for(const mission of ['cap','scramble']){
    const c=desk()
    c.air.cw.squadrons[0].model=5
    act(c,sector)
    reject(c,'size.1.5')
    act(c,'size.2')
    const base='C1.'+mission+'.day.C4409.'
    reject(c,base+'1.5')
    act(c,base+'2')
    assert.equal(c.air.cw.orders[0].count,2)
    const bad=structuredClone(c.air)
    bad.cw.orders[0].count=1.5
    assert.throws(()=>air.validate(bad),/Invalid flight/)
  }
  const c=desk()
  act(c,'sector.C4321','C2.dump.day.C4321','recall.0')
  reject(c,'abort.now.1.5')
  act(c,'abort.now.2')
  const bad=structuredClone(c.air)
  bad.cw.orders[0].abort.count=1.5
  assert.throws(()=>air.validate(bad),/Invalid recall/)
  air.finish(c)
  assert.ok(c.logs.some(x=>x.includes('2 of 2 recalled')))
})

test('§35.22 | whole reassignment is calculated by the logistics menu',t=>{
  const g=campaign(t,'grazianis-offensive')
  const air=structuredClone(g.state.air)
  for(const [id,n] of [['C11',12],['C12',5]]){
    Object.assign(air.cw.squadrons.find(q=>q.id===id),{qty:n,model:5,ready:n,fuelled:n,armed:n,pilots:[]})
  }
  const ctx=g.ctx({side:'cw',phase:'logistics',turn:57,stage:1,air})
  const id='crew.planes.C11.C12'
  assert.equal(log.options(ctx).find(x=>x.id===id).title,'C11 · 2 planes to C12')
  assert.throws(()=>log.act(ctx,id+'.1.5'))
  log.act(ctx,id)
  assert.deepEqual(['C11','C12'].map(id=>ctx.air.cw.squadrons.find(q=>q.id===id).qty),expected.joined)
})

test('§8.13 | a land path accepts hexes only, box movement uses a separate order',t=>{
  const g=reopen(t,JSON.stringify(movement('axis')))
  const pieces=['unit:it:10th-gaf-s-di-c-arty-regt']
  const before=g.save()
  for(const path of [['Malta'],['Tripoli'],['tripoli'],['C4221','Tripoli']]){
    assert.throws(()=>g.apply('axis',JSON.stringify({move:{pieces,path}})),/bad hex id/)
    assert.ok(g.save()===before)
  }
  issue(g,'axis',{move:{pieces,path:['C4221']}})
  assert.equal(view(g).pieces[pieces[0]].location.hex,'C4221')
  const start=Game.newGame('campaign-game',7n)
  t.after(()=>start.free())
  LandOrders.deploy(start)
  const snapshot=JSON.parse(start.save())
  Object.assign(snapshot.clock,{game_turn:10,stage:3})
  const arrival=reopen(t,JSON.stringify(snapshot))
  issue(arrival,'axis',{'declare-initiative':{player_a:'axis'}})
  for(const side of ['axis','cw','axis','cw','axis'])issue(arrival,side,'pass')
  const hq='unit:it:61st-sirte-div-hq'
  assert.equal(view(arrival).pieces[hq].location.box,'tripoli')
  const result=issue(arrival,'axis',{'move-off-map':{pieces:[hq],to:'tripolitania'}})
  assert.ok(result.some(e=>e['moved-off-map']?.piece===hq))
})
