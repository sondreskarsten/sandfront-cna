// 13:53–14:04 names 1 KRRC. The later counter change is a roster control,
// not a claim that the video plays through to GT68.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {LandOrders} from '../land-runtime.mjs'
import {campaign,issue,reopen,roundTrip,view} from './video-tools.mjs'

const support='unit:cw:7-spt-hq', motor='unit:cw:7-mtr-hq'
const rifles='unit:cw:1-krrc', division='unit:cw:7th-armored-div-hq'
const tank='unit:cw:6-rtr', brigade='unit:cw:4th-armored-bde-hq'
const field='unit:cw:4-rha', medium='unit:cw:7-med'
const assigned=[rifles,'unit:cw:11-hus','unit:cw:2-rflbde','unit:cw:3-rha',field]
const attach=to=>({attach:{piece:tank,to}})
const detach={detach:{piece:tank}}
const end={campaign:'end'}

function organisation(t){
  const g=campaign(t)
  for(let i=0;i<50;i++){
    const v=view(g)
    if(!v.support&&v.clock.phase==='organisation'){
      assert.deepEqual([v.clock.game_turn,v.clock.stage,v.to_act],[1,1,'cw'])
      assert.equal(v.pieces[support].abbreviation,'7 Spt')
      const s=JSON.parse(g.save())
      assert.deepEqual(Object.values(s.pieces).filter(p=>p.parent===support).map(p=>p.id).sort(),assigned.slice().sort())
      assert.equal(s.pieces[rifles].location.hex,'C3922')
      assert.equal(s.pieces[rifles].toe,6)
      assert.equal(s.sandfront.logistics.cw.units[rifles].ammo,6)
      for(const id of [field,medium]){
        assert.equal(s.pieces[id].location.hex,'C3922')
        assert.equal(s.pieces[id].equivalent,'battalion')
        assert.equal(s.sandfront.logistics.cw.units[id].ammo,24)
      }
      assert.deepEqual(s.pieces[field].weapons,[{weapon:'18/25-pounders',points:6}])
      assert.deepEqual(s.pieces[medium].weapons,[{weapon:'60-pounder',points:6}])
      assert.equal(s.pieces[support].parent,division)
      assert.equal(s.pieces[support].location.hex,'D3612')
      assert.ok(!s.pieces[motor])
      return s
    }
    issue(g,v.to_act,v.support?end:{'declare-initiative':{player_a:'cw'}})
  }
  assert.fail('Opening organisation never reached')
}

// Advance by orders alone after setting the exercise date. Use the regular
// commander's legal orders for required combat decisions along the way.
function nextOrganisation(g,stage){
  for(let i=0;i<100;i++){
    const v=view(g)
    assert.equal(v.clock.game_turn,68)
    if(!v.support&&v.clock.phase==='organisation'){
      assert.deepEqual([v.clock.stage,v.to_act],[stage,'cw'])
      return v
    }
    let order='pass'
    if(v.support)order=end
    else if(v.clock.phase==='initiative-declaration')order={'declare-initiative':{player_a:'cw'}}
    else if(v.pending?.['declare-zoc'])order={'declare-zoc':{exerting:[]}}
    else if(v.clock.phase==='movement-combat'&&!JSON.parse(g.preview(v.to_act,'"pass"')).ok){
      const options=LandOrders.candidates(g,v)
      order=(options.find(c=>c.order==='end-segment')??options[0]).order
    }
    const events=issue(g,v.to_act,order)
    assert.ok(!events.some(changesHQ))
  }
  assert.fail('Next organisation never reached')
}

function changesHQ(e){
  return e.replaced?.piece===motor||e.arrived?.pieces.includes(motor)
}

