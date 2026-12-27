import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {campaign,issue,reopen,roundTrip,view} from './video-tools.mjs'

function organisation(t){
  const g=campaign(t,'grazianis-offensive',9n)
  for(let i=0;i<20;i++){
    const v=view(g)
    if(!v.support&&v.clock.phase==='organisation'&&v.to_act==='cw')return g
    issue(g,v.to_act,v.support?{campaign:'end'}:{'declare-initiative':{player_a:'cw'}})
  }
  assert.fail('Commonwealth organisation never opened')
}

function refuse(g,order,rule){
  const before=g.save()
  const result=JSON.parse(g.apply('cw',JSON.stringify(order)))
  assert.equal(result.illegal?.case,rule,JSON.stringify(result))
  assert.equal(g.save(),before)
  return result.illegal.reason
}

test('6:32:00–6:32:39 | two from one hex, three at one target and a six with three survivors',t=>{
  const s=JSON.parse(organisation(t).save())
  // Isolate a patrol in the opening stage. Place real reconnaissance
  // units on the two approaches and align the next three dice to 4,6,4.
  const hussars='unit:cw:11-hus',australians='unit:cw:6-auscav'
  const ix='unit:it:ix-libyan-bn'
  s.clock.phase='patrol'
  s.clock.half='A'
  s.rng.draws=43
  s.pieces[hussars].location.hex='C4021'
  const branch=at=>{
    s.pieces[australians].location.hex=at
    return reopen(t,JSON.stringify(s))
  }
  const send=(n,exclude=[])=>({patrol:{sources:[[hussars,2],[australians,n]],target:'C4020',exclude}})
  assert.match(refuse(branch('C4021'),send(1),'16.13'),/at most 2/)
  const g=branch('C4022')
  assert.match(refuse(g,send(2),'16.13'),/at most 3/)
  // The four examples at 4:48:06 include one zero-cost action. Its fuel
  // and ammunition are separate from the expenditure in table 6.3.
  const table=JSON.parse(readFileSync(new URL('../vendor/cna/data/tables/cp-costs.json',import.meta.url)))
  const cost=id=>table.rows.find(row=>row.id===id).cost
  assert.deepEqual(['phasing-barrage-or-assault','phasing-probe','poison-water','detach',
    'attach-assigned','attach-unassigned','patrol'].map(cost),[5,2,1,1,1,2,0])
  const spent=game=>{
    const p=view(game).pieces
    return [p[hussars].cp_spent,p[australians].cp_spent]
  }
  const known=[]
  for(const exclude of [[],[ix]]){
    const copy=exclude.length?branch('C4022'):g
    assert.deepEqual(spent(copy),[0,0])
    const bills=issue(copy,'cw',send(1,exclude)).map(e=>e.campaign)
    assert.match(bills[0],/C4021 .*2 ammo and 4 fuel/)
    assert.match(bills[1],/C4022 .*1 ammo and 2 fuel/)
    assert.deepEqual(spent(copy),[0,0])
    const q=view(copy).patrol_question
    const n=7-exclude.length
    assert.deepEqual([q.least,q.most,q.units.length],[n,n,n])
    roundTrip(copy)
    const event=issue(copy,'axis','pass').find(e=>e.patrolled).patrolled
    assert.deepEqual([event.survival_die,event.recon_die,event.objective_die],[4,6,4])
    assert.deepEqual([event.captured,event.killed,event.objective_captured,event.objective_killed],[0,0,0,0])
    assert.deepEqual(spent(copy),[0,0])
    const actual=event.described.map(x=>x.piece).sort()
    if(!exclude.length){
      known.push(...actual)
      assert.deepEqual(actual,['1st-libyan-artillery-regt','ix-libyan-bn','viii-libyan-bn','x-libyan-bn',
        'xi-libyan-bn','xii-libyan-bn','xiii-libyan-bn'].map(x=>'unit:it:'+x))
    }else assert.deepEqual(actual,known.filter(id=>id!==ix))
    roundTrip(copy)
  }
})

test('6:34:12 | spend ten stores in organisation, refuse duplicate and fourth dummy formations',t=>{
  const g=organisation(t)
  const place=hex=>({'place-dummy-tank':{hex}})
  const first='C3922'
  const stores=hex=>g.state.logistics.cw.dumps[hex].stores
  assert.equal(stores(first),404)
  // Separate low-supply copy at the same formation.
  const s=JSON.parse(g.save())
  s.sandfront.logistics.cw.dumps[first].stores=9
  const short=reopen(t,JSON.stringify(s))
  assert.ok(!view(short).dummy_tank_options.includes(first))
  assert.match(refuse(short,place(first),'16.42'),/needs 10 stores and has 9/)
  const placed=[]
  for(const h of [first,'D3714','E3613']){
    assert.ok(view(g).dummy_tank_options.includes(h))
    const before=stores(h)
    const e=issue(g,'cw',place(h))
    assert.deepEqual(e.find(x=>x['dummy-tank-placed'])['dummy-tank-placed'],{side:'cw',hex:h})
    assert.ok(e.some(x=>x.campaign?.includes('10 stores for a dummy')))
    // Alexandria is an unlimited CW supply source. Its two local
    // stores survive. The two ordinary dumps actually pay ten each.
    if(h==='E3613')assert.equal(before,2)
    assert.equal(stores(h),h==='E3613'?before:before-10)
    placed.push(h)
    assert.deepEqual(view(g).dummy_tanks.cw,placed)
    if(h===first)assert.match(refuse(g,place(h),'16.43'),/already holds/)
  }
  assert.match(refuse(g,place('C4131'),'16.43'),/already has 3/)
  assert.equal(stores(first),394)
  roundTrip(g)
})
