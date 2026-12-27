// Real decisions, using the walkthrough and a fixed Combined battle.
// The optional directory receives disposable inputs for the browser test.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {Game,LandOrders} from '../land-runtime.mjs'
import {readField} from './field-state.js'

const load=name=>JSON.parse(readFileSync(new URL(name,import.meta.url)))
const read=g=>JSON.parse(g.view())
function issue(g,player,order){
  const result=JSON.parse(g.apply(player,JSON.stringify(order)))
  assert.ok(result.ok,JSON.stringify({order,illegal:result.illegal}))
  return result.ok
}
const observed=new Set()
function inspect(g,kind,hexes,file=kind){
  const before=g.save(),v=read(g),state=readField(v)
  assert.equal(state.decision?.kind??null,kind,file)
  if(hexes)assert.deepEqual(state.pending.map(m=>m.hex),hexes,file)
  assert.equal(g.save(),before,'Reading the field cannot issue orders')
  const reopen=Game.load(before)
  try{
    const after=readField(read(reopen))
    assert.deepEqual(after.pending,state.pending)
    assert.deepEqual(after.decision,state.decision)
  }finally{reopen.free()}
  const out=process.env.SANDFRONT_FIELD_SAVES
  if(out)writeFileSync(join(out,file+'.json'),before)
  observed.add(file)
  return state
}
const s=load('../land/fixtures/graziani-victory.json')
const land=Game.newGame(s.scenario,BigInt(s.seed))
try{
  for(let i=0;i<=177;i++){
    const {player,order}=s.orders[i]
    if(i===0)inspect(land,'set-up',[])
    if(i===59)inspect(land,'fleet-strike',[])
    // The actual ships name a port, without a specific hex.
    if(i===60)inspect(land,'harbour-damage',[])
    if(i===65)inspect(land,'reaction',['C3922'])
    if(i===68)inspect(land,'sealed',[])
    if(i===72)inspect(land,'retreat-before-assault',[])
    if(i===75)inspect(land,'assault',['C3922'])
    if(i===79||i===80){
      const hex=i===79?'C4021':'C4120'
      const state=inspect(land,null,[],i===79?'escort':'marched')
      assert.equal(state.hexes.get(hex).prisoners,12)
      assert.equal(state.hexes.get(hex).guards,3)
    }
    if(i===101)inspect(land,'declare-zoc',['C3721'])
    if(i===95||i===177){
      const [piece,target,kind]=i===95?['unit:cw:11-hus','C3019','patrol-report']:['unit:it:aresca-1st-regt-hq','C3721','patrol-loss']
      const options=inspect(land,'patrol',null,'sources-'+i)
      assert.ok(options.pending.some(m=>m.hex===read(land).pieces[piece].location.hex))
      const fork=land.fork()
      try{
        issue(fork,player,{patrol:{sources:[[piece,1]],target}})
        const state=inspect(fork,kind,[target])
        assert.notEqual(state.side,player,'The owner of the target answers the patrol')
        assert.equal(readField({...read(fork),to_act:player}).decision,null)
        assert.deepEqual(readField(null).pending,[])
      }finally{fork.free()}
    }
    issue(land,player,order)
  }
}finally{land.free()}

