import {test} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {Game,LandOrders} from '../land-runtime.mjs'

const {SandAir:air,SandConvoys:sea}=globalThis
const start=[1,1,1],stage=[1,1,0],none=[0,0,0],paid=[start,stage,stage,none],idle=[none,none,none,none]
const r={borrowed:[1,2],early:[1,1,2],late:[1,1,1],dry:[5,6,6],abstract:[6,6,6],ethiopia:['36.53','ok','62.33','ok'],default:paid,alternative:[start,stage,stage,stage],
  dormant:paid,away:paid,offmap:idle,short:[start,stage,none,none],lost:idle,
  captured:{qty:6,usable:59,replacement:['34.82','34.82','ok']},limit:['34.82','ok']}
test('R | 3a7317f crew and facility decisions',{skip:!process.env.SANDFRONT_RULES},()=>{
  const file=fileURLToPath(new URL('../audit/2026-12-28-air/oracle.R',import.meta.url))
  const out=execFileSync(process.env.RSCRIPT||'Rscript',['--vanilla',file],{encoding:'utf8'})
  assert.deepEqual(JSON.parse(out),r)
})

// Isolate a real counted Hurricane crew at an inland field without free water.
const h='C4414'
function desk(){
  const c={group:3,scenario:'operation-crusader',turn:58,stage:1,phase:'air',side:'cw',crews:true,
    logs:[],effects:[],view:{weather:'normal',pieces:{},initiative:'axis'},roll:()=>1,
    emit:x=>c.logs.push(x),effect:x=>c.effects.push(x)}
  c.air=air.create(c)
  const a=c.air.cw,q=a.squadrons.find(x=>x.crew)
  a.bases[h]={...a.bases[q.base],hex:h}
  c.air.axis.squadrons=[]
  a.squadrons=[q]
  c.air.start--
  c.view.pieces[q.crew]={id:q.crew,side:'cw',nation:'cw',kind:'ground-support',location:{hex:h},toe:0,cpa:'25',cp_spent:0}
  const stock={ammo:100,fuel:100,water:10,stores:10}
  const army=()=>({dumps:{},units:{},pipe:{},trucks:[],dummies:[]})
  c.logistics={axis:army(),cw:army()}
  c.logistics.cw.dumps[h]=stock
  Object.assign(q,{base:h,qty:6,ready:6,fuelled:6,armed:6,pilots:[]})
  assert.ok(air.validate(c.air))
  return {c,q,a,stock}
}
function close(c,i){
  c.stage=Math.min(i,3)
  c.phase=i===4?'maintenance':'air'
  c.lastSide=true
  air.finish(c)
  if(c.air.joined){c.phase='scramble';air.finish(c)}
}
const values=d=>[d.fuel,d.water,d.stores]
function charges({c,stock}){
  return [1,2,3,4].map(i=>{
    const before=values(stock)
    close(c,i)
    return values(stock).map((x,k)=>before[k]-x)
  })
}

test('§62.33 | a missing Ethiopian field cannot host a squadron',()=>{
  const valid=[]
  for(const [group,turn] of [[1,34],[1,35],[3,57]]){
    const {c}=desk()
    Object.assign(c,{group,turn,scenario:group===1?'campaign-game':'operation-crusader'})
    const record=air.create(c)
    assert.ok(air.validate(record))
    record.cw.squadrons[0].base='Ethiopia'
    try{valid.push(air.validate(record))}
    catch(e){assert.match(e.message,/Invalid squadron C1/);valid.push(false)}
  }
  assert.deepEqual(valid,r.ethiopia.slice(0,3).map(x=>x==='ok'))
  const g=Game.combinedGame('operation-crusader',7n)
  try{
    LandOrders.deploy(g)
    const a=g.state.air.cw
    assert.equal(a.bases.Ethiopia,undefined)
    assert.ok(a.squadrons.some(x=>x.id==='C1'&&x.crew))
    assert.ok(air.options(g.ctx({side:'cw',phase:'air-plan'})).some(o=>o.id==='assign.C1'))
  }finally{g.free()}
})

test('§35.14 | location and status of the counter determine upkeep',()=>{
  for(const mode of ['default','short','dormant','away','offmap','captured','shared']){
    const d=desk(),{c,q,a,stock}=d
    if(mode==='short')stock.water=2
    if(mode==='dormant')Object.assign(q,{qty:0,ready:0,fuelled:0,armed:0})
    if(mode==='away')q.base='C4807'
    if(mode==='offmap')c.view.pieces[q.crew].location={box:'Kabrit'}
    if(mode==='captured')Object.assign(q,{make:'de',model:65})
    if(mode==='shared'){
      Object.assign(q,{model:21,mate:'C2'})
      a.squadrons.push({...q,id:'C2',model:38,mate:q.id})
    }
    assert.ok(air.validate(c.air))
    assert.deepEqual(charges(d),mode==='shared'?paid:mode==='captured'?idle:r[mode],mode)
  }
})

