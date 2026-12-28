// Compare construction gates on a deployed combined game and the supplied R rules.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {Game,LandOrders} from '../land-runtime.mjs'
import {view,issue,roundTrip,reopen} from './video-tools.mjs'

const root=new URL('../audit/2026-12-28-engineers/',import.meta.url)
const r=JSON.parse(readFileSync(new URL('oracle.json',root),'utf8'))
const rules=process.env.SANDFRONT_RULES_135
if(rules)test('Regenerate §24.17 and F219 in the supplied R checkout',()=>{
  const git=(...args)=>execFileSync('git',['-C',rules,...args],{encoding:'utf8'}).trim()
  assert.equal(git('rev-parse','HEAD'),'fb6ee2800846183cc8c0ea66e2fec4f9807ddc3c')
  assert.equal(git('status','--porcelain','--','R','data','NAMESPACE','inst/variants'),'')
  const raw=execFileSync(process.env.RSCRIPT||'Rscript',['--vanilla',fileURLToPath(new URL('oracle.R',root)),rules],{encoding:'utf8'})
  assert.deepEqual(JSON.parse(raw),r)
})

const start=Game.combinedGame('campaign-game',7n)
LandOrders.deploy(start)
const opening=JSON.parse(start.save())
start.free()
const h='C3426',first='unit:it:1-saharan-libyan-bn',second='unit:it:1-sahariano-camel-bn'
const engineer='unit:it:201st-engineer-bn'
const real='depot-'+h,fake='dummy-'+h
const stock=(stores=10)=>({ammo:0,water:0,fuel:0,stores})
function position({stores=0,controlled=false,empty=false,prior=false,n=2}={}){
  const s=structuredClone(opening)
  s.clock={game_turn:1,stage:1,phase:'organisation',half:null,segment:null}
  s.initiative=s.player_a='axis'
  s.pending=null
  delete s.fleet
  s.sandfront.queue=[{phase:'logistics',side:'axis',turn:1,stage:1,lastSide:true,started:true}]
  const a=s.sandfront.logistics.axis
  a.applied['logistics/1.1']='opened'
  Object.assign(a,{stage:'1.1',turn:1,trucks:[],dummies:prior?['C3419']:[],dumps:{},loose:{}})
  for(let i=0;i<n;i++)a.dumps['C342'+i]=stock()
  if(stores){a.dumps[h]=stock(stores);a.loose[h]=true}
  const ids=[first,second,'unit:cw:1-rtr','unit:cw:3-cldgds']
  s.pieces=Object.fromEntries(ids.map(id=>[id,s.pieces[id]]))
  for(const p of Object.values(s.pieces)){
    p.location={hex:p.side==='axis'?h:'C3427'}
    p.parent=null
    delete p.attached_to
    if(p.side==='axis'&&empty)p.toe=0
    p.cp_spent=p.id===first?8:0
  }
  s.zoc={C3427:controlled}
  return s
}
const open=(t,s)=>reopen(t,JSON.stringify(s))
const offer=(g,id)=>view(g).support.commands.find(c=>c.id===id)
function refuse(g,id){
  assert.equal(offer(g,id),undefined,id)
  const saved=g.save()
  assert.ok(JSON.parse(g.apply(view(g).to_act,JSON.stringify({campaign:id}))).illegal,id)
  assert.ok(g.save()===saved)
}

test('§24.17 | a second unit can build the real dump even if the first has only 2 CP left',t=>{
  assert.deepEqual([r.second,r.tired,r.single],[3,3,3])
  const s=position({stores:10})
  s.pieces[second].toe=1
  const g=open(t,s)
  assert.ok(offer(g,real))
  issue(g,'axis',{campaign:real})
  const after=JSON.parse(g.save()),a=after.sandfront.logistics.axis
  assert.equal(after.pieces[first].cp_spent,8)
  assert.equal(after.pieces[second].cp_spent,r.second)
  assert.deepEqual(a.builders,[second])
  assert.deepEqual(a.dumps[h],stock(0))
  assert.ok(!a.loose[h])
  refuse(g,real)
  roundTrip(g)
  refuse(open(t,position({stores:9})),real)
  s.pieces[second].cp_spent=8
  refuse(open(t,s),real) // Native offers stay within CPA. R permits overrun with cohesion checks.
})

test('§24.9 | zero strength and a declared enemy zone each block both kinds at an occupied site',t=>{
  assert.deepEqual([r.weak,r.dummyWeak,r.blocked,r.dummyBlocked],['24.9','24.9','24.17','24.17'])
  for(const [id,stores] of [[real,10],[fake,0]]){
    const s=position({stores})
    s.pieces[first].cp_spent=0
    assert.ok(offer(open(t,s),id))
    refuse(open(t,position({stores,empty:true})),id)
    const g=open(t,position({stores,controlled:true}))
    assert.ok(view(g).campaign_zoc.axis.includes(h))
    refuse(g,id)
  }
})