// Seed 23 forces a Commonwealth retreat from C3922. The 19 entries in
// "from" are the attackers in two neighbouring hexes, not destinations.
const battle=Game.combinedGame(s.scenario,23n)
try{
  LandOrders.deploy(battle)
  for(const [i,order] of load('./test-field-battle.json').entries()){
    const view=read(battle)
    if(i===43)inspect(battle,'losses',['C3922'])
    if(i===45){
      const state=inspect(battle,'forced-retreat',['C3922'])
      assert.deepEqual([...new Set(view.pending['forced-retreat'].from)],['C3921','C4021'])
      assert.equal(state.pending[0].label,'Retreat 1')
      assert.match(state.decision.cost,/10%/)
      assert.equal(state.hexes.get('C3921')?.prisoners??0,0,'Other captor remains private')
      const original=battle.save()
      // Controlled variants of this recorded position. Only the reason
      // and the required distance change. Travel DP excludes the fixed
      // §10.36 penalty, which is absent for a terrain retreat (§15.34).
      for(const distance of [1,3]){
        const save=JSON.parse(original)
        Object.assign(save.pending['forced-retreat'],{reason:'must-attack',hexes:distance})
        const controlled=Game.load(JSON.stringify(save))
        try{
          const ids=read(controlled).pending['forced-retreat'].pieces
          const options=JSON.parse(controlled.reachable(state.side,JSON.stringify(ids),'forced-retreat')).ok
          const path=['C3822','C3823','C3824'].slice(0,distance)
          const route=options.find(r=>r.hex===path.at(-1))
          assert.deepEqual(route.path,path)
          assert.deepEqual([route.cp,route.dp,route.fuel],[distance,0,11])
          const cmd={retreat:{path}}
          const preview=JSON.parse(controlled.preview(state.side,JSON.stringify(cmd))).ok
          const paid=issue(controlled,state.side,cmd)
          const penalty=events=>events.flatMap(e=>e.disorganised?[[e.disorganised.piece,e.disorganised.dp]]:[])
          assert.deepEqual(penalty(preview),distance===1?[]:ids.map(id=>[id,3]))
          assert.deepEqual(penalty(paid),penalty(preview))
        }finally{controlled.free()}
      }
      const order=view.pending['forced-retreat']
      const options=JSON.parse(battle.reachable(state.side,JSON.stringify(order.pieces),'forced-retreat')).ok
      // The corrected terrain and crossings in #55 open five more destinations.
      // Two more are full and take nobody (9.35).
      const hexes=options.map(r=>r.hex).sort()
      // The Axis ground crew formerly placed at Sidi Omar blocked one
      // more destination. Check the long approach and the order itself.
      assert.equal(hexes.length,466)
      const sidi=options.find(r=>r.hex==='C3618')
      assert.deepEqual([sidi.cp,sidi.dp,sidi.fuel,sidi.ends_in_zoc],[27,20,66,true])
      const toStrip=battle.fork()
      try{
        const events=issue(toStrip,state.side,{retreat:{path:sidi.path}})
        assert.equal(events.filter(e=>e.moved).at(-1).moved.to,'C3618')
        assert.ok(events.some(e=>e.campaign==='Forced retreat · 66 fuel at C3922'))
      }finally{toStrip.free()}
      assert.equal(new Set(hexes).size,hexes.length)
      if(process.env.SANDFRONT_FIELD_SAVES)
        writeFileSync(join(process.env.SANDFRONT_FIELD_SAVES,'retreat-hexes.json'),JSON.stringify(hexes))
      assert.equal(options.filter(r=>!r.dp&&!r.short&&!r.ends_in_zoc&&!r.may_be_interrupted).length,15)
      const stand=JSON.parse(battle.preview(state.side,'"pass"'))
      assert.equal(stand.ok.find(e=>e['losses-due'])['losses-due'].points,3)
      for(const [hex,cp] of [['C3822',1],['C3926',5]]){
        const route=options.find(r=>r.hex===hex),trial=battle.fork()
        try{
          const events=issue(trial,state.side,{retreat:{path:route.path}})
          const steps=events.filter(e=>e.moved)
          assert.equal(steps.at(-1).moved.to,hex)
          assert.equal(steps.reduce((n,e)=>n+e.moved.cost,0),route.cp)
          assert.equal(route.cp,cp)
          assert.deepEqual([route.fuel,route.dp,route.short],[11,0,0])
          assert.ok(events.some(e=>e.campaign==='Forced retreat · 11 fuel at C3922'))
          assert.equal(read(trial).to_act,'axis')
        }finally{trial.free()}
      }
      assert.equal(battle.save(),original,'Price checks and alternate routes leave the standing decision untouched')
      const fork=battle.fork()
      try{
        issue(fork,state.side,'pass')
        const loss=inspect(fork,'losses',['C3922'],'stand')
        assert.match(loss.decision.label,/absorb 3/)
        const {usual,options:offers}=read(fork).pending.losses.ask
        assert.equal(usual.reduce((n,o)=>n+o.points,0),2)
        assert.equal(usual.reduce((n,o)=>n+o.points*o.rate,0),4)
        const exact=fork.fork()
        try{
          const losses=[offers[0],offers.at(-1)].map(o=>({...o,points:1}))
          assert.equal(losses[0].rate+losses[1].rate,3)
          issue(exact,loss.side,{'take-losses':{losses}})
          assert.equal(readField(read(exact)).decision,null)
        }finally{exact.free()}
        issue(fork,loss.side,{'take-losses':{losses:usual}})
        assert.equal(readField(read(fork)).decision,null)
      }finally{fork.free()}
    }
    issue(battle,view.to_act,order)
  }
  assert.ok(observed.has('stand'))
  assert.ok(!readField(read(battle)).pending.some(m=>m.kind==='forced-retreat'))
}finally{battle.free()}
console.log('Played and reopened',observed.size,'positions including all 11 interrupt kinds')
