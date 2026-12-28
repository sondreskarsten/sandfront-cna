// Node 24. Set RESERVE_SAVES to a directory for a desktop-ready position.
// All four branches start from the same actual opening. No save edits.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {Game,LandOrders} from '../land-runtime.mjs'
import {phaseExits} from '../land/src/assault-orders.ts'
import {issue,roundTrip,view} from './video-tools.mjs'

const unit='unit:cw:1-krrc'
const pieces=[unit]
const release={'release-reserve':{pieces}}
function refuse(g,order,rule){
  const before=g.save()
  for(const method of ['preview','apply']){
    assert.equal(JSON.parse(g[method]('cw',JSON.stringify(order))).illegal?.case,rule)
    assert.ok(before===g.save(),'a rejected order changed the position')
  }
}

function opening(g){
  LandOrders.deploy(g)
  for(let i=0;i<60;i++){
    const v=view(g), {phase,segment}=v.clock
    if(v.support)issue(g,v.to_act,{campaign:'end'})
    else if(v.pending?.['forced-retreat'])issue(g,v.to_act,'pass')
    else if(v.pending || segment==='close-assault' && v.assaults_to_resolve.length)
      issue(g,v.to_act,LandOrders.candidates(g,v)[0].order)
    else if(phase==='initiative-declaration')issue(g,'axis',{'declare-initiative':{player_a:'cw'}})
    else if(phase==='reserve-designation'){
      const designate={'designate-reserve':{pieces}}
      refuse(g,{'designate-reserve':{pieces:[]}},'18.1x')
      assert.deepEqual(issue(g,'cw',designate),[{'reserve-designated':{pieces}}])
      refuse(g,designate,'18.1x')
      refuse(g,release,'18.2x')
      issue(g,'cw','pass')
    }else if(segment==='reserve-release')return v
    else issue(g,v.to_act,segment==='movement'?'end-segment':'pass')
  }
  assert.fail('No first reserve release')
}

test('§18 | release 1 KRRC or retain it, then move again or finish movement and combat',t=>{
  const game=Game.combinedWithReadings('grazianis-offensive',7n,true,{})
  t.after(()=>game.free())
  const v=opening(game)
  assert.deepEqual([v.to_act,v.clock.game_turn,v.clock.stage,v.clock.half],['cw',1,1,'A'])
  assert.deepEqual(Object.values(v.pieces).filter(p=>p.side==='cw' && p.reserve).map(p=>p.id),pieces)
  assert.deepEqual([v.pieces[unit].location.hex,v.pieces[unit].reserve],['C3922','I'])
  const exits=phaseExits(v)
  assert.ok(exits.end && exits.pass)
  refuse(game,{'release-reserve':{pieces:[unit,'unit:cw:4-rha']}},'18.2x')
  roundTrip(game)
  const saved=game.save()
  const dir=process.env.RESERVE_SAVES
  if(dir){
    mkdirSync(dir,{recursive:true})
    writeFileSync(join(dir,'real-reserve38.json'),saved,{flag:'wx'})
  }

  for(const released of [false,true])for(const exit of ['pass','end-segment']){
    const g=Game.load(saved)
    try {
      if(released){
        assert.deepEqual(issue(g,'cw',release),[{'reserve-released':{from:'I',pieces}}])
        assert.equal(view(g).clock.segment,'reserve-release')
        assert.equal(view(g).pieces[unit].released,'I')
        refuse(g,release,'18.2x')
      }
      const events=issue(g,'cw',exit)
      const next=view(g)
      assert.equal(next.pieces[unit].reserve,released?undefined:'II')
      assert.deepEqual(events.flatMap(e=>e['reserve-flipped']?.pieces??[]),released?[]:pieces)
      if(exit==='pass'){
        assert.deepEqual([next.to_act,next.clock.phase,next.support.phase],['cw','truck-convoy','convoy'])
      }else{
        assert.equal(next.clock.segment,'movement')
        assert.ok(next.pending?.['declare-zoc'])
        issue(g,'axis',LandOrders.candidates(g,next).find(o=>o.id==='exert').order)
        assert.equal(view(g).to_act,'cw')
        const routes=JSON.parse(g.reachable('cw',JSON.stringify(pieces),'move'))
        if(released){
          const {path}=routes.ok.find(r=>r.hex==='C3821')
          issue(g,'cw',{move:{pieces,path}})
          assert.equal(view(g).pieces[unit].location.hex,'C3821')
        }else assert.equal(routes.illegal?.case,'18.2x')
      }
      roundTrip(g)
    } finally { g.free() }
  }
})
