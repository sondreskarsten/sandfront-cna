// Public Combined API, including an actual assault result in the recorded
// battle. Forced movement bills and the escort's own tank are separate.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import {Game,LandOrders} from '../land-runtime.mjs'
import {issue,view} from './video-tools.mjs'

const record=JSON.parse(readFileSync(new URL('../theatre3d/test-field-battle.json',import.meta.url)))
const options=(g,side,ids)=>JSON.parse(g.reachable(side,JSON.stringify(ids),'forced-retreat'))
const waiting=g=>view(g).pending?.['forced-retreat']?.pieces
const available=l=>[...Object.values(l.units),...Object.values(l.dumps),...l.trucks.map(t=>t.cargo)]
const fuel=l=>available(l).reduce((sum,x)=>sum+(x?.fuel||0),0)

// Compare with an untouched direct application. Looking up reachable
// routes, and previewing one, must not change payment or movement.
function take(g,ids,to,expected,pieces=ids){
  const start=view(g),side=start.to_act,before=g.save(),direct=g.fork()
  const ordered=start.pending['forced-retreat'].pieces
  try{
    const r=options(g,side,ids).ok?.find(x=>x.hex===to)
    assert.ok(r,'No route to '+to)
    const order={retreat:{path:r.path,pieces}}
    const preview=JSON.parse(g.preview(side,JSON.stringify(order)))
    assert.ok(preview.ok,JSON.stringify(preview.illegal))
    assert.ok(g.save()===before,'inspection changed the position')
    const paid=fuel(g.state.logistics[side])
    const events=issue(g,side,order)
    assert.deepEqual(events,issue(direct,side,order))
    assert.ok(g.save()===direct.save(),'quotation affected a real order')
    const steps=xs=>xs.flatMap(e=>e.moved?[e.moved]:[])
    assert.deepEqual(steps(preview.ok),steps(events))
    const moved=steps(events)
    assert.deepEqual(moved.map(step=>step.to),r.path)
    const leaving=pieces.length&&pieces.length<ordered.length?pieces:ordered
    for(const step of moved)assert.deepEqual(step.pieces,leaving)
    assert.equal(moved.reduce((n,m)=>n+m.cost,0),r.cp-(r.break_off_cp||0))
    assert.equal(paid-fuel(g.state.logistics[side]),expected)
    const burn=events.find(e=>e.campaign?.startsWith('Forced retreat · '))?.campaign
    if(expected||burn)assert.equal(burn,'Forced retreat · '+expected+' fuel at '+moved[0].from)
    assert.equal(r.fuel,expected,'map bill for '+ids.join(', '))
  }finally{direct.free()}
}