test('14:04, 4:39:48 | 1 KRRC retains its field record when 7 Mtr replaces 7 Spt on GT68.2',t=>{
  const roster=JSON.parse(readFileSync(new URL('../vendor/cna/data/oa/cw.json',import.meta.url),'utf8'))
  const row=roster.formations.flatMap(f=>f.units).find(u=>u.id===motor)
  assert.deepEqual(row.arrives,{game_turn:68,opstage:2})
  assert.equal(row.replaces,support)

  const s=organisation(t)
  s.clock.game_turn=68
  const first=reopen(t,JSON.stringify(s))
  issue(first,'cw',detach)
  issue(first,'cw',attach(support))
  issue(first,'cw','pass')
  assert.deepEqual(issue(first,'axis','pass').filter(changesHQ),[])
  assert.ok(!JSON.parse(first.save()).pieces[motor])
  nextOrganisation(first,2)
  issue(first,'cw','pass')

  // Save at the last decision before the replacement. Preview, live play
  // and the resumed game must agree on the change of headquarters.
  const saved=first.save(),before=JSON.parse(saved)
  const resumed=reopen(t,saved)
  const preview=JSON.parse(resumed.preview('axis','"pass"')).ok
  assert.ok(resumed.save()===saved,'Preview changed the pending arrivals')
  const events=issue(resumed,'axis','pass')
  // The land preview omits support reports such as prisoners returning.
  assert.deepEqual(events.filter(changesHQ),preview.filter(changesHQ))
  assert.deepEqual(issue(first,'axis','pass'),events)
  assert.ok(first.save()===resumed.save(),'Arrivals changed after reload')
  assert.deepEqual(events.filter(changesHQ),[{replaced:{piece:motor,was:support}}])

  const after=JSON.parse(resumed.save())
  assert.ok(!after.pieces[support])
  assert.deepEqual(after.pieces[motor],{...before.pieces[support],id:motor})
  assert.equal(after.pieces[motor].location.hex,'D3612')
  for(const id of assigned){
    assert.equal(before.pieces[id].parent,support)
    assert.deepEqual(after.pieces[id],{...before.pieces[id],parent:motor})
  }
  // Sharing C3922 with 1 KRRC and 4 RHA does not place 7 Medium under 7 Spt.
  assert.equal(before.pieces[medium].parent,null)
  assert.deepEqual(before.pieces[medium].location,before.pieces[field].location)
  assert.deepEqual(after.pieces[medium],before.pieces[medium])
  assert.equal(before.pieces[tank].attached_to,support)
  assert.equal(before.pieces[tank].parent,brigade)
  assert.deepEqual(after.pieces[tank],{...before.pieces[tank],attached_to:motor})
  assert.deepEqual(after.log.slice(0,before.log.length),before.log)
  assert.ok(after.log.some(e=>e.order.attach?.to===support&&e.order.attach.piece===tank))
  const a=before.sandfront.logistics.cw,b=after.sandfront.logistics.cw
  assert.ok(a.units[support]&&!b.units[support])
  assert.deepEqual(b.units[motor],a.units[support])
  for(const id of [...assigned,tank,medium])assert.deepEqual(b.units[id],a.units[id],id)
  const trucks=l=>l.trucks.filter(tr=>tr.attached===rifles)
  assert.deepEqual(trucks(a).map(tr=>[tr.type,tr.count]).sort(),[['heavy',5],['medium',15]])
  assert.deepEqual(trucks(b),trucks(a))
  assert.equal(b.units[rifles].ammo,6)
  roundTrip(resumed)

  const v=nextOrganisation(resumed,3)
  assert.equal(v.pieces[motor].abbreviation,'7 Mtr')
  assert.equal(v.pieces[rifles].parent,motor)
  assert.deepEqual(issue(resumed,'cw',detach),[{detached:{piece:tank,from:motor}}])
  const detached=resumed.save()
  const stale=JSON.parse(resumed.apply('cw',JSON.stringify(attach(support))))
  assert.equal(stale.illegal?.case,'19.4x')
  assert.ok(resumed.save()===detached,'Stale attachment changed the game')
  issue(resumed,'cw',attach(motor))
  issue(resumed,'cw','pass')
  assert.deepEqual(issue(resumed,'axis','pass').filter(changesHQ),[])
  roundTrip(resumed)
})

test('14:04 | without a surviving 7 Spt, 7 Mtr arrives as a reinforcement at Cairo',t=>{
  const s=organisation(t)
  Object.assign(s.clock,{game_turn:68,stage:2})
  s.pieces[support].location='eliminated'
  const g=reopen(t,JSON.stringify(s))
  issue(g,'cw','pass')
  const events=issue(g,'axis','pass')
  assert.deepEqual(events.filter(changesHQ),[{arrived:{at:{hex:'E1730'},pieces:[motor]}}])
  const after=JSON.parse(g.save()).pieces
  assert.equal(after[support].location,'eliminated')
  assert.equal(after[motor].location.hex,'E1730')
  assert.equal(after[motor].landed,true)
  assert.equal(after[motor].parent,division)
  roundTrip(g)
})
