import {grazianiOpening} from './tests/graziani-opening.mjs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,LandOrders,LandBatch,brief} from './land-runtime.mjs'

const hq='unit:it:2nd-libyan-infantry-hq'
const battery='unit:it:1st-libyan-artillery-regt'
const guns='unit:it:1st-libyan-anti-tank-coy'
const read=g=>JSON.parse(g.view())
const play=(g,side,order)=>{
  const answer=JSON.parse(g.apply(side,JSON.stringify(order)))
  assert.ok(answer.ok,JSON.stringify({side,order,illegal:answer.illegal}))
  return answer.ok
}
const own=(t,g)=>{t.after(()=>g.free());return g}
const sealed=(g,key)=>JSON.parse(g.sealedOptions('axis')).ok[key]
const reach=(g,h)=>JSON.parse(g.reachable('axis',JSON.stringify([hq]),'move')).ok.find(r=>r.hex===h)
const move=(g,path)=>play(g,'axis',{move:{pieces:[hq],path}})
function fuel(g){
  const l=g.state.logistics.axis
  // Include captured stores and carrying trucks. Both paths capture the
  // same dump at C4021 and the escort pays its own bill independently.
  return [...Object.values(l.units),...Object.values(l.dumps),...l.trucks]
    .reduce((s,x)=>s+(x.fuel||0)+(x.cargo?.fuel||0),0)
}
function partial(t,source,id,rounds){
  // Use a clone to model a depleted reserve without changing the ongoing
  // playthrough. Keep exactly one legal partial attack in this battery.
  const g=own(t,source.fork()),ledger=structuredClone(g.state.logistics),l=ledger.axis
  for(const row of [...Object.values(l.units),...Object.values(l.dumps),...l.trucks.map(x=>x.cargo)])row.ammo=0
  l.units[id].ammo=rounds
  g.state.logistics=ledger
  g.sync()
  return own(t,Game.load(g.save()))
}
function checkPartial(g,id,key,target,rounds){
  const barrage=key==='barrage'
  const make=points=>barrage?{barrage:{fires:[{piece:id,target,points}]}}:
    {'assign-forces':{assignments:[{piece:id,close_assault:[{target,points}]}]}}
  const save=g.save()
  assert.ok(JSON.parse(g.apply('axis',JSON.stringify(make(2)))).illegal)
  assert.ok(g.save()===save,'Refusing overcommitment must leave both ledgers intact.')
  const choices=LandOrders.candidates(g)
  if(barrage){
    const options=sealed(g,key).firers.find(f=>f.piece===id)
    const contacts=options.targets.filter(t=>t.startsWith('blind:'))
    assert.ok(choices.length<=12)
    assert.equal(new Set(choices.map(x=>x.id)).size,choices.length)
    const offered=choices.flatMap(x=>x.order.barrage?.fires??[]).filter(f=>f.piece===id)
    // In this position every distinct contact class fits, even when
    // Commonwealth armour arrives ahead of the guns in the target list.
    const group=t=>t.split(':').slice(0,3).join(':')
    assert.deepEqual(new Set(offered.filter(f=>f.target.startsWith('blind:')).map(f=>group(f.target))),
      new Set(contacts.map(group)))
    for(const shot of offered){
      assert.ok(options.targets.includes(shot.target))
      assert.equal(shot.points,1)
    }
    assert.ok(choices.every(x=>!x.description.includes('blind:')))
  }
  const proposal=choices.find(x=>{
    const row=barrage?x.order.barrage?.fires.find(f=>f.piece===id):
      x.order[key]?.assignments.find(f=>f.piece===id)?.close_assault?.[0]
    return row?.target===target&&row.points===1
  })
  assert.ok(proposal,'A one-point attack on '+target+' must be playable by the model.')
  const b=brief(g)
  assert.ok(Object.hasOwn(b.legal,proposal.id))
  const [command]=LandBatch.validate(g,{ids:[proposal.id],side:'axis',ply:b.ply})
  assert.ok(g.save()===save,'Previewing the model reply must leave ammunition untouched.')
  assert.equal(g.state.logistics.axis.units[id].ammo,rounds)
  const events=play(g,'axis',command.order)
  assert.ok(events.some(x=>x.sealed?.step===key),'First orders must remain sealed.')
  assert.ok(!events.some(e=>e.campaign?.includes('ammunition for')))
  assert.equal(g.state.logistics.axis.units[id].ammo,0)
}

