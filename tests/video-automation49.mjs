// 09:31, 12:34 and 1:05:14. One opening, two side controllers, five kinds
// of work each. These are legal demonstration orders, not a filmed move list.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import {Game,LandBatch,LandOrders,apply,brief} from '../land-runtime.mjs'
import {roundTrip,view} from './video-tools.mjs'

const book=JSON.parse(readFileSync(new URL('../sandfront-rules/sandfront_rules_01-04.json',import.meta.url),'utf8'))
const staff=book.rules.find(r=>r.id==='2.3').params
const teams={
  axis:{assign:'campaign-assign.A36',air:['A36'],fuel:'unit:it:10th-gaf-s-di-c-arty-regt',
    reserve:'unit:it:131st-artiglieri-bn',lead:'unit:it:1st-libyan-infantry-hq',from:'C4020',opponent:'cw'},
  cw:{assign:'campaign-assign.home',air:['C16','C17','C18','C19'],fuel:'unit:cw:2-nz-cv',
    reserve:'unit:cw:1-ches',lead:'unit:cw:1-krrc',from:'C3922',opponent:'axis'},
}

function rejected(g,batch,reason){
  const original=g.save()
  assert.throws(()=>apply(g,batch),reason)
  assert.ok(g.save()===original,'a refused batch changed the position')
}

function commandAndAir(g,v,team){
  const report=g.situation(),b=brief(g)
  assert.equal(b.side,v.to_act)
  assert.equal(report.side,b.side)
  assert.ok(report.pages.ground.length>0)
  for(const row of report.pages.ground)assert.equal(v.pieces[row.id].side,b.side)
  const batch={side:b.side,ply:b.ply,ids:[team.assign]}
  assert.ok(b.legal[team.assign])
  rejected(g,{...batch,side:team.opponent},/Wrong commander/)
  apply(g,batch)
  rejected(g,batch,/Stale order sequence/)
  const after=g.situation()
  assert.equal(after.side,b.side)
  const changed=after.pages.air.filter(row=>report.pages.air.find(r=>r.id===row.id)?.label!==row.label)
  assert.deepEqual(changed.map(r=>r.id).sort(),team.air)
  for(const row of changed)assert.match(row.label,/^0 \/ /)
}

function localSupply(g,v,team){
  const b=brief(g)
  assert.equal(b.recommended,'campaign-auto-logistics')
  const before=g.situation().stocks.fuel
  apply(g,{side:v.to_act,ply:b.ply,ids:[b.recommended]})
  const after=view(g)
  assert.equal(after.to_act,v.to_act)
  assert.ok(g.situation().stocks.fuel<before)
  assert.equal(v.pieces[team.fuel].side,v.to_act)
  assert.ok(after.field.units[team.fuel].fuel>v.field.units[team.fuel].fuel)
}

function contestedMove(g,v,team,menu){
  const id=menu.find(c=>c.order.move?.pieces[0]===team.lead&&c.order.move.path[0]==='C4021')?.id
  assert.ok(id,'expected a legal approach to C4021')
  const side=v.to_act,enemyHex=teams[team.opponent].from
  // This batch must stop before it can decide the opposing side's response.
  rejected(g,{side,ids:[id,'decline']},/Stop before the other side/)
  const events=apply(g,{side,ids:[id]})
  const interrupted=events.find(e=>e['move-interrupted'])?.['move-interrupted']
  assert.equal(interrupted?.at,team.from)
  assert.equal(interrupted.before,'C4021')
  assert.ok(interrupted.pieces.includes(team.lead))
  const response=view(g)
  assert.equal(response.to_act,team.opponent)
  assert.deepEqual(response.pending['declare-zoc'].hexes,[enemyHex])
  roundTrip(g)
  rejected(g,{side:team.opponent,orders:['pass']},/10\.16/)
  const b=brief(g)
  assert.ok(b.legal.exert&&b.legal.decline)
  const answer=apply(g,{side:team.opponent,ply:b.ply,ids:['exert']})
  assert.ok(answer.some(e=>e['zoc-declared']?.hex===enemyHex&&e['zoc-declared'].exerts))
  assert.equal(view(g).to_act,side)
}

function opening(){
  const raw=Game.combinedWithReadings('campaign-game',7n,true,{F118:false,F122:false,F136:false})
  try{
    // Compare the desktop deployment path with its individual accepted orders.
    const deployed=LandBatch.deploy(raw),setup={axis:0,cw:0}
    LandOrders.deploy(raw,undefined,side=>setup[side]++)
    assert.deepEqual(setup,{axis:24,cw:14})
    assert.equal(deployed.count,setup.axis+setup.cw)
    assert.ok(deployed.save===raw.save(),'desktop setup differs from the order sequence')
    return Game.load(deployed.save)
  }finally{raw.free()}
}

test('09:31 | §2.3 shared campaign staff from automatic setup through both opposing ZOC decisions',t=>{
  assert.deepEqual(staff.players_per_side,[4,5])
  assert.deepEqual(staff.players_total,[8,10])
  const g=opening(),done={axis:new Set(),cw:new Set()}
  t.after(()=>g.free())
  for(let i=0;i<100&&!done.cw.has('front_line');i++){
    const v=view(g),side=v.to_act,team=teams[side],jobs=done[side]
    assert.equal(v.clock.game_turn,1)
    assert.equal(v.clock.stage,1)
    const phase=v.support?.phase??(v.pending?null:v.clock.segment??v.clock.phase)
    if(phase==='air-plan'&&!jobs.has('air')){
      commandAndAir(g,v,team)
      jobs.add('commander_in_chief').add('air')
    }else if(phase==='logistics'&&!jobs.has('logistics')){
      localSupply(g,v,team)
      jobs.add('logistics')
    }else{
      const menu=LandOrders.candidates(g,v)
      if(phase==='reserve-designation'&&!jobs.has('rear_area')){
        const order=menu.find(c=>c.order['designate-reserve']?.pieces.includes(team.reserve))
        assert.ok(order)
        apply(g,{side,ids:[order.id]})
        assert.equal(view(g).pieces[team.reserve].reserve,'I')
        jobs.add('rear_area')
      }else if(phase==='movement'&&!jobs.has('front_line')){
        contestedMove(g,v,team,menu)
        jobs.add('front_line')
      }else{
        // Take the first suggestion between examples. End remaining movement
        // and truck opportunities when legal to avoid inventing more moves.
        const finish=['movement','truck-convoy'].includes(phase)
          &&menu.find(c=>['end-segment','pass'].includes(c.order))
        const result=JSON.parse(g.apply(side,JSON.stringify((finish||menu[0]).order)))
        assert.ok(result.ok,JSON.stringify(result.illegal))
      }
    }
  }
  for(const jobs of Object.values(done))assert.deepEqual(jobs,new Set(Object.keys(staff.roles)))
})
