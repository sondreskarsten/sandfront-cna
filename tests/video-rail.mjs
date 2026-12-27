import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import '../land-runtime.mjs'

const {SandLogistics:L,SandWorks:W}=globalThis
const part=id=>JSON.parse(readFileSync(new URL('../vendor/cna/data/map/'+id+'.json',import.meta.url)))[id]
const map={hexes:part('hexes'),edges:part('hexsides'),places:part('places')}
const western='D3714',eastern='E3613'
const held=['D3714','D3715','D3615','D3516','D3517']

// Control rail availability at the support service. No movements or
// captures are inferred from the film's schematic map illustration.
function position(side='cw',line=[]){
  const pieces=Object.fromEntries(line.map((h,i)=>['i'+i,{
    id:'i'+i,side,nation:side==='cw'?'cw':'de',kind:'combat',location:{hex:h},toe:6,
    unit_type:'Infantry Bn-Eq',equivalent:'battalion',cp_spent:0,cpa:'10'
  }]))
  const c={turn:1,stage:1,side,phase:'convoy',group:1,scenario:'campaign-game',map,logs:[],
    view:{pieces,weather:'normal',zoc:{}},roll:()=>2,emit:m=>c.logs.push(m),effect:()=>{}}
  c.logistics=L.create(c)
  for(const s of ['axis','cw'])Object.assign(c.logistics[s],{trucks:[],dumps:{},dummies:[]})
  L.begin(c)
  return c
}
const offers=c=>L.options(c).map(o=>o.id)

test('5:09:36–5:10:08 | printed western rails are inactive and the eastern extension needs construction',()=>{
  const c=position()
  const edges=map.edges.filter(e=>e.a.startsWith('B')&&e.b&&e.features.includes('railroad'))
  assert.ok(edges.length>1)
  for(const e of edges)assert.ok(!L.railAllowed(c,e.a,e.b),e.key)
  assert.ok(L.railAllowed(c,eastern,western))
  assert.ok(!L.railAllowed(c,eastern,'D3515'))
  assert.deepEqual(map.edges.find(e=>e.key==='D3606|D3607').features,['unfinished-railroad'])
  c.view.built_hexsides={railroads:[['D3515','D3615']]}
  assert.ok(L.railAllowed(c,eastern,'D3515'))
  c.view.destroyed_railroads=['D3515']
  assert.ok(!L.railAllowed(c,eastern,'D3515'))
})

test('5:10:56–5:11:21 | ten replacement points use two SP, one train in each direction in a stage',()=>{
  const c=position()
  assert.ok(!L.railHop(c,eastern,western,11,true))
  const sent=L.railHop(c,eastern,western,10,true)
  assert.deepEqual(sent,{from:eastern,to:western,count:10,arrived:10,stages:0,stacking:2})
  assert.ok(!L.railHop(c,eastern,western,1,true))
  assert.equal(L.railHop(c,western,eastern,5,true).stacking,1)
  assert.ok(!L.railAllowed(c,western,eastern))
  c.stage=2
  L.begin(c)
  assert.ok(L.railAllowed(c,western,eastern))
  assert.ok(L.railAllowed(c,eastern,western))
})

test('5:12:10 | Axis rolling stock needs a connected stretch, then three 300-ton purchases for one SP',()=>{
  for(const n of [4,5]){
    const c=position('axis',held.slice(0,n))
    const id='rolling-stock-'+western
    const stock=L.deposit(c,western,{stores:750,fuel:300})
    assert.ok(!L.railAllowed(c,western,held[n-1]))
    if(n===4){
      assert.ok(!offers(c).includes(id))
      assert.throws(()=>L.act(c,id))
      continue
    }
    for(let i=1;i<=3;i++){
      assert.ok(offers(c).includes(id))
      L.act(c,id)
      assert.deepEqual([stock.stores,stock.fuel],[750-250*i,300-100*i])
      assert.equal(c.logistics.axis.rolling[western],300*i)
      assert.equal(L.railAllowed(c,western,held[n-1]),i===3)
    }
    assert.ok(!offers(c).includes(id))
  }
})

test('5:10:15–5:10:41 | only the two NZ railway companies extend the alignment, ordinary engineers can repair',()=>{
  const head='D3615',next='D3515'
  assert.ok(map.edges.find(e=>e.key===next+'|'+head).features.includes('unfinished-railroad'))
  for(const [id,side,build] of [
    ['unit:cw:10-nz-rr','cw',true],['unit:cw:13-nz-rr','cw',true],
    ['cwEngineers','cw',false],['axisEngineers','axis',false]
  ]){
    const c=position(side),effects=[]
    c.worksAllowed=()=>true
    c.phase='works'
    c.works=[]
    c.effect=e=>effects.push(e)
    c.view.pieces[id]={id,name:id,side,kind:'combat',nation:side==='cw'?'cw':'de',toe:1,engineer:true,
      location:{hex:head},unit_type:'Engineer Company',equivalent:'company'}
    c.view.rail_extension=[next,head]
    const stock=L.deposit(c,head,{stores:1})
    const extend='rail-build.'+id+'.'+next,repair='rail-repair.'+id+'.'+head
    const work=()=>W.options(c).map(o=>o.id)
    assert.equal(work().includes(extend),build)
    assert.ok(!work().includes(repair))
    assert.ok(!work().some(o=>o.startsWith('rail-build.')&&o!==extend))
    if(!build){
      assert.throws(()=>W.act(c,extend))
      c.view.destroyed_railroads=[head]
      assert.ok(work().includes(repair))
    }
    W.act(c,build?extend:repair)
    assert.equal(stock.stores,0)
    assert.deepEqual(W.busy(c),[id])
    c.view.workers_rested=[id]
    W.complete(c,c.view,[])
    assert.equal(c.works[0].left,0)
    assert.deepEqual(effects,[])
    W.complete(c,c.view,[],true)
    assert.deepEqual(W.busy(c),[])
    assert.deepEqual(effects.map(e=>[e.kind,e.hex]),[[build?'rail-build':'rail-repair',build?next:head]])
  }
})

