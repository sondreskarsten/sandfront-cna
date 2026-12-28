// §32.24. Real Land orders or explicitly marked stock controls.
// Optional SANDFRONT_TEST_PRE_FUEL_PKG checks actual pre-change saves.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import '../land-orders.js'
const {LandOrders}=globalThis

async function land(folder){
  const pkg=folder?pathToFileURL(resolve(folder)+'/'):new URL('../land/src/pkg/',import.meta.url)
  const {default:init,Game}=await import(new URL('cna_web.js',pkg))
  await init({module_or_path:await readFile(new URL('cna_web_bg.wasm',pkg))})
  return Game
}
const Game=await land(process.env.SANDFRONT_TEST_LAND_PKG)
const slug='grazianis-offensive',origin='C4218',axis='axis'
const id='supply:axis:16',donor='supply:axis:17',dummy='supply:axis:dummy-1'
const view=g=>JSON.parse(g.view())
const held=(g,p=id)=>view(g).pieces[p].load.fuel
function apply(g,order){
  const side=view(g).to_act
  const response=JSON.parse(g.apply(side,JSON.stringify(order)))
  assert.ok(response.ok,JSON.stringify({side,order,illegal:response.illegal}))
  return response.ok
}
function move(what=id,to='C4217',from){
  return {move:{pieces:[what],path:[to],fuel_from:from}}
}
function denied(g,order){
  const before=g.save()
  for(const key of ['preview','apply']){
    const answer=JSON.parse(g[key](axis,JSON.stringify(order)))
    assert.equal(answer.illegal?.case,'32.24',JSON.stringify(answer))
    assert.ok(g.save()===before)
  }
}
function toConvoy(g){
  for(let i=0;i<80;i++){
    const v=view(g)
    if(v.clock.phase==='truck-convoy'){
      assert.equal(v.to_act,axis)
      return
    }
    const issue=o=>JSON.parse(g.apply(v.to_act,JSON.stringify(o)))
    const order=v.pending?.sealed?LandOrders.candidates(g,v).at(-1).order:
      v.pending?.['declare-zoc']?{'declare-zoc':{exerting:[]}}:
        v.clock.phase==='initiative-declaration'?{'declare-initiative':{player_a:axis}}:'pass'
    const out=issue(order)
    if(out.illegal)apply(g,'end-segment')
  }
  assert.fail('no truck convoy phase')
}
function deployed(Type,method,what=id,pair=false){
  const g=Type[method](slug,53n)
  try{
    apply(g,{place:{piece:what,hex:origin}})
    const attached=method==='landWithAttachedTrucks'
    if(what===id)apply(g,{'place-starting-trucks':{pool:2,hex:origin,
      trucks:attached?{light:1,medium:0,heavy:0}:{light:0,medium:pair?60:30,heavy:0}}})
    LandOrders.deploy(g)
    apply(g,{'declare-initiative':{player_a:axis}})
    if(attached)apply(g,{'release-attached-trucks':{
      piece:'unit:it:1st-ccnn-div-hq',convoy:1,trucks:{light:0,medium:25,heavy:5}}})
    if(what===id)apply(g,{'transfer-supply-transport':{piece:what,convoy:1,points:30}})
    else apply(g,{'attach-motorisation':{piece:what}})
    if(pair)apply(g,{'transfer-supply-transport':{piece:donor,convoy:1,points:30}})
    toConvoy(g)
    return g
  }catch(e){g.free();throw e}
}

test('versioned constructors scope the §32.24 rule to fresh Land',()=>{
  for(const {slug:name} of JSON.parse(Game.scenarios())){
    const g=Game.landWithSupplyFuel(name,53n),previous=Game.newGame(name,53n)
    try{
      const modern=JSON.parse(g.save()),old=JSON.parse(previous.save())
      assert.equal(modern.modules.supply_move_fuel,true)
      delete modern.modules.supply_move_fuel
      assert.deepEqual(modern,old)
    }finally{g.free();previous.free()}
  }
})

