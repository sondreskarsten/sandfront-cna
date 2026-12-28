// Runs the shipped WebAssembly module directly. No server or network required.
// The fixture adapts the opening in cna-engine/tests/games/graziani-m5.json
// (see land/LICENSE). After the first 80 orders it takes a different course,
// including a paid reaction and an Axis advance into Sidi Barrani.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import init, { Game } from './land/src/pkg/cna_web.js'

const load = file => fs.readFileSync(new URL(file,import.meta.url))
await init({module_or_path:load('./land/src/pkg/cna_web_bg.wasm')})
const script = JSON.parse(load('./land/fixtures/graziani-victory.json').toString('utf8'))
const state = g => JSON.parse(g.view())
const begin = () => Game.newGame(script.scenario,BigInt(script.seed))
const send = (g,side,order) => JSON.parse(g.apply(side,JSON.stringify(order)))
const preview = (g,side,order) => JSON.parse(g.preview(side,JSON.stringify(order)))
const range = (g,side,pieces,purpose) => JSON.parse(g.reachable(side,JSON.stringify(pieces),purpose)).ok

function legal(g,index) {
  const {player,order} = script.orders[index]
  const {ok,illegal} = send(g,player,order)
  assert.ok(Array.isArray(ok),'Order '+(index+1)+' refused '+JSON.stringify(illegal))
  return ok
}
function reject(g,side,order,rule) {
  const before = g.save()
  const refusal = preview(g,side,order)
  assert.equal(refusal.illegal?.case,rule)
  assert.deepEqual(send(g,side,order),refusal)
  assert.ok(g.save()===before,'Rejected order altered state or RNG')
}
function resume(g) {
  const original = g.save()
  const reloaded = Game.load(original)
  assert.ok(reloaded.save()===original,'Save did not round-trip byte-for-byte')
  assert.ok(reloaded.view()===g.view(),'Restored position differs')
  return reloaded
}

test('All nine land scenarios initialize, with every shipped default switch on and saves retrievable',()=>{
  const expected = {
    'grazianis-offensive':[1,1,323], 'italian-campaign':[1,1,323], 'campaign-game':[1,1,323],
    'rommels-arrival':[26,3,245], 'short-campaign-game':[26,3,245], 'desert-fox-campaign':[26,3,245],
    'operation-crusader':[57,3,380], 'the-last-chance':[102,1,537], 'the-long-retreat':[102,1,537]
  }
  const slugs = JSON.parse(Game.scenarios()).map(s=>s.slug)
  assert.deepEqual(slugs.sort(),Object.keys(expected).sort())
  assert.equal(script.rules_commit,Game.rulesCommit())
  assert.equal(Object.keys(script.modules).length,39)
  assert.ok(Object.values(script.modules).every(value=>value===true))
  // The 596-order fixture predates the optional divisional transfers.
  // Keep its exact switch set and require the new default in every opening.
  assert.equal(Object.hasOwn(script.modules,'dated_division_assignments'),false)
  const defaults={...script.modules,dated_division_assignments:true}
  for(const slug of slugs) {
    const g = Game.newGame(slug,7n)
    try {
      const v = state(g)
      assert.equal(v.scenario,slug)
      assert.equal(v.over,null)
      assert.equal(v.to_act,'axis')
      assert.ok(v.pending['set-up'])
      assert.deepEqual([v.clock.game_turn,v.clock.stage,Object.keys(v.pieces).length],expected[slug],slug)
      assert.deepEqual(v.modules,defaults)
      assert.deepEqual(JSON.parse(g.save()).modules,defaults)
      assert.deepEqual(v.ruleset,script.ruleset)
      resume(g).free()
    } finally {g.free()}
  }
})

test('Setup enforces placement areas, side to act, schema and data revision',()=>{
  const g = begin()
  try {
    const {piece,hex}=script.orders[0].order.place
    const choices=JSON.parse(g.placements(piece))
    assert.ok(choices.includes(hex))
    assert.ok(!choices.includes('E3613'))
    reject(g,'cw',script.orders[0].order,'5.2')
    reject(g,'axis',{place:{piece,hex:'E3613'}},'59.2')
    const pristine=g.save()
    assert.throws(()=>g.apply('axis','{'))
    assert.throws(()=>g.apply('axis','{"made-up-order":{}}'))
    assert.throws(()=>Game.load('not JSON'))
    assert.throws(()=>Game.load(JSON.stringify({...JSON.parse(pristine),rules_commit:'other'})),/vendor\/cna/)
    assert.ok(g.save()===pristine)
  } finally {g.free()}
})