test('5:12:36 | 300 tons carries 75 ammunition points, losing the fifth connected hex destroys the stock',()=>{
  const c=position('axis',held),dest=held[4]
  const stock=L.deposit(c,western,{stores:250,fuel:100,ammo:76})
  const target=L.deposit(c,dest,{stores:1})
  const order='rail-'+western+'-'+dest+'-ammo'
  assert.ok(!offers(c).includes(order))
  L.act(c,'rolling-stock-'+western)
  assert.ok(offers(c).includes(order),offers(c).join(' '))
  L.act(c,order)
  assert.deepEqual([stock.ammo,target.ammo],[1,75])
  assert.ok(!offers(c).includes(order))
  c.view.destroyed_railroads=[dest]
  L.refresh(c)
  assert.equal(c.logistics.axis.rolling[western],undefined)
  c.stage++
  c.view.destroyed_railroads=[]
  L.begin(c)
  assert.ok(!offers(c).includes(order))
})

test('2:31:03 | extend a working Commonwealth railway water line two hexes into the desert',()=>{
  const c=position('cw')
  c.phase='logistics'
  c.works=[]
  const first='D3417',next='D3317',cut='D3133'
  const water=h=>L.available(c,h,'water')
  for(const h of [first,next]){
    const id='engineers-'+h
    c.view.pieces[id]={id,name:id,side:'cw',nation:'cw',kind:'combat',location:{hex:h},toe:6,
      unit_type:'Engineer battalion',equivalent:'battalion',engineer:true,cp_spent:0,cpa:'10'}
    L.deposit(c,h,{stores:10})
  }
  L.begin(c)
  assert.ok(L.railAllowed(c,eastern,'D3517'))
  assert.deepEqual(['D3517',first,next].map(water),[Infinity,0,0])
  assert.ok(!offers(c).includes('pipe-'+next))
  for(const h of [first,next]){
    assert.deepEqual(offers(c).filter(x=>x.startsWith('pipe-')),['pipe-'+h])
    L.act(c,'pipe-'+h)
    assert.equal(c.logistics.cw.dumps[h].stores,0)
    assert.equal(water(h),0)
    assert.ok(!offers(c).some(x=>x.startsWith('pipe-')))
    L.finish(c)
    c.view.workers_rested=['engineers-'+h]
    W.complete(c)
    assert.equal(c.works[0].left,0)
    assert.equal(water(h),0)
    W.complete(c,null,[],true)
    assert.equal(water(h),Infinity)
    c.stage++
    L.begin(c)
  }
  assert.deepEqual([western,'D3517',first,next].map(water),Array(4).fill(Infinity))
  assert.ok(L.breakPipe({...c,side:'axis'},'cw',cut,true))
  L.refresh(c)
  assert.deepEqual([western,'D3517',first,next].map(water),[0,0,0,0])
  assert.ok(L.railAllowed(c,eastern,western))
  for(const h of [first,next])assert.ok(c.logistics.cw.pipeline[h])
})

test('5:12:36 | ship the rolling-stock costs to Tobruk, then spend the cargo on the railway',()=>{
  const C=globalThis.SandConvoys
  // Controlled alternative. The Commonwealth has already completed this
  // section. Axis troops now hold five successive hexes including the port.
  const track=['C4807','C4707','C4607','C4608','C4609']
  const c=position('axis',track)
  c.view.built_hexsides={railroads:track.slice(1).map((h,i)=>[track[i],h])}
  for(const [a,b] of c.view.built_hexsides.railroads){
    const key=[a,b].sort().join('|')
    assert.ok(map.edges.find(x=>x.key===key).features.includes('unfinished-railroad'))
  }
  const buy='rolling-stock-C4807'
  assert.ok(!offers(c).includes(buy))
  assert.equal(c.logistics.axis.dumps.C4807,undefined)
  c.phase='convoys'
  c.convoys=C.create(c)
  C.begin(c)
  for(const id of ['custom-1','lane-1-6','stage-1-6-1',
    ...Array(2).fill('load-1-6-1-stores-100'),...Array(5).fill('load-1-6-1-stores-10'),
    'load-1-6-1-fuel-100','back']){
    assert.ok(C.options(c).some(x=>x.id===id),id)
    C.act(c,id)
  }
  C.finish(c)
  assert.equal(c.logistics.axis.dumps.C4807,undefined)
  c.phase='arrivals'
  C.begin(c)
  const port=c.convoys.ports.find(x=>x.name==='Tobruk')
  assert.equal(port.used,24*(250+100/8))
  const stock=c.logistics.axis.dumps.C4807
  assert.deepEqual(stock,{ammo:0,fuel:100,stores:250,water:0})
  C.finish(c)
  c.phase='convoy'
  L.begin(c)
  assert.ok(offers(c).includes(buy))
  L.act(c,buy)
  assert.deepEqual([stock.fuel,stock.stores,c.logistics.axis.rolling.C4807],[0,0,300])
  assert.ok(!offers(c).includes(buy))
})