test('§9.35 and §49.13 | Whole, partial, reversed and successive retreat charges',async t=>{
  const g=Game.combinedGame('grazianis-offensive',23n)
  t.after(()=>g.free())
  LandOrders.deploy(g)
  for(const order of record.slice(0,45))issue(g,view(g).to_act,order)
  const ids=waiting(g),[krrc,guards,rha,medium]=ids
  assert.deepEqual(ids,['unit:cw:1-krrc','unit:cw:3-cldgds','unit:cw:4-rha','unit:cw:7-med'])
  const end=record[45].retreat.path.at(-1)
  for(const [label,selection,points,command] of [
    ['empty command means the entire ordered stack',ids,11,[]],
    ['full list retains the original debit order',[...ids].reverse(),11],
    ['infantry alone',[guards],0],
    ['both infantry and no guns',[krrc,guards],0],
    ['one gun unit',[rha],6],
    ['mixed partial group',[medium,guards],5]
  ]){
    await t.test(label,()=>{
      const q=g.fork()
      try{take(q,selection,end,points,command)}finally{q.free()}
    })
  }
  await t.test('the second group draws only what remains',()=>{
    for(const cap of [0,8,11]){
      const s=JSON.parse(g.save()),army=s.sandfront.logistics.cw
      for(const stock of available(army))stock.fuel=0
      army.dumps.C3922.fuel=cap
      const q=Game.load(JSON.stringify(s))
      try{
        take(q,[guards,rha],end,Math.min(cap,6))
        assert.deepEqual(waiting(q),[krrc,medium])
        take(q,waiting(q),'C3822',Math.max(0,cap-6))
        assert.equal(waiting(q),undefined)
      }finally{q.free()}
    }
  })
  // An empty route query differs from the empty order list above.
  const before=g.save()
  for(const [side,query,rule] of [
    ['cw',[],'15.82'],['cw',['missing'],'15.82'],['cw',['unit:cw:6-rtr'],'15.82'],
    ['cw',[medium,'unit:it:1-saharan-libyan-bn'],'15.82'],['axis',ids,'5.2']
  ]){
    assert.equal(options(g,side,query).illegal?.case,rule)
    if(!query.length)continue
    const cmd=JSON.stringify({retreat:{pieces:query,path:record[45].retreat.path}})
    assert.equal(JSON.parse(g.preview(side,cmd)).illegal?.case,rule)
    assert.equal(JSON.parse(g.apply(side,cmd)).illegal?.case,side==='cw'?rule:'48.0')
  }
  // An extra id used to bypass validation when the whole stack was
  // present. The map, preview and execution must agree, including after
  // the first part leaves and the last part is the new whole stack.
  function rejectExtras(game,ordered,hex,extras){
    const saved=game.save()
    const route=options(game,'cw',ordered).ok.find(q=>q.hex===hex)
    assert.ok(route)
    for(const id of extras){
      for(const pieces of [[...ordered,id],[id,...ordered.slice().reverse()]]){
        const cmd=JSON.stringify({retreat:{pieces,path:route.path}})
        for(const result of [options(game,'cw',pieces),
          JSON.parse(game.preview('cw',cmd)),JSON.parse(game.apply('cw',cmd))]){
          assert.equal(result.illegal?.case,'15.82',JSON.stringify({pieces,hex,result}))
          assert.equal(result.ok,undefined)
        }
        assert.ok(game.save()===saved,'rejected selection changed the battle')
      }
    }
  }
  const invalid=['missing','unit:cw:6-rtr','unit:it:1-saharan-libyan-bn']
  rejectExtras(g,ids,end,[...invalid,guards])
  assert.ok(before===g.save())
  take(g,[guards,rha],end,6)
  assert.deepEqual(waiting(g),[krrc,medium])
  rejectExtras(g,waiting(g),'C3822',[...invalid,guards,medium])
  take(g,waiting(g),'C3822',5)
  assert.equal(waiting(g),undefined)
})

test('§9.35 | A selected HQ or infantry pays no fuel for anti-aircraft guns left behind',()=>{
  const first=Game.combinedWithOpening('grazianis-offensive',7n,true,{})
  let s
  try{
    LandOrders.deploy(first)
    for(let i=0;i<230;i++){
      const v=view(first)
      if(v.clock.segment==='movement'&&!v.support&&!v.pending)break
      issue(first,v.to_act,LandOrders.candidates(first,v)[0].order)
    }
    s=JSON.parse(first.save())
  }finally{first.free()}
  assert.equal(s.clock.segment,'movement')
  // Stage the assault result in their starting hex. No stock or position edits.
  const aa='unit:it:tobruk-light-aa-bn',foot='unit:it:xxxi-libyan-coast-def-bn'
  const hq='unit:it:31st-gaf-s-di-c-hq',child='unit:it:i-31-gaf-s-di-c-bn'
  const pieces=[aa,foot,hq,child]
  for(const id of pieces)assert.equal(s.pieces[id].location.hex,'C4807')
  assert.equal(s.pieces[child].attached_to,hq)
  s.clock.segment='close-assault'
  s.pending={'forced-retreat':{side:'axis',pieces,hexes:1,from:['C4807'],reason:'assault-result',raw:10,read:0,overrun:false}}
  for(const [ids,dest,points] of [[[aa],'C4707',8],[[foot],'C4707',0],[[hq],'C4707',0],[[hq,child],'C4708',0]]){
    const q=Game.load(JSON.stringify(s))
    try{
      take(q,ids,dest,points)
      assert.deepEqual(waiting(q),pieces.filter(id=>!ids.includes(id)))
    }finally{q.free()}
  }
})
