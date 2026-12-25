import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,LandOrders,brief,apply} from './land-runtime.mjs'

function setup(t,scenario='grazianis-offensive'){
  const g=Game.combinedGame(scenario,7n)
  t.after(()=>g.free())
  LandOrders.deploy(g)
  return g
}
const read=g=>JSON.parse(g.view())
const play=(g,v=read(g))=>{
  const pick=LandOrders.candidates(g,v)[0]
  assert.ok(pick,'No choice at '+JSON.stringify(v.clock))
  const r=JSON.parse(g.apply(v.to_act,JSON.stringify(pick.order)))
  assert.ok(r.ok,JSON.stringify([pick.id,r.illegal]))
  return {pick,events:r.ok}
}
function restored(g){
  const save=g.save(),copy=Game.load(save)
  try{
    assert.ok(copy.save()===save,'Combined save changed when reopened')
    assert.ok(copy.view()===g.view(),'Presentation changed when reopened')
    assert.deepEqual(brief(copy),brief(g))
  }finally{copy.free()}
}
function count(g,side,key){
  const l=g.state.logistics[side]
  return [...Object.values(l.dumps),...Object.values(l.units)].reduce((n,r)=>n+(r[key]||0),0)
}
test('Main mode validates same-side support batches, persists full seeds and rejects forged orders atomically',t=>{
  const g=setup(t)
  assert.equal(brief(g).phase,'air-plan')
  for(let v=read(g);['air-plan','strategic-air'].includes(v.support?.phase);v=read(g))
    assert.ok(JSON.parse(g.apply(v.to_act,JSON.stringify({campaign:'end'}))).ok)
  const open=brief(g),save=g.save(),state=JSON.parse(save)
  assert.equal(open.ply,40)
  assert.equal(open.phase,'convoys')
  assert.equal(open.rules,'combined')
  assert.equal(state.modules.abstract_supply,false)
  assert.ok(!state.modules.pre_play_convoys)
  assert.ok(!Object.values(read(g).pieces).some(p=>p.kind.includes('supply-unit')))
  assert.throws(()=>apply(g,{side:'cw',ids:[open.recommended]}),/Wrong/)
  assert.throws(()=>apply(g,{ids:[open.recommended,'invalid']}),/not available/)
  assert.throws(()=>apply(g,{orders:[{campaign:'x'}]}),/current campaign/)
  assert.ok(g.save()===save)
  assert.throws(()=>Game.load(save.replace('"rng":'+state.sandfront.rng,'"rng":-3')),/Invalid campaign/)
  const twin=Game.load(save)
  try{
    const batch={ply:open.ply,ids:[open.recommended],side:open.side}
    assert.deepEqual(apply(twin,batch),apply(g,batch))
    assert.throws(()=>apply(g,batch),/Stale/)
    assert.ok(g.save()===twin.save())
    assert.equal(brief(g).ply,open.ply+1)
    restored(g)
  }finally{twin.free()}
})
test('Scenario play ties ports, distribution, sealed flight routes, fuel, gunfire, assaults and road transport to one map',t=>{
  const g=setup(t)
  const phases=new Set(),checks=new Set()
  for(let i=0;i<130&&!read(g).over;i++){
    const v=read(g),s=v.to_act,phase=v.support?.phase
    if(phase&&!phases.has(phase)){restored(g);phases.add(phase)}
    if(v.support?.routes?.length&&!checks.has('flight')){
      restored(g)
      const b=brief(g)
      assert.ok(!('rng' in b||'pieces' in b||'orders' in b))
      assert.ok(v.support.routes.every(r=>g.state.air[s].orders.some(o=>o.h===r.to)))
      checks.add('flight')
    }
    const ammo=count(g,s,'ammo'),fuel=count(g,s,'fuel')
    const {pick:{order},events}=play(g,v)
    if(events.some(e=>e.campaign?.includes('Tobruk')&&e.campaign?.includes('ammo')))checks.add('cargo')
    if(order.move&&events.some(e=>e.campaign?.includes('fuel for'))){
      assert.ok(fuel>count(g,s,'fuel'));checks.add('fuel')
    }
    if(order.barrage?.fires?.length||order['assign-forces']?.assignments?.length){
      const type=order.barrage?'barrage':'combat'
      if(ammo>count(g,s,'ammo'))checks.add(type)
      if(!events.some(e=>e['barrage-plotted']||e['forces-assigned'])){
        assert.ok(!events.some(e=>e.campaign?.includes('ammunition for')))
        restored(g)
      }else if(events.some(e=>e.campaign?.includes('ammunition for '+type)))checks.add(type+'-report')
    }
    if(order.assault)checks.add('assault')
    if(phases.has('convoy')&&checks.has('assault'))break
  }
  for(const phase of ['convoys','logistics','air','convoy'])assert.ok(phases.has(phase),phase)
  for(const key of ['flight','cargo','fuel','barrage','barrage-report','combat','combat-report','assault'])
    assert.ok(checks.has(key),key+' missing from '+[...checks])
})
test('Native movement and sealed attacks enforce water, fuel, pinning and ammunition even for direct orders',t=>{
  const g=setup(t)
  const tested=new Set()
  for(let i=0;i<80&&tested.size<4;i++){
    const v=read(g),side=v.to_act,order=LandOrders.candidates(g,v)[0].order
    const id=order.move?.pieces[0]||order['assign-forces']?.assignments[0]?.piece
    if(id){
      for(const kind of order.move?['fuel','water']:['pin','ammo']){
        if(tested.has(kind))continue
        const copy=Game.load(g.save())
        try{
          const ledger=structuredClone(copy.state.logistics),l=ledger[side],hex=v.pieces[id].location.hex
          if(kind==='pin')copy.state.pins.push(id)
          else if(kind==='water')l.units[id].dry=1
          else{
            for(const p of Object.values(l.units))p[kind]=0
            if(l.dumps[hex])l.dumps[hex][kind]=0
          }
          copy.state.logistics=ledger
          copy.sync()
          const before=copy.save()
          const r=JSON.parse(copy.apply(side,JSON.stringify(order)))
          if(r.illegal){
            assert.ok(copy.save()===before,'Rejection changed position')
            tested.add(kind)
          }
        }finally{copy.free()}
      }
    }
    play(g,v)
  }
  assert.deepEqual([...tested].sort(),['ammo','fuel','pin','water'])
})
test('Combined effects use actual ship ratings, works and named weapon entries',t=>{
  const g=setup(t,'operation-crusader')
  for(let i=0;i<35&&!Object.keys(read(g).fleet).length;i++){
    const current=read(g)
    if(current.support)g.apply(current.to_act,'{"campaign":"end"}')
    else play(g,current)
  }
  const v=read(g),ctx=g.ctx()
  const [ship,rating]=Object.entries(v.fleet).find(([,q])=>q.guns>1)
  const p=Object.values(v.pieces).find(p=>p.location.hex&&p.weapons?.some(w=>w.points>1))
  const w=p.weapons.find(w=>w.points>1)
  const [hex,level]=Object.entries(v.fortifications).find(([,level])=>level>0)
  ctx.effect({kind:'ship',piece:ship,amount:1})
  ctx.effect({kind:'weapon',piece:p.id,weapon:w.weapon,amount:1})
  ctx.effect({kind:'fortification',hex,amount:1})
  ctx.effect({kind:'dummy',hex,side:'cw'})
  g.flush()
  const next=read(g)
  assert.equal(next.fleet[ship].guns,rating.guns-1)
  assert.equal(next.pieces[p.id].weapons.find(r=>r.weapon===w.weapon).points,w.points-1)
  assert.equal(next.fortifications[hex]||0,level-1)
  restored(g)
})
for(const name of ['grazianis-offensive','the-last-chance']){
  test('Complete combined scenario · '+name,{skip:!process.env.CAMPAIGN_LONG_TEST},t=>{
    const g=setup(t,name)
    let count=0,v=read(g)
    while(!v.over&&count<3000){
      play(g,v)
      v=read(g)
      if(++count%200===0)restored(g)
    }
    assert.ok(v.over,JSON.stringify(v.clock))
    restored(g)
    console.log(name,count,'decisions',v.over.axis,v.over.cw)
  })
}

test('Controlled final-stage fixture includes §64.74 before computing the campaign ratio',t=>{
  const g=setup(t,'campaign-game')
  // A synthetic scoring fixture. It does not represent an entire played campaign.
  const saved=JSON.parse(g.save())
  saved.sandfront.queue=[]
  Object.assign(saved.clock,{game_turn:111,stage:3,phase:'truck-convoy',half:'B'})
  saved.player_a='axis'
  const fixture=Game.load(JSON.stringify(saved))
  t.after(()=>fixture.free())
  let v=read(fixture)
  for(let i=0;i<40&&!v.over;i++){
    const res=JSON.parse(fixture.apply(v.to_act,JSON.stringify('pass')))
    assert.ok(res.ok)
    v=read(fixture)
  }
  assert.ok(v.over)
  assert.equal(v.clock.game_turn,112)
  for(const side of ['axis','cw']){
    const rows=v.over.scored.filter(r=>r.holder===side)
    const credit=rows.find(r=>r.objective.includes('64.74'))
    assert.ok(credit?.points>0)
    assert.equal(credit.points,globalThis.SandProduction.score(fixture.ctx({side})))
    assert.equal(rows.reduce((n,r)=>n+r.points,0),v.over.points[side])
  }
  restored(fixture)
})
