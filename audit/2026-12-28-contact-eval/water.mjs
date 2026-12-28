import {test} from 'node:test'
import assert from 'node:assert/strict'
import {LandOrders} from '../../land-runtime.mjs'
import {campaign,issue,reopen,view} from '../../tests/video-tools.mjs'
const ids={axis:['114th-infantry-bn','116th-infantry-bn','118th-infantry-bn'].map(x=>'unit:it:'+x),
  cw:['1-6-rajrf','1-a-s','1-buffs'].map(x=>'unit:cw:'+x)}
for(const side of ['axis','cw'])test('Dry rotation for '+side,t=>{
  const other=side==='axis'?'cw':'axis'
  const [a,b]=ids[side],[d]=ids[other]
  const s=JSON.parse(campaign(t,'campaign-game',19n).save())
  s.clock={game_turn:1,stage:1,phase:'movement-combat',half:'A',segment:'movement'}
  s.initiative=s.player_a=side
  s.pending=null
  s.sandfront.queue=[]
  const sites={[a]:'C3426',[b]:'C3426',[d]:'C3427'}
  s.pieces=Object.fromEntries(Object.entries(s.pieces).filter(([id])=>sites[id]))
  for(const p of Object.values(s.pieces)){
    p.location={hex:sites[p.id]}
    p.parent=null
    delete p.attached_to
  }
  const l=s.sandfront.logistics[side]
  l.units[a].dry=1
  l.dumps={C3424:{fuel:30,ammo:25,water:25,stores:25}}
  const g=reopen(t,JSON.stringify(s))
  const v=view(g)
  const pick=LandOrders.candidates(g,v)[0].order
  const L=globalThis.SandLogistics
  console.log(JSON.stringify({side,pick}))
  const limits=id=>L.restrictions(g.ctx({side}),[id])
  assert.equal(limits(a).noAssault,true)
  assert.equal(limits(a).noMove,false)
  assert.equal(limits(b).noAssault,false)
  const route=JSON.parse(g.reachable(side,JSON.stringify([a]),'move')).ok.find(p=>p.hex==='C3424')
  assert.deepEqual(route.path,['C3425','C3424'])
  assert.deepEqual([route.cp,route.dp,route.fuel,route.ends_in_zoc,route.may_be_interrupted],[2,0,0,false,false])
  for(const move of [false,true]){
    const x=reopen(t,g.save())
    if(move){
      const events=issue(x,side,{move:{pieces:[a],path:route.path}})
      assert.equal(events.reduce((n,e)=>n+(e.moved?.cost||0),0),2)
    }
    assert.equal(view(x).pieces[b].location.hex,'C3426')
    // Isolate next issue. Skip combat and enemy movement. Record native
    // loss effects without applying them or changing the commander's view.
    const effects=[]
    const ctx=x.ctx({side,phase:'logistics',stage:2})
    ctx.effect=e=>effects.push(e)
    L.begin(ctx)
    L.finish(ctx)
    assert.equal(ctx.logistics[side].units[a].dry,move?0:2)
    assert.equal(ctx.logistics[side].dumps.C3424.water,move?24:25)
    assert.deepEqual(effects.filter(e=>e.piece===a),move?[]:[{kind:'loss',piece:a,amount:1}])
    assert.equal(L.restrictions(ctx,[a]).noAssault,!move)
  }
})