test('Sollum movement preview, unaffordable reaction, escarpment and two-sided sealed fire',()=>{
  let g=begin()
  try {
    for(let i=0;i<64;i++) legal(g,i)
    const before=g.save()
    const advance=script.orders[64].order
    const stack=advance.move.pieces
    const destination=range(g,'axis',stack,'move').find(x=>x.hex==='C4021')
    assert.deepEqual([destination.cp,destination.dp,destination.fuel],[1,0,1])
    assert.deepEqual(destination.path,advance.move.path)
    const forecast=preview(g,'axis',advance)
    assert.ok(g.save()===before)
    const move=legal(g,64)
    assert.deepEqual(move,forecast.ok)
    assert.equal(move[0].moved.to,'C4021')
    assert.equal(state(g).to_act,'cw')
    const reacting=['unit:cw:4-rha']
    assert.ok(state(g).pending.reaction.eligible.includes(reacting[0]))
    const reaction=range(g,'cw',reacting,'react')
    assert.ok(reaction.some(x=>x.hex==='C3923'&&x.fuel===1))
    assert.ok(!reaction.some(x=>['C3921','C4022','C4121','C4122'].includes(x.hex)))
    reject(g,'cw',{react:{pieces:reacting,path:['C3923']}},'32.22')
    legal(g,65)
    reject(g,'axis',{move:{pieces:stack,path:['C3921'],assault:false}},'8.4x')
    legal(g,66)
    legal(g,67)
    for(const [index,step,event] of [[68,'gun-positions','gun-positions-set'],[70,'barrage','barrage-plotted'],[73,'assign-forces','forces-assigned']]) {
      const choices=JSON.parse(g.sealedOptions('axis')).ok[step]
      assert.ok(choices)
      if(step==='barrage') {
        const {piece,target}=script.orders[index].order.barrage.fires[0]
        assert.ok(choices.firers.find(f=>f.piece===piece).targets.includes(target))
        assert.match(target,/^blind:C3922:/)
      }
      assert.deepEqual(legal(g,index),[{sealed:{side:'axis',step}}])
      assert.deepEqual(state(g).pending,{sealed:{step,waiting:['cw']}})
      assert.equal(JSON.parse(g.sealedOptions('axis')).illegal.case,'5.2')
      assert.ok(JSON.parse(g.sealedOptions('cw')).ok[step])
      const restored=resume(g)
      const revealed=legal(g,index+1)
      assert.deepEqual(legal(restored,index+1),revealed)
      assert.ok(restored.save()===g.save())
      g.free()
      g=restored
      assert.deepEqual(revealed.filter(e=>e[event]).map(e=>e[event].side),['axis','cw'])
      if(step==='barrage') {
        assert.equal(revealed.find(e=>e.barrage).barrage.reading,16)
        assert.equal(revealed.find(e=>e['ammunition-spent'])['ammunition-spent'].ammo,4)
        legal(g,72)
      }
    }
    const resolution=legal(g,75)
    assert.equal(resolution.filter(e=>e['ammunition-short']).length,2)
    assert.equal(resolution.find(e=>e.surrendered).surrendered.pieces.length,4)
    assert.equal(resolution.find(e=>e['prisoners-taken'])['prisoners-taken'].points,12)
    assert.equal(resolution.find(e=>e['equipment-captured'])['equipment-captured'].points,12)
  } finally {g.free()}
})

test('Graziani’s Offensive runs from an unmodified new game to a verified Axis tactical victory',()=>{
  const g=begin()
  try {
    assert.equal(script.orders.length,596)
    const events=[]
    for(let i=0;i<script.orders.length;i++) {
      const order=script.orders[i].order
      if(order.react) {
        assert.deepEqual(state(g).pending.reaction.eligible,order.react.pieces)
        assert.equal(state(g).to_act,'cw')
        assert.ok(range(g,'cw',order.react.pieces,'react').some(r=>r.hex==='D3901'&&r.fuel===1))
      }
      const current=legal(g,i)
      if(order.react) {
        assert.equal(current.find(e=>e['fuel-spent'])['fuel-spent'].from,'supply:cw:6')
        assert.equal(state(g).pieces['unit:cw:31-fld'].location.hex,'D3901')
      }
      if(order.detach) {
        const detached={move:{pieces:[order.detach.piece],path:['C4130'],assault:false}}
        assert.equal(JSON.parse(g.preview('axis',JSON.stringify(detached))).illegal,undefined)
      }
      events.push(...current)
    }
    const final=state(g)
    assert.equal(final.to_act,null)
    assert.equal(final.pending,null)
    assert.deepEqual([final.clock.game_turn,final.clock.stage],[7,1])
    assert.equal(final.over.axis,'tactical')
    assert.equal(final.over.cw,null)
    assert.deepEqual(final.over.unchecked,[])
    const met=final.over.checked.filter(c=>c.met)
    assert.ok(met.every(c=>c.side==='axis'&&c.level==='tactical'&&!c.unsupplied.length))
    assert.deepEqual(met.map(c=>c.objective).sort(),['fort-maddalena','giarabub','sidi-barrani','sollum'])
    assert.equal(final.pieces['unit:it:vi-libyan-bn'].location.hex,'C4131')
    assert.ok(events.some(e=>e.captured?.piece==='supply:cw:6'&&e.captured.hex==='C4131'))
    assert.ok(events.some(e=>e['move-interrupted']?.before==='C3821'))
    assert.equal(events.filter(e=>e['initiative-declared']).length,18)
    assert.equal(events.filter(e=>e['weather-set']).length,18)
    assert.equal(events.filter(e=>e['game-over']).length,1)
    assert.deepEqual(events.at(-1)['game-over'].report,final.over)
    assert.deepEqual(JSON.parse(g.save()).log,script.orders)
    resume(g).free()
    reject(g,'cw','pass','60.22')
  } finally {g.free()}
})