test('Combined Graziani quotes and charges fuel and ammunition consistently',async t=>{
  const g=own(t,Game.combinedGame('grazianis-offensive',18n))
  const opening=grazianiOpening(18)
  LandOrders.deploy(g)
  const visited=new Set()
  for(let n=0;n<110&&visited.size<3;n++){
    const v=read(g),key=v.pending?.sealed?.step
    if(v.over)break
    if(v.to_act==='axis'&&!v.support){
      if(!visited.has('move')&&!v.pending&&v.clock.segment==='movement'&&v.pieces[hq]?.location.hex==='C3920'){
        visited.add('move')
        await t.test('§49.13 one three-CP march and the same march in two clicks pay the same fuel',t=>{
          // Halfaya Pass first declares no zone on C4021 (§10.16).
          const base=own(t,g.fork())
          play(base,'axis',{move:{pieces:['unit:it:1st-libyan-infantry-hq'],path:['C4021']}})
          play(base,'cw',{'declare-zoc':{exerting:[]}})
          const direct=own(t,base.fork()),split=own(t,base.fork())
          const one=reach(split,'C4020'),two=reach(direct,'C4021')
          assert.deepEqual(two.path,['C4020','C4021'])
          // The 1st Libyan Division fills the road in C4020 (§9.33).
          assert.equal(one.cp,2)
          assert.equal(two.cp,3)
          assert.equal(two.fuel,23)
          assert.equal(one.fuel,two.fuel)
          move(direct,two.path)
          move(split,one.path)
          const restored=own(t,Game.load(split.save()))
          for(const half of [split,restored]){
            const tail=reach(half,'C4021')
            assert.equal(tail.cp,1)
            assert.equal(tail.fuel,0,'The first click has already paid this block.')
            move(half,tail.path)
            assert.equal(read(half).pieces[hq].location.hex,'C4021')
            assert.equal(fuel(half),fuel(direct))
            for(const [id,record] of Object.entries(direct.state.logistics.axis.units))
              assert.equal(half.state.logistics.axis.units[id].fuel,record.fuel,id)
          }
          assert.ok(fuel(direct)<fuel(base))
        })
      }
      if(key==='barrage'&&!visited.has(key)&&sealed(g,key).firers.some(f=>f.piece===battery)){
        visited.add(key)
        await t.test('§50.14 four rounds permit one of six artillery points to fire',t=>{
          const b=partial(t,g,battery,4)
          const firer=sealed(b,key).firers.find(x=>x.piece===battery)
          assert.equal(read(b).pieces[battery].toe,6)
          assert.equal(firer.points,1)
          assert.ok(firer.targets.includes('blind:C3922:gun:1'))
          checkPartial(b,battery,key,'blind:C3922:gun:1',4)
        })
      }
      if(key==='assign-forces'&&!visited.has(key)&&sealed(g,key).units.some(u=>u.piece===guns)){
        visited.add(key)
        await t.test('§50.14 two rounds permit one close-assault point and no anti-armour fire',t=>{
          const b=partial(t,g,guns,2)
          const unit=sealed(b,key).units.find(x=>x.piece===guns)
          assert.equal(read(b).pieces[guns].toe,2)
          assert.equal(unit.close_max,1)
          assert.equal(unit.anti_max,0)
          assert.ok(unit.close_assault_targets.includes('C3922'))
          checkPartial(b,guns,key,'C3922',2)
        })
      }
    }
    if(visited.size===3)break
    // Keep both anti-tank points alive for the subsequent assault quote.
    const hold=v.to_act==='cw'&&key==='barrage'
    play(g,v.to_act,hold?{barrage:{fires:[]}}:opening(v,LandOrders.candidates(g,v)[0].order))
  }
  assert.deepEqual([...visited].sort(),['assign-forces','barrage','move'])
})