test('F219 A | each two friendly real sites permit one dummy regardless of enemy sites',t=>{
  assert.deepEqual([r.one,r.used,r.enemy,r.alternative],['24.17','24.17','24.17',2])
  for(const n of [0,1]){
    const s=position({n})
    s.sandfront.logistics.cw.dumps={C3428:stock(),C3429:stock()}
    refuse(open(t,s),fake)
  }
  refuse(open(t,position({prior:true,n:3})),fake)
  const loose=position()
  loose.sandfront.logistics.axis.loose.C3421=true
  refuse(open(t,loose),fake)
  for(const prior of [false,true]){
    const s=position({prior,n:prior?4:2})
    const g=open(t,s)
    assert.ok(offer(g,fake))
    issue(g,'axis',{campaign:fake})
    const after=JSON.parse(g.save()),a=after.sandfront.logistics.axis
    assert.equal(after.pieces[first].cp_spent,8+r.dummy)
    assert.deepEqual(a.builders,[first])
    assert.deepEqual(a.dumps,s.sandfront.logistics.axis.dumps)
    assert.deepEqual(a.dummies,[...s.sandfront.logistics.axis.dummies,h])
    refuse(g,fake)
    roundTrip(g)
  }
})

test('§§24.36, 24.73 | the friendly stack leaves a declared zone in force for mines and air works',t=>{
  assert.deepEqual([r.mine,r.strip,r.mineZone,r.stripZone],[1,1,'24.36','24.73'])
  for(const controlled of [false,true]){
    const s=position({controlled})
    const a=s.sandfront.logistics.axis
    const p=s.pieces[engineer]=structuredClone(opening.pieces[engineer])
    p.location={hex:h}
    p.parent=null
    delete p.attached_to
    a.dumps[h]={ammo:100,stores:100,water:100,fuel:100}
    s.sandfront.queue[0].phase='works'
    const g=open(t,s),id='airworks.strip.'+engineer
    assert.equal(view(g).campaign_zoc.axis.includes(h),controlled)
    if(controlled)refuse(g,id)
    else{
      assert.ok(offer(g,id))
      const events=issue(g,'axis',{campaign:id})
      assert.ok(events.some(e=>e.campaign?.includes('Landing strip')))
      roundTrip(g)
    }
    s.sandfront.queue=[]
    const land=open(t,s),order={build:{item:'real-minefield',hex:h,builders:[engineer]}}
    if(controlled){
      const before=land.save()
      const {illegal}=JSON.parse(land.apply('axis',JSON.stringify(order)))
      assert.equal(illegal.case,'24.35')
      assert.match(illegal.reason,/enemy ZOC/)
      assert.ok(land.save()===before)
    }else{
      const events=issue(land,'axis',order)
      assert.equal(events[0]['construction-begun'].hex,h)
      roundTrip(land)
    }
  }
})

test('§24.17 | a parked store load offers both projects with different builders',t=>{
  const s=position()
  const truck=structuredClone(opening.sandfront.logistics.axis.trucks.find(t=>!t.attached))
  Object.assign(truck,{hex:h,moved:false,cargo:stock()})
  s.sandfront.logistics.axis.trucks=[truck]
  for(const id of [fake,real]){
    const g=open(t,s)
    assert.match(offer(g,fake).detail,/1 Saharan\/Libyan Bn/)
    assert.match(offer(g,real).detail,/1 Sahariano Camel Bn/)
    const before=g.save()
    assert.deepEqual(JSON.parse(g.preview('axis',JSON.stringify({campaign:id}))),{hidden:'sealed'})
    assert.ok(g.save()===before)
    issue(g,'axis',{campaign:id})
    const a=JSON.parse(g.save()).sandfront.logistics.axis
    assert.deepEqual(a.builders,[id===fake?first:second])
    assert.deepEqual(a.trucks[0].cargo,stock(id===fake?10:0))
    assert.deepEqual(a.dummies,id===fake?[h]:[])
    roundTrip(g)
  }
})

test('F219 A | Commonwealth allowance follows only Commonwealth sites',t=>{
  for(const own of [false,true]){
    const s=position({n:own?0:4})
    s.initiative=s.player_a=s.sandfront.queue[0].side='cw'
    const army=s.sandfront.logistics.cw
    Object.assign(army,{turn:1,stage:'1.1',dummies:[],trucks:[],loose:{},dumps:own?{C3428:stock(),C3429:stock()}:{}})
    army.applied['logistics/1.1']='opened'
    s.zoc={C3426:false}
    const g=open(t,s),id='dummy-C3427'
    if(!own)refuse(g,id)
    else{
      assert.ok(offer(g,id))
      issue(g,'cw',{campaign:id})
      assert.deepEqual(JSON.parse(g.save()).sandfront.logistics.cw.dummies,['C3427'])
      roundTrip(g)
    }
  }
})
