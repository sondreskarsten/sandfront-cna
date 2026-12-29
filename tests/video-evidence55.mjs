// §60.37 and §56.21. Play the two scheduling windows in the current
// campaign. The quantities are distinguishing controls. No board edits,
// clock shortcuts, chosen dice, or reconstructed video save.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {Game,LandOrders} from '../land-runtime.mjs'
import {issue,roundTrip,view} from './video-tools.mjs'

function start(t) {
  const g=Game.combinedWithOpening('campaign-game',7n,true,{})
  t.after(()=>g.free())
  LandOrders.deploy(g)
  return g
}
const windowOf=v=>[v.clock.game_turn,v.clock.stage,v.to_act,v.support?.phase??v.clock.phase]
const port=g=>g.state.logistics.axis.dumps.Tripoli
const ships=g=>g.state.convoys
function choose(g,...ids){
  for(const id of ids)issue(g,view(g).to_act,{campaign:id})
}
function rejected(g,id){
  const actor=view(g).to_act
  const before=g.save()
  const result=JSON.parse(g.apply(actor,JSON.stringify({campaign:id})))
  assert.ok(result.illegal,id)
  assert.ok(g.save()===before,'refused order changed the state')
}
// Stop at the first requested checkpoint. Decline optional orders and let
// the commander make any mandatory decisions on the intervening front.
function reach(g,done){
  for(let i=0;i<150;i++){
    const v=view(g)
    if(done(v))return windowOf(v)
    const act=order=>JSON.parse(g.apply(v.to_act,JSON.stringify(order)))
    let result=act(v.support?{campaign:'end'}:v.clock.phase==='initiative-declaration'
      ?{'declare-initiative':{player_a:'axis'}}:'pass')
    if(result.illegal&&v.clock.segment==='movement')result=act('end-segment')
    if(result.illegal)result=act(LandOrders.candidates(g,v)[0].order)
    assert.ok(result.ok,JSON.stringify(result.illegal))
  }
  assert.fail('checkpoint not reached from '+windowOf(view(g)).join('/'))
}

test('1:58:15 | the first two voyages are planned before play. Ordinary GT1 can only add to GT2',t=>{
  const g=start(t)
  assert.deepEqual(windowOf(view(g)),[1,1,'axis','convoys'])
  assert.equal(view(g).support.rule,'60.37')
  // The pre-opening constructor remains a replay control. Moving the
  // manifest forward must not create, remove or relocate starting stock.
  const legacy=Game.combinedWithReadings('campaign-game',7n,true,{})
  try{
    LandOrders.deploy(legacy)
    assert.deepEqual(windowOf(view(legacy)),[1,1,'axis','air-plan'])
    for(const side of ['axis','cw']){
      const before=legacy.state.logistics[side],after=g.state.logistics[side]
      assert.deepEqual(after.dumps,before.dumps)
      assert.deepEqual(after.dummies,before.dummies)
    }
    roundTrip(legacy)
  }finally{legacy.free()}
  assert.deepEqual(ships(g).sailing,[])
  assert.deepEqual(port(g),{ammo:250,fuel:5000,stores:250,water:0})
  // Five Cairo fields share the allowance with the 24 other CW sites.
  const cw=g.state.logistics.cw.dumps
  assert.equal(Object.values(g.state.air.cw.bases).filter(x=>!x.offmap).length,29)
  for(const site of ['C3618','E3212']){
    assert.deepEqual(cw[site],{ammo:7,fuel:9,stores:2,water:0})
    assert.equal(g.state.logistics.axis.dumps[site],undefined)
  }
  assert.equal(cw.E2212,undefined)
  rejected(g,'custom-3')
  choose(g,'custom-1','lane-1-2','stage-1-2-1','load-1-2-1-fuel-100','back',
    'custom-2','lane-2-2','stage-2-2-1','load-2-2-1-fuel-1000','back','end')
  assert.deepEqual(windowOf(view(g)),[1,1,'axis','air-plan'])
  assert.deepEqual(ships(g).sailing,[])
  const manifest=(stage,fuel)=>({lane:2,stage,cargo:{fuel}})
  const first=manifest(1,100)
  const second=[manifest(1,1000),manifest(2,10)]
  assert.deepEqual(ships(g).scheduled[1].orders,[first])
  assert.deepEqual(ships(g).scheduled[2].orders,[second[0]])
  roundTrip(g)
  choose(g,'end','end')
  assert.deepEqual(windowOf(view(g)),[1,1,'axis','convoys'])
  assert.deepEqual(ships(g).sailing,[first])
  rejected(g,'custom-1')
  rejected(g,'clear-2')
  rejected(g,'custom-3')
  choose(g,'custom-2','lane-2-2','stage-2-2-2','load-2-2-2-fuel-10','back','end')
  assert.deepEqual(ships(g).sailing,[first])
  assert.deepEqual(ships(g).scheduled[2].orders,second)
  assert.equal(port(g).fuel,5000)
  const unloaded=()=>ships(g).sailing.length===0
  assert.deepEqual(reach(g,unloaded).slice(0,2),[1,1])
  assert.equal(port(g).fuel,5100)
  roundTrip(g)
  assert.deepEqual(reach(g,v=>v.support?.phase==='convoys'),[2,1,'axis','convoys'])
  assert.deepEqual(ships(g).sailing,second)
  assert.equal(port(g).fuel,5100)
  rejected(g,'custom-2')
  assert.deepEqual(reach(g,()=>ships(g).sailing.length===1).slice(0,2),[2,1])
  assert.equal(port(g).fuel,6100)
  assert.deepEqual(ships(g).sailing,[second[1]])
  roundTrip(g)
  assert.deepEqual(reach(g,unloaded).slice(0,2),[2,2])
  assert.equal(port(g).fuel,6110)
  roundTrip(g)
})