test('§35.14 | one convoy patrol with and without the last water issue',()=>{
  for(const water of [10,2]){
    const d=desk(),{c,q,stock}=d
    stock.water=water
    c.phase='air-plan'
    air.act(c,'assign.'+q.id)
    assert.ok(air.convoyPlanes(c).some(o=>o.id===q.id&&o.capRange>0))
    air.flyConvoy(c,q.id,1,0,false,'cap')
    assert.deepEqual([q.ready,q.fuelled,q.strategic],[5,5,c.turn])
    const actual=charges(d)
    assert.deepEqual(actual.slice(0,3),(water===2?r.short:r.default).slice(0,3))
    assert.deepEqual(actual[3],[1,0,1])
    assert.deepEqual([q.ready,q.fuelled,q.qty],[6,6,6])
  }
})

test('§35.14 | incomplete crew issue is atomic and bars repairs only',()=>{
  const {c,q,stock}=desk()
  stock.water=0
  q.ready=q.fuelled=q.armed=5
  close(c,1)
  assert.deepEqual([q.ready,q.fuelled,q.armed],r.dry)
  assert.deepEqual([stock.fuel,stock.water,stock.stores,stock.ammo],[99,0,10,99])
  stock.water=1
  close(c,2)
  assert.equal(q.ready,6)
  assert.deepEqual(values(stock),[98,0,9])
  const bare=desk()
  delete bare.c.logistics
  bare.q.ready=5
  close(bare.c,1)
  // Missing native stock is not the R abstract logistics option.
  assert.equal(bare.q.ready,5)
  assert.equal(r.abstract[0],6)
})

test('§35.12 and §35.27 | losing a counter captures only local planes',()=>{
  for(const away of [false,true]){
    const d=desk(),{c,q}=d
    c.view.pieces.enemy={id:'enemy',side:'axis',nation:'de',kind:'combat',location:{hex:'C4415'},toe:5,unit_type:'Tank Bn-Eq'}
    const before=structuredClone(c.view)
    if(away)q.base='C4807'
    delete c.view.pieces[q.crew]
    air.emergency(c,before)
    assert.equal(q.crew,undefined)
    assert.equal(q.crewLost,172)
    assert.equal(q.qty,away?6:0)
    const captured=c.air.axis.squadrons
    assert.equal(captured.length,away?0:1)
    if(!away)assert.deepEqual([captured[0].qty,captured[0].prize],[r.captured.qty,r.captured.usable])
    assert.deepEqual(charges(d),r.lost)
    if(away){
      c.phase='arrivals'
      c.stage=1
      c.convoys=sea.create(c)
      const allowed=[58,59,60].map(turn=>{
        c.turn=turn
        return sea.options(c).some(o=>o.id==='crew.C1.E3613')
      })
      assert.deepEqual(allowed,r.captured.replacement.map(x=>x==='ok'))
    }
  }
})

test('§35.14 | opening, repeat maintenance and legacy uncounted crews',()=>{
  for(const i of [1,2]){
    const d=desk()
    if(i===2){
      d.c.air.start=172
      close(d.c,1)
      assert.deepEqual(values(d.stock),[100,10,10])
    }
    d.q.ready=5
    const before=values(d.stock)
    close(d.c,i)
    close(d.c,i)
    assert.deepEqual(values(d.stock).map((x,k)=>before[k]-x),i===1?r.early:r.late)
    assert.equal(d.q.ready,6)
  }
  const legacy=desk()
  delete legacy.c.air.crews
  delete legacy.q.crew
  Object.assign(legacy.q,{qty:0,ready:0,fuelled:0,armed:0})
  assert.deepEqual(charges(legacy),idle)
})

test('§38.35 | the same borrowed crew repairs one or two planes according to its die',()=>{
  const mended=[5,3].map(die=>{
    const {c,q,a}=desk()
    c.roll=()=>die
    const other={...q,id:'C2',qty:3,ready:1,armed:3,fuelled:3}
    delete other.crew
    q.base='C4807'
    a.squadrons.push(other)
    assert.ok(air.validate(c.air))
    close(c,2)
    return other.ready-1
  })
  assert.deepEqual(mended,r.borrowed)
})

test('§35.15 | an attached truck at the same field can pay the crew bill',()=>{
  const {c,q,stock}=desk()
  const id='unit:cw:sgsu-2'
  c.view.pieces[id]={...c.view.pieces[q.crew],id}
  const cargo={ammo:0,fuel:1,water:1,stores:1}
  c.logistics.cw.trucks.push({id:'T1',type:'medium',count:1,hex:h,cp:0,fuel:6,cargo,attached:id})
  Object.assign(stock,{fuel:0,water:0,stores:0})
  close(c,1)
  assert.deepEqual(values(c.logistics.cw.trucks[0].cargo),none)
  assert.equal(q.service,172)
})

test('§34.82 | a German crew slot opens on the eleventh plane',()=>{
  const results=[10,11].map(n=>{
    const {c}=desk()
    c.phase='arrivals'
    c.side='axis'
    const id='unit:de:sgsu-1'
    c.view.pieces[id]={id,side:'axis',nation:'de',kind:'ground-support',location:{hex:h},toe:0,cpa:'25'}
    c.air.axis.squadrons=[n-1,1].map((qty,i)=>({
      id:'A'+(i+1),nation:'de',model:65,base:h,qty,ready:qty,fuelled:qty,armed:qty,
      pilots:[],flying:0,strategic:0,tactical:0,fuelDebt:[],armDebt:0,...(i?{}:{crew:id})}))
    c.convoys=sea.create(c)
    return sea.options(c).some(o=>o.id==='crew.A2.Tripoli')
  })
  assert.deepEqual(results,r.limit.map(x=>x==='ok'))
})
