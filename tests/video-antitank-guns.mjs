import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {campaign,issue,reopen,roundTrip,view} from './video-tools.mjs'

// These two examples isolate augmentation. Supply training, passage of
// turns and delivery are controlled inputs. The engine validates the paid
// ledger on load, determines eligibility and issues the actual gun orders.
const gunners='unit:de:33-pzjg-bn'
const officer='unit:de:155-schutzen-regt-hq'
const commonwealth=['unit:cw:1-cih','unit:cw:1-6-rajrf']
function setTurn(s,turn){
  // R-072 ties the naval rail window to the current turn and stage.
  // Shift the opening queue with the clock. Crusader production starts
  // two turns before its first operational decisions.
  const rail=s.sandfront.queue.filter(w=>w.phase==='axis-rail')
  assert.deepEqual(rail.map(w=>[w.side,w.turn,w.stage]),[['axis',s.clock.game_turn,s.clock.stage]])
  const delta=turn-s.clock.game_turn
  for(const window of s.sandfront.queue)window.turn+=delta
  s.clock.game_turn=turn
}
function plan(g,side,turn){
  for(let i=0;i<18;i++){
    const v=view(g)
    if(v.clock.phase==='organisation'){
      assert.equal(v.clock.game_turn,turn)
      return v
    }
    const order=v.support?{campaign:'end'}:{'declare-initiative':{player_a:side}}
    issue(g,v.to_act,order)
  }
  assert.fail('organisation did not open')
}
function choices(g,id,unit){
  const prefix='guns-'+id+'-'+unit+'-'
  return view(g).support.commands.filter(c=>c.id.startsWith(prefix)).map(c=>Number(c.id.slice(prefix.length)))
}
function give(g,side,id,unit,weapon,n){
  const events=issue(g,side,{campaign:'guns-'+id+'-'+unit+'-'+n})
  const ev=events.find(e=>e.absorbed)
  assert.deepEqual(ev?.absorbed,{piece:unit,weapon,points:n,cp:Math.ceil(n/2)})
}
function stock(g,side,id){
  return g.state.production[side].stocks.filter(x=>x.id===id).reduce((n,x)=>n+x.n,0)
}

test('2:58:43 | from GT75 a 5 cm battery can form on the German infantry headquarters only when the other anti-tank units have enough strength',t=>{
  const base=campaign(t,'operation-crusader',5n)
  const s=JSON.parse(base.save())
  // Crusader ends on GT65. Use its roster on the full campaign calendar.
  s.scenario=s.sandfront.scenario='campaign-game'
  s.sandfront.group=1
  setTurn(s,75)
  const p=s.sandfront.production.axis
  const field=s.pieces[officer].location.hex
  assert.equal(field,'C4408')
  p.orders.de12=Object.fromEntries(Array.from({length:8},(_,i)=>[45+i,1]))
  p.stocks.push({uid:++p.serial,id:'de12',n:8,hex:field,ready:160,recipient:officer})
  const table=JSON.parse(readFileSync(new URL('../vendor/cna/data/tables/unit-characteristics.json',import.meta.url)))
  const held=s.pieces[gunners]
  assert.equal(table.rows.find(r=>r.nation==='de'&&r.id_code===held.id_code).max_toe,8)
  // Remove the three 5 cm guns. Five out of eight falls below §19.82.
  assert.deepEqual(held.weapons,[{weapon:'3.7cm',points:5},{weapon:'5cm',points:3}])
  held.weapons.pop()
  held.toe=5
  const short=reopen(t,JSON.stringify(s))
  plan(short,'axis',75)
  assert.equal(short.board.gun_room[officer],undefined)
  assert.deepEqual(choices(short,'de12',officer),[])
  assert.equal(stock(short,'axis','de12'),8)
  // One more point meets the threshold. Eight in stock, six places on the HQ.
  held.weapons.push({weapon:'5cm',points:1})
  held.toe=6
  setTurn(s,74)
  const early=reopen(t,JSON.stringify(s))
  plan(early,'axis',74)
  assert.equal(early.board.gun_room[officer],undefined)
  assert.deepEqual(choices(early,'de12',officer),[])
  assert.equal(stock(early,'axis','de12'),8)
  setTurn(s,75)
  const g=reopen(t,JSON.stringify(s))
  assert.equal(plan(g,'axis',75).support.phase,'replacement')
  assert.deepEqual(g.board.gun_room[officer],{least:3,most:6})
  assert.equal(g.board.gun_room['unit:de:90-le-div-hq'],undefined)
  assert.deepEqual(choices(g,'de12',officer),[6,3])
  give(g,'axis','de12',officer,'5cm',6)
  const hq=JSON.parse(g.save()).pieces[officer]
  assert.deepEqual([hq.toe,hq.cp_spent,hq.pace],[6,3,'15'])
  assert.deepEqual(hq.weapons,[{weapon:'5cm',points:6}])
  assert.equal(stock(g,'axis','de12'),2)
  assert.equal(g.board.gun_room[officer],undefined)
  roundTrip(g)
})

test('2:58:43 | Commonwealth infantry can add one or two 2-pounder points at GT75 without losing its pace',t=>{
  const base=campaign(t,'campaign-game',5n)
  const s=JSON.parse(base.save())
  const p=s.sandfront.production.cw
  p.orders.cw7={60:4}
  for(const [i,recipient] of commonwealth.entries()){
    const hex=s.pieces[recipient].location.hex
    assert.equal(hex,'D3615')
    p.stocks.push({uid:++p.serial,id:'cw7',n:i===0?3:1,hex,ready:200,recipient})
  }
  setTurn(s,74)
  const early=reopen(t,JSON.stringify(s))
  plan(early,'cw',74)
  for(const id of commonwealth)assert.equal(early.board.gun_room[id],undefined)
  assert.equal(stock(early,'cw','cw7'),4)
  setTurn(s,75)
  const g=reopen(t,JSON.stringify(s))
  plan(g,'cw',75)
  for(let i=0;i<8 && view(g).support?.phase!=='replacement';i++){
    const v=view(g)
    assert.ok(v.support)
    issue(g,v.to_act,{campaign:'end'})
  }
  assert.equal(view(g).support?.phase,'replacement')
  for(const [i,id] of commonwealth.entries()){
    const n=2-i
    const before=JSON.parse(g.save()).pieces[id]
    assert.equal(before.id_code,i===0?'l':'p')
    assert.deepEqual(g.board.gun_room[id],{least:1,most:n})
    assert.deepEqual(choices(g,'cw7',id),i===0?[2,1]:[1])
    give(g,'cw','cw7',id,'2-pounder',n)
    const after=JSON.parse(g.save()).pieces[id]
    assert.equal(after.toe,before.toe+n)
    assert.equal(after.cp_spent,before.cp_spent+1)
    assert.deepEqual(after.weapons,[{weapon:'2-pounder',points:n}])
    assert.equal(after.pace??after.cpa,before.pace??before.cpa)
    assert.equal(g.board.gun_room[id],undefined)
  }
  assert.equal(stock(g,'cw','cw7'),1)
  roundTrip(g)
})