test('1:58:46 | search precedes attack. Only surviving cargo enters the port',t=>{
  const g=start(t)
  choose(g,'dispatch-1-front','dispatch-2-front','end','end',
    'assign.home','assign.C3','assign.C14','end')
  assert.deepEqual(windowOf(view(g)),[1,1,'cw','convoys'])
  const strike='strike-2-C17-1'
  rejected(g,strike)
  choose(g,'recon-2-C3-8')
  assert.equal(ships(g).reports[2],'medium')
  rejected(g,strike)
  choose(g,'recon-6-C3-3')
  assert.equal(ships(g).reports[6],'missed')
  assert.deepEqual(windowOf(view(g)),[1,1,'cw','lanes'])
  const offered=view(g).support.commands.map(x=>x.id)
  assert.ok(offered.includes(strike))
  assert.ok(!offered.some(x=>x.startsWith('strike-6-')))
  const before=g.save()
  const held=Game.load(before)
  try{
    assert.ok(held.save()===before)
    const controls=[{ammo:852,fuel:13656,stores:1705},{ammo:809,fuel:12973,stores:1619}]
    for(const [game,attack] of [[held,false],[g,true]]){
      const planned=structuredClone(ships(game).scheduled[2].orders)
      const cargo=()=>ships(game).sailing.find(x=>x.lane===2).cargo
      assert.deepEqual(cargo(),controls[0])
      if(attack)choose(game,strike)
      choose(game,'end')
      assert.deepEqual(windowOf(view(game)),[1,1,'axis','stores'])
      const delivered=controls[Number(attack)]
      assert.deepEqual(cargo(),delivered)
      // Stores consumption precedes the first arrival. This removes the
      // opening 250, independent of losses suffered by the incoming ships.
      assert.equal(port(game).stores,250)
      choose(game,'end')
      assert.deepEqual(port(game),{ammo:250,fuel:5000,stores:0,water:0})
      const initial=structuredClone(port(game))
      assert.deepEqual(reach(game,()=>!ships(game).sailing.length).slice(0,2),[1,1])
      for(const [kind,n] of Object.entries(delivered))assert.equal(port(game)[kind]-initial[kind],n,kind)
      assert.deepEqual(ships(game).scheduled[2].orders,planned)
      roundTrip(game)
    }
  }finally{held.free()}
})

test('2:40:04, 4:39:48 and 4:41:19 | host and assignment, battalion strength and manpower proxy',t=>{
  const g=start(t)
  // Saved records across both sides. Do not expose hidden enemy equipment
  // in a commander view. The example battle moves these units elsewhere.
  const {pieces}=JSON.parse(g.save())
  const hq='unit:it:1st-ccnn-div-hq'
  const tank=pieces['unit:it:im-tank-bn']
  const legion=pieces['unit:it:219th-legion-hq']
  assert.deepEqual([tank.parent,tank.attached_to],['unit:it:aresca-1st-regt-hq',hq])
  assert.deepEqual([legion.parent,legion.attached_to],[hq,hq])
  assert.equal(pieces[hq].location.hex,'C4218')
  assert.deepEqual(tank.location,pieces[hq].location)
  assert.deepEqual(legion.location,pieces[hq].location)
  const medium=pieces['unit:cw:7-med'],horse=pieces['unit:cw:4-rha']
  for(const gun of [medium,horse]){
    assert.equal(gun.location.hex,'C3922')
    assert.equal(gun.id_code,'x')
    assert.equal(gun.equivalent,'battalion')
  }
  assert.deepEqual(medium.weapons,[{weapon:'60-pounder',points:6}])
  assert.deepEqual(horse.weapons,[{weapon:'18/25-pounders',points:6}])
  const italy=['viii','ix','x','xi','xii','xiii'].map(n=>pieces['unit:it:'+n+'-libyan-bn'])
  const british=[pieces['unit:cw:1-krrc'],pieces['unit:cw:3-cldgds']]
  assert.ok(italy.every(p=>p.location.hex==='C4020'&&p.id_code==='x'&&p.toe===5))
  assert.ok(british.every(p=>p.location.hex==='C3922'&&p.toe===6))
  const total=group=>group.reduce((n,p)=>n+p.toe,0)
  assert.deepEqual([total(italy),total(british)],[30,12])
})