for(const method of ['landWithAttachedTrucks','landWithSupplyFuel'])test(method+' debits one local point and preserves the logged payer',t=>{
  const initial=deployed(Game,method)
  t.after(()=>initial.free())
  const providers=JSON.parse(initial.fuelSources(axis,JSON.stringify([id])))
  assert.ok(providers.includes(id)&&providers.includes(donor))
  assert.ok(providers.every(q=>view(initial).pieces[q].location.hex===origin))
  denied(initial,move(id,'C4217','supply:axis:1'))
  for(const payer of [undefined,id,donor]){
    const g=initial.fork()
    try{
      const order=move(id,'C4217',payer)
      const start=g.save()
      const preview=JSON.parse(g.preview(axis,JSON.stringify(order)))
      assert.ok(start===g.save())
      const paid=apply(g,order)
      assert.deepEqual(preview.ok,paid)
      assert.deepEqual(paid.filter(e=>e['fuel-spent']),[{'fuel-spent':{piece:id,from:payer??id,fuel:1}}])
      assert.equal(held(g),payer===donor?50:49)
      assert.equal(held(g,donor),payer===donor?49:50)
      const copy=Game.load(g.save())
      try{
        assert.ok(copy.save()===g.save())
        const next=apply(copy,move(id,'C4216'))
        assert.ok(!next.some(e=>e['fuel-spent']))
        assert.equal(held(copy),held(g))
        if(method==='landWithAttachedTrucks' && payer===undefined){
          apply(copy,'pass')
          toConvoy(copy)
          assert.equal(view(copy).clock.stage,2)
          apply(copy,move())
          assert.equal(held(copy),48)
        }
        const replay=Game[method](slug,53n)
        try{
          for(const {player,order} of JSON.parse(copy.save()).log){
            const out=JSON.parse(replay.apply(player,JSON.stringify(order)))
            assert.ok(out.ok,JSON.stringify(out))
          }
          assert.ok(replay.save()===copy.save(),'replay diverged')
        }finally{replay.free()}
      }finally{copy.free()}
    }finally{g.free()}
  }
})

test('A dummy travels with six points and no fuel',t=>{
  const g=deployed(Game,'landWithSupplyFuel',dummy)
  t.after(()=>g.free())
  assert.equal(view(g).pieces[dummy].motorised,6)
  assert.deepEqual(JSON.parse(g.fuelSources(axis,JSON.stringify([dummy]))),[])
  const events=apply(g,move(dummy))
  assert.ok(!events.some(e=>e['fuel-spent']))
  assert.equal(view(g).pieces[dummy].location.hex,'C4217')
})

test('controlled stock only, a nearby supply cannot pay from another hex',t=>{
  const g=deployed(Game,'landWithSupplyFuel')
  t.after(()=>g.free())
  function staged(units,ammo=40){
    const s=JSON.parse(g.save())
    for(const p of Object.values(s.pieces)){
      if(p.side===axis&&p.kind==='supply-unit'&&p.location.hex===origin)p.load.fuel=units[p.id]??0
    }
    s.pieces[id].load.ammo=ammo
    const trial=Game.load(JSON.stringify(s))
    t.after(()=>trial.free())
    return trial
  }
  const dry=staged({})
  denied(dry,move())
  const available=staged({[donor]:2})
  const paid=apply(available,move())
  assert.ok(paid.some(e=>e['fuel-spent']?.from===donor))
  assert.equal(held(available),0)
  assert.equal(held(available,donor),1)
  const empty=staged({[id]:1},0)
  const points=view(empty).motorisation.axis[origin]
  const events=apply(empty,move())
  assert.ok(events.some(e=>e['supply-unit-spent']?.piece===id))
  assert.ok(!events.some(e=>e.moved))
  assert.equal(view(empty).motorisation.axis[origin],points+30)
})

test('recorded games retain their original supply movement',async t=>{
  const previous=process.env.SANDFRONT_TEST_PRE_FUEL_PKG
  const Type=previous?await land(previous):Game
  for(const method of previous?['landWithAttachedTrucks','newGame']:['newGame']){
    const old=deployed(Type,method)
    t.after(()=>old.free())
    const g=Game.load(old.save())
    t.after(()=>g.free())
    assert.equal(view(g).modules.supply_move_fuel,undefined)
    apply(old,move())
    apply(g,move())
    assert.equal(held(g),50)
    assert.ok(g.save()===old.save())
  }
})

test('two supply movers reserve scarce local stock before any debit',t=>{
  const g=deployed(Game,'landWithSupplyFuel',id,true)
  t.after(()=>g.free())
  const state=JSON.parse(g.save())
  for(const p of Object.values(state.pieces)){
    if(p.side===axis&&p.kind==='supply-unit'&&p.location.hex===origin)
      p.load.fuel=[id,donor].includes(p.id)?1:0
  }
  const trial=Game.load(JSON.stringify(state))
  t.after(()=>trial.free())
  const order={move:{pieces:[id,donor],path:['C4217']}}
  denied(trial,{move:{...order.move,fuel_from:id}})
  const paid=apply(trial,order).filter(e=>e['fuel-spent']).map(e=>e['fuel-spent'])
  assert.deepEqual(paid.map(p=>p.from).sort(),[id,donor])
  assert.deepEqual(paid.map(p=>p.fuel),[1,1])
  assert.equal(held(trial)+held(trial,donor),0)
})
