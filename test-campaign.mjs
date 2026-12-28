import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,LandOrders,brief,apply} from './land-runtime.mjs'

function setup(t,scenario='grazianis-offensive',seed=7n){
  const g=Game.combinedGame(scenario,seed)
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
test('§§30.43, 40.32 the scramble window follows the last air window, and the torpedoes go in after it',t=>{
  const g=setup(t)
  let seen
  for(let i=0;i<400&&!seen;i++){
    const v=read(g)
    if(v.support?.phase==='air'){
      const s=v.to_act,wing=g.state.air[s]
      const base=Object.keys(wing.bases).find(h=>/^[A-E]\d{4}$/.test(h)&&wing.squadrons.some(q=>q.base===h&&q.ready&&q.nation!=='x'))
      const want=s==='axis'?'.scramble.':'.cap.'
      const send=id=>JSON.parse(g.apply(s,JSON.stringify({campaign:id})))
      const home=g.state.air.axis.squadrons.map(q=>q.base).find(h=>/^[A-E]\d{4}$/.test(h))
      send('sector.'+home)
      const pick=read(g).support.commands.find(o=>o.id.includes(want))
      if(pick)assert.ok(send(pick.id).ok)
      const r=JSON.parse(g.apply(s,JSON.stringify({campaign:'end'})))
      assert.ok(r.ok,JSON.stringify(r))
      if(s==='cw'){
        seen=read(g).support?.phase
        assert.ok(pick,'no Commonwealth patrol over '+home)
        assert.equal(seen,'scramble')
        restored(g)
        assert.equal(JSON.parse(g.save()).sandfront.air.placed,true)
        assert.ok(JSON.parse(g.apply('axis',JSON.stringify({campaign:'end'}))).ok)
        while(g.state.air.joined)
          assert.ok(JSON.parse(g.apply(read(g).to_act,JSON.stringify({campaign:'end'}))).ok)
        assert.notEqual(read(g).support?.phase,'scramble')
        assert.equal(JSON.parse(g.save()).sandfront.air.placed,undefined)
      }
    }else play(g,v)
  }
  assert.ok(seen,'no air window')
})
test('§§34.82, 35.12 ground support units are counters that follow their planes and can be lost',t=>{
  const g=setup(t),onMap=h=>/^[A-E]\d{4}$/.test(h),counters=v=>Object.values(v.pieces).filter(p=>p.kind==='ground-support')
  const crews=air=>['axis','cw'].flatMap(s=>air[s].squadrons.map(q=>({s,...q})))
  const based=crews(g.state.air).filter(q=>q.qty&&onMap(q.base)),v=read(g)
  // Graziani (§§60.32, 60.42) has 39 Axis and 14 Commonwealth crews available.
  // The fifteenth Commonwealth squadron keeps its aircraft without a counter.
  assert.deepEqual(based.filter(q=>!q.crew).map(q=>[q.s,q.id,q.base,q.qty]),[['cw','C15','D3416',3]])
  const assigned=based.filter(q=>q.crew)
  for(const [side,n] of [['axis',36],['cw',14]])assert.equal(assigned.filter(q=>q.s===side).length,n)
  assert.equal(new Set(assigned.map(q=>q.crew)).size,assigned.length)
  assert.equal(counters(v).length,assigned.length)
  for(const q of assigned){
    const p=v.pieces[q.crew]
    assert.deepEqual([p.kind,p.side,p.location.hex],['ground-support',q.s,q.base])
  }
  assert.ok(crews(g.state.air).every(q=>onMap(q.base)||!q.crew))
  restored(g)

  // A game saved before the counters keeps each crew with its planes.
  const old=JSON.parse(g.save())
  for(const q of [...old.sandfront.air.axis.squadrons,...old.sandfront.air.cw.squadrons])delete q.crew
  delete old.sandfront.air.crews
  for(const id of Object.keys(old.pieces))if(id.includes(':sgsu-'))delete old.pieces[id]
  const before=Game.load(JSON.stringify(old))
  try{
    while(read(before).support?.phase!=='convoys')play(before)
    assert.equal(counters(read(before)).length,0)
    assert.ok(!read(before).support.commands.some(c=>c.id.startsWith('crew')))
  }finally{before.free()}

  // A replacement waits one complete game-turn and keeps to the limit (§34.82).
  const wing=structuredClone(g.state.air),first=wing.axis.squadrons.find(q=>q.crew)
  delete first.crew
  const landed=(turn,lost)=>{
    if(lost)first.crewLost=lost
    const ctx=g.ctx({side:'axis',phase:'arrivals',turn,stage:1,air:wing})
    return SandConvoys.options(ctx).map(c=>c.id).filter(id=>id.startsWith('crew.'+first.id+'.')).sort()
  }
  const boxes=['crew.'+first.id+'.Tripoli','crew.'+first.id+'.Tunisia']
  assert.deepEqual(landed(1),boxes)
  assert.deepEqual(landed(2,1),[])
  assert.deepEqual(landed(3,1),boxes)
  for(const q of wing.axis.squadrons)if(!q.crew)q.qty=Math.min(q.qty,1)
  for(const q of wing.axis.squadrons)if(q.crew)q.qty=1
  assert.deepEqual(landed(3,1),[])

  let taken=0
  while(read(g).support?.phase!=='convoy'){
    const {events}=play(g)
    for(const e of events.filter(e=>e.captured?.piece.includes(':sgsu-'))){
      taken++
      const side=e.captured.piece.startsWith('unit:cw')?'cw':'axis'
      assert.ok(!read(g).pieces[e.captured.piece]?.location.hex)
      assert.ok(events.some(x=>x.campaign?.startsWith(e.captured.hex)&&x.campaign.includes('ground support unit')))
      assert.ok(g.state.air[side].squadrons.some(x=>x.crewLost===1&&!x.crew))
    }
  }
  assert.ok(taken)
  const side=read(g).to_act,air=structuredClone(g.state.air),force=air[side]
  const fields=Object.keys(force.bases).filter(h=>onMap(h)&&force.bases[h].capacity)
  const moved=force.squadrons.filter(q=>q.qty&&q.crew).slice(0,2)
  for(const q of moved)q.base=fields.find(h=>h!==q.base&&h.slice(0,3)!==q.base.slice(0,3))
  g.state.air=air
  g.sync()
  const from=moved.map(q=>read(g).pieces[q.crew].location.hex)
  assert.ok(JSON.parse(g.apply(side,JSON.stringify({campaign:'crews'}))).ok)
  const at=moved.map(q=>read(g).pieces[q.crew])
  at.forEach((p,i)=>{
    assert.notEqual(p.location.hex,from[i])
    assert.ok(p.cp_spent>0&&p.cp_spent<=parseInt(p.cpa))
  })
  restored(g)
})
test('§35.22 planes bring a squadron in their hex back above half its ready planes, or leave one without a ground support unit',t=>{
  const g=setup(t),onMap=h=>/^[A-E]\d{4}$/.test(h)
  const wing=structuredClone(g.state.air),q=wing.axis.squadrons.filter(q=>q.crew&&onMap(q.base)&&q.nation==='it')
  const pair=q.flatMap(a=>q.filter(b=>b!==a&&b.base===a.base).map(b=>[a,b]))[0]
  assert.ok(pair)
  const [from,to]=pair,id='crew.planes.'+from.id+'.'+to.id
  const held={ready:0,flying:0,fuelled:0,armed:0,fuelDebt:[],armDebt:0,pilots:[]}
  Object.assign(from,held,{qty:9,ready:6,fuelled:6,armed:5})
  Object.assign(to,held,{qty:4,model:from.model})
  const ctx=()=>g.ctx({side:'axis',phase:'logistics',turn:3,stage:1,air:wing})
  const offers=()=>SandLogistics.options(ctx()).filter(c=>c.id===id).map(c=>c.title)
  assert.deepEqual(offers(),[from.id+' · 1 plane to '+to.id])
  to.qty=5
  assert.deepEqual(offers(),[])
  to.qty=2
  assert.deepEqual(offers(),[from.id+' · 3 planes to '+to.id])
  const c=ctx()
  SandLogistics.act(c,id)
  const after=s=>c.air.axis.squadrons.find(q=>q.id===s.id)
  assert.deepEqual([after(from),after(to)].map(q=>[q.qty,q.ready,q.fuelled,q.armed]),[[6,3,3,2],[5,3,3,3]])
  Object.assign(to,{qty:8});Object.assign(from,{qty:9})
  const crew=from.crew
  delete from.crew
  wing.axis.squadrons=wing.axis.squadrons.map(q=>q.id===from.id?from:q.id===to.id?to:q)
  assert.deepEqual(offers(),[from.id+' · 4 planes to '+to.id])
  from.crew=crew;to.qty=2;to.base='Tripoli'
  assert.deepEqual(offers(),[])
})
test('§15.83 supplies and air support of an assault are settled once when its losses are held for their owner',t=>{
  for(const seed of [7n,8n]){
    const g=setup(t,'grazianis-offensive',seed)
    let seen=0
    for(let i=0;i<400&&!seen;i++){
      const save=g.save(),v=read(g),{pick,events}=play(g,v)
      if(!events.some(e=>e['losses-due']))continue
      seen++
      const old=JSON.parse(save)
      old.modules.loss_choices=false
      const at=Game.load(JSON.stringify(old))
      try{
        assert.deepEqual(g.state.logistics,JSON.parse(save).sandfront.logistics)
        restored(g)
        while(read(g).pending?.losses){
          const asked=read(g)
          assert.ok(JSON.parse(g.apply(asked.to_act,'"pass"')).ok)
        }
        assert.ok(JSON.parse(at.apply(v.to_act,JSON.stringify(pick.order))).ok)
        const [held,plain]=[g,at].map(x=>JSON.parse(x.save()))
        assert.deepEqual(held.sandfront,plain.sandfront)
        assert.deepEqual(held.pieces,plain.pieces)
      }finally{at.free()}
    }
    assert.equal(seen,1)
  }
})
test('§8.72 and §54.31 a Commonwealth stack rides the railway once a stage in each direction',t=>{
  const g=setup(t,'operation-crusader')
  let v=read(g)
  for(let i=0;i<600&&v.clock.phase!=='rail';i++){play(g,v);v=read(g)}
  assert.equal(v.clock.phase,'rail')
  const rides=()=>LandOrders.candidates(g,read(g)).filter(x=>x.order.rail)
  const {pieces,path}=rides()[0].order.rail
  assert.ok(JSON.parse(g.apply('cw',JSON.stringify({rail:{pieces,path}}))).ok)
  assert.equal(read(g).pieces[pieces[0]].location.hex,path.at(-1))
  const [way]=g.state.logistics.cw.troops
  assert.equal(g.state.logistics.cw.troops.length,1)
  restored(g)
  const next=read(g).clock.phase==='rail'?rides():[]
  if(next.length){
    assert.ok(JSON.parse(g.apply('cw',JSON.stringify(next[0].order))).ok)
    assert.deepEqual(new Set(g.state.logistics.cw.troops),new Set(['east','west']))
    assert.ok(way)
  }
})
test('§54.4 the Axis rides five held rail hexes with 900 tons of rolling stock a stacking point',t=>{
  const g=setup(t,'operation-crusader')
  for(let i=0,v=read(g);i<600&&v.clock.phase!=='rail';i++){play(g,v);v=read(g)}
  const id='unit:de:200-pi-bn',line=['D3602','D3603','D3604','D3605','D3606']
  const trains=(rolling,held=line)=>{
    const s=JSON.parse(g.save())
    delete s.ruleset['R-072'] // legacy operations-stage troop window
    s.clock.half=s.player_a==='axis'?'A':'B'
    for(const [k,p] of Object.entries(s.pieces))if(p.side==='cw'&&/^D3[56]/.test(p.location?.hex||''))delete s.pieces[k]
    Object.assign(s.pieces[id],{location:{hex:'D3603'},attached_to:null})
    Object.assign(s.sandfront.logistics.axis,{rail:Object.fromEntries(held.map(h=>[h,true])),rolling:{D3604:rolling}})
    const x=Game.load(JSON.stringify(s))
    t.after(()=>x.free())
    return x
  }
  const ways=x=>(JSON.parse(x.reachable('axis',JSON.stringify([id]),'rail')).ok||[]).map(r=>r.hex).sort()
  const x=trains(900)
  assert.deepEqual(ways(x),['D3602','D3604','D3605','D3606'])
  assert.deepEqual(ways(trains(600)),[])
  assert.deepEqual(ways(trains(900,line.slice(0,4))),[])
  assert.ok(JSON.parse(x.apply('axis',JSON.stringify({rail:{pieces:[id],path:['D3604','D3605']}}))).ok)
  assert.equal(read(x).pieces[id].location.hex,'D3605')
  assert.deepEqual(x.state.logistics.axis.troops,['east'])
})
