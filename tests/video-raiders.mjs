import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Game,LandOrders} from '../land-runtime.mjs'
import {issue,reopen,roundTrip,view} from './video-tools.mjs'
const data=name=>JSON.parse(readFileSync(new URL('../vendor/cna/data/'+name+'.json',import.meta.url)))
const rommel='unit:de:rommel'
const dsa='unit:de:dsa'
const lrdg='unit:cw:lrdg-1'
const hus='unit:cw:11-hus'
const form=(raider,from)=>({'form-raider':{raider,from}})
const raid={'raid-rommel':{piece:lrdg}}

const rejected=(g,order,section)=>{
  const before=g.save()
  const result=JSON.parse(g.apply(view(g).to_act,JSON.stringify(order)))
  assert.equal(result.illegal?.case,section,JSON.stringify(result))
  assert.ok(g.save()===before,'refusal must preserve the position and dice')
}

function start(t,campaign=false){
  const g=Game.newGame(campaign?'short-campaign-game':'operation-crusader',5n)
  t.after(()=>g.free())
  LandOrders.deploy(g)
  issue(g,view(g).to_act,{'declare-initiative':{player_a:'cw'}})
  assert.equal(view(g).clock.phase,'organisation')
  return g
}

function deploy(t,campaign=false){
  const g=start(t,campaign)
  if(!campaign)issue(g,'cw',form(lrdg,hus))
  for(let i=0;i<12;i++){
    const v=view(g)
    if(v.clock.segment==='movement'&&!v.pending){
      assert.equal(v.to_act,'cw')
      return g
    }
    issue(g,v.to_act,v.pending?.['declare-zoc']?{'declare-zoc':{exerting:[]}}:'pass')
  }
  assert.fail('Unable to reach first movement')
}

test('6:43 | two CW raiders and a single German DSA must come from eligible donors',t=>{
  const g=start(t)
  assert.equal(JSON.parse(g.save()).pieces[hus].toe,6)
  for(const raider of [lrdg,'unit:cw:lrdg-2']){
    const events=issue(g,'cw',form(raider,hus))
    assert.deepEqual(events,[{'raider-formed':{piece:raider,hex:'C3410',from:hus}}])
  }
  assert.equal(JSON.parse(g.save()).pieces[hus].toe,4)
  rejected(g,form(lrdg,hus),'27.13')
  assert.deepEqual(view(g).raider_formings??[],[])
  issue(g,'cw','pass')
  const donors=['unit:de:3-aufkl-bn','unit:de:33-aufkl-bn']
  assert.deepEqual(view(g).raider_formings.map(r=>r.from).sort(),donors)
  rejected(g,form(dsa,'unit:it:101st-engineer-bn'),'27.13')
  issue(g,'axis',form(dsa,donors[0]))
  rejected(g,form(dsa,donors[1]),'27.13')
  const {pieces}=JSON.parse(g.save())
  for(const id of [dsa,lrdg,'unit:cw:lrdg-2']){
    assert.equal(pieces[id].kind,'raider')
    assert.equal(pieces[id].cpa,'50')
  }
  roundTrip(g)
})

// These are controlled copies. Place the raider in Rommel's actual hex
// and select draw offsets in the unchanged production seed 9 stream.
const positions=[197,19,137,141,26,30,139,3,0,14,34]
const raidCopy=(t,g,total,modify=()=>{})=>{
  const s=JSON.parse(g.save())
  s.pieces[lrdg].location.hex=s.pieces[rommel].location.hex
  s.pieces[lrdg].hidden=true
  s.rng={seed:9,draws:positions[total-2]}
  modify(s)
  return reopen(t,JSON.stringify(s))
}

test('6:45–6:48 | raid chart 27.92, guarded totals 2–12, unguarded exception and CP limits',t=>{
  const startGame=deploy(t)
  rejected(startGame,raid,'27.61')
  rejected(startGame,{'raid-rommel':{piece:hus}},'27.61')
  assert.deepEqual(data('tables/raid-on-rommel').rows.map(r=>[r.dice.from,r.dice.to]),[
    [2,2],[3,3],[4,8],[9,9],[10,10],[11,11],[12,12]
  ])
  for(let roll=2;roll<=12;roll++){
    const g=raidCopy(t,startGame,roll)
    const loss=[3,9,11].includes(roll)
    const result=roll===2?'axis-initiative-3-temporary':roll===12?'rommel-removed':loss?'lrdg-eliminated':'none'
    const event=issue(g,'cw',raid).find(e=>e['rommel-raided'])
    assert.deepEqual(event['rommel-raided'],{roll,hex:'C3919',piece:lrdg,result,lrdg_eliminated:loss})
    const s=JSON.parse(g.save())
    assert.equal(s.rommel_raids,1)
    assert.equal(s.axis_initiative_pinned_through,roll===2?59:undefined)
    assert.equal(s.pieces[lrdg].cp_spent,10)
    assert.ok(!s.pieces[lrdg].hidden)
    assert.deepEqual(s.pieces[lrdg].location,loss?'eliminated':{hex:'C3919'})
    assert.deepEqual(s.pieces[rommel].location,roll===12?'eliminated':{hex:'C3919'})
    if(roll===4)rejected(g,raid,'27.64')
    if(roll===12)rejected(g,raid,'27.61')
    if([2,4,12].includes(roll))roundTrip(g)
  }
  const alone=raidCopy(t,startGame,3,s=>{
    for(const id of [rommel,lrdg])s.pieces[id].location.hex='C3410'
  })
  const outcome=issue(alone,'cw',raid).find(e=>e['rommel-raided'])['rommel-raided']
  assert.equal(outcome.result,'lrdg-eliminated')
  assert.equal(outcome.lrdg_eliminated,false)
  for(const spent of [40,41]){
    const g=raidCopy(t,startGame,4,s=>{s.pieces[lrdg].cp_spent=spent})
    if(spent===41)rejected(g,raid,'27.37')
    else{
      issue(g,'cw',raid)
      assert.equal(JSON.parse(g.save()).pieces[lrdg].location,'eliminated')
    }
  }
})

test('6:46 | the fourth campaign attempt is allowed and a fifth is denied',t=>{
  const g=raidCopy(t,deploy(t,true),4,s=>{s.rommel_raids=3})
  const events=issue(g,'cw',raid)
  assert.equal(events.find(e=>e['rommel-raided'])['rommel-raided'].roll,4)
  assert.equal(JSON.parse(g.save()).rommel_raids,4)
  rejected(g,raid,'27.64')
  roundTrip(g)
})

test('6:44:59–6:45:24 | escort, recall on twelve and return against identical initiative dice',t=>{
  const c=data('oa/de').formations.flatMap(f=>f.units).find(x=>x.id===rommel).commander
  assert.deepEqual([c.stack_morale_bonus,c.escort_cpa_bonus,c.recall_roll,c.initiative_while_recalled],[1,5,12,3])
  const s=JSON.parse(deploy(t).save())
  const escort=s.pieces['unit:de:i-104-schutzen-bn']
  assert.deepEqual(escort.location,s.pieces[rommel].location)
  assert.equal(escort.rommel_cpa,5)
  // Jump to the end of the second half of the last stage in each copy.
  // In the second copy, carry the recall flag forward by one turn.
  Object.assign(s.clock,{phase:'patrol',half:'B',segment:null})
  for(const [gt,draws,recall,holder] of [[57,872,[6,6],'cw'],[58,0,[4,6],'axis']]){
    s.clock.game_turn=gt
    s.rng={seed:9,draws}
    const g=reopen(t,JSON.stringify(s))
    const events=issue(g,'axis','pass')
    const rolls=purpose=>events.filter(e=>e['die-rolled']?.purpose===purpose).map(e=>e['die-rolled'].value)
    assert.deepEqual(rolls("Rommel's recall"),recall)
    assert.deepEqual(rolls('initiative'),[3,3])
    assert.equal(events.includes('rommel-recalled'),gt===57)
    assert.deepEqual(events.find(e=>e['initiative-determined'])['initiative-determined'],{holder,rolled:true})
    const after=JSON.parse(g.save())
    assert.equal(after.clock.game_turn,gt+1)
    assert.equal(!!after.rommel_recalled,gt===57)
    s.rommel_recalled=after.rommel_recalled
    roundTrip(g)
  }
})

test('6:47:17–6:49 | optional +1 arithmetic and commando units in the roster',()=>{
  // Table comparison only. Native raids have no family-connection input.
  const rows=data('tables/raid-on-rommel').rows
  const outcome=n=>rows.find(r=>n>=r.dice.from&&n<=r.dice.to).result
  assert.equal(outcome(11),'lrdg-eliminated')
  assert.equal(outcome(11+1),'rommel-removed')
  const units=data('oa/cw').formations.flatMap(f=>f.units)
  const table=data('tables/unit-characteristics').rows
  for(const [id,code,gt] of [['unit:cw:a','h',19],['unit:cw:sas','j',47]]){
    const unit=units.find(u=>u.id===id)
    assert.equal(unit.id_code,code)
    assert.deepEqual(unit.arrives,{game_turn:gt,opstage:2})
    const row=table.find(r=>r.nation==='cw'&&r.id_code===code)
    assert.deepEqual([row.equivalent,row.cpa],['battalion',15])
  }
})

test('6:43:25 | raider placed at formation hides when it starts moving',t=>{
  const g=deploy(t)
  const piece=()=>JSON.parse(g.save()).pieces[lrdg]
  assert.deepEqual(piece().location,{hex:'C3410'})
  assert.ok(!piece().hidden)
  issue(g,'cw',{move:{pieces:[lrdg],path:['C3411']}})
  assert.deepEqual(piece().location,{hex:'C3411'})
  assert.equal(piece().hidden,true)
  roundTrip(g)
})

function desertPatrol(t){
  const g=Game.combinedGame('rommels-arrival',7n)
  t.after(()=>g.free())
  LandOrders.deploy(g)
  for(let i=0;i<100;i++){
    const v=view(g)
    if(!v.support&&v.clock.segment==='movement'&&v.to_act==='cw'&&!v.pending)return JSON.parse(g.save())
    issue(g,v.to_act,v.support?{campaign:'end'}:LandOrders.candidates(g,v)[0].order)
  }
  assert.fail('No CW movement')
}

test('6:43:48 | a real LRDG patrol attacks planes, field, truck or dump at B0513',t=>{
  const s=desertPatrol(t)
  const h='B0513'
  const p=s.pieces[lrdg]
  assert.deepEqual([p.location.hex,p.hidden,p.cp_spent],[h,true,0])
  // The patrol is in its actual position. Add one target of each class
  // there and use the same controlled support dice in every copy.
  const a=s.sandfront.air.axis,m=s.sandfront.logistics.axis
  a.bases[h]={hex:h,capacity:6,maximum:6,water:false,offmap:false}
  for(const q of a.squadrons.slice(0,2)){
    assert.deepEqual([q.model,q.qty,q.flying],[46,12,0])
    q.base=h
    s.pieces[q.crew].location={hex:h}
  }
  const truck=army=>army.trucks.find(x=>x.id==='T41')
  const convoy=truck(m)
  assert.deepEqual([convoy.type,convoy.count,convoy.fuel,convoy.attached],['medium',14,84,null])
  convoy.hex=h
  convoy.cargo.stores=210
  convoy.cargo.water=0
  m.dumps[h]={ammo:10,stores:100,water:0,fuel:50}
  s.sandfront.rng=1
  const both=lrdg+'.both.'+h+'.46',trucks=lrdg+'.convoy.'+h+'.T41',dump=lrdg+'.dump.'+h
  for(const raid of [both,trucks,dump]){
    const g=reopen(t,JSON.stringify(s))
    assert.ok(view(g).raids.some(o=>o.id===raid))
    const out=issue(g,'cw',{raid})
    assert.equal(out.filter(e=>e.campaign?.includes('roll 1')).length,raid===both?2:1)
    const patrol=view(g).pieces[lrdg]
    assert.ok(!patrol.hidden)
    assert.equal(patrol.cp_spent,raid===both?10:5)
    const a=g.state.air.axis,m=g.state.logistics.axis,c=truck(m)
    assert.deepEqual([a.bases[h].capacity,a.bases[h].maximum],raid===both?[5,6]:[6,6])
    assert.deepEqual(a.squadrons.slice(0,2).map(q=>q.qty),raid===both?[9,12]:[12,12])
    assert.deepEqual([c.count,c.fuel,c.cargo.stores],raid===trucks?[13,78,195]:[14,84,210])
    assert.deepEqual(m.dumps[h],raid===dump?{ammo:9,stores:90,water:0,fuel:45}:{ammo:10,stores:100,water:0,fuel:50})
    const again=reopen(t,g.save())
    assert.ok(!view(again).raids.some(o=>o.id===raid))
    rejected(again,{raid},'27.5')
  }
  // Ground crews permit sabotage. Add an actual combat unit and only
  // the guarded dump remains a legal target.
  const guard=s.pieces['unit:de:2-mg-bn']
  guard.attached_to=null
  guard.location.hex=h
  const guarded=reopen(t,JSON.stringify(s))
  assert.deepEqual(view(guarded).raids.filter(o=>o.hex===h&&o.id.includes('.'+h)).map(o=>o.id),[dump])
  for(const raid of [both,trucks])rejected(guarded,{raid},'27.5')
  roundTrip(guarded)
})

test('6:44:59 | the same supplied defender gains one morale shift with its commander present',t=>{
  const base=JSON.parse(deploy(t).save())
  const attacker='unit:cw:2-13-aus',defender='unit:de:i-104-schutzen-bn'
  assert.equal(base.pieces[rommel].location.hex,'C3919')
  assert.deepEqual([attacker,defender].map(id=>base.pieces[id].morale),[1,2])
  // Isolate the two battalions on adjacent hexes. Keep the actual
  // Crusader half-turn and random stream, changing only the locations,
  // the recall flag and the defending ammunition control.
  for(const trial of ['present','distant','recalled','unsupplied']){
    const s=structuredClone(base)
    if(trial!=='distant')s.pieces[rommel].location.hex='C4020'
    s.rommel_recalled=trial==='recalled'
    s.pieces[defender].location.hex='C4020'
    s.pieces[attacker].location.hex='C4021'
    if(trial!=='unsupplied')s.pieces['supply:axis:10'].location.hex='C4020'
    const g=reopen(t,JSON.stringify(s))
    issue(g,'cw','end-segment')
    for(const side of ['cw','axis'])issue(g,side,{'gun-positions':{forward:[]}})
    for(const side of ['cw','axis'])issue(g,side,{barrage:{fires:[]}})
    issue(g,'axis','pass')
    const assign=(piece,row)=>({'assign-forces':{assignments:[{piece,close_assault:[row]}]}})
    issue(g,'cw',assign(attacker,{points:6,target:'C4020'}))
    issue(g,'axis',assign(defender,{points:7}))
    let out=issue(g,'cw',{assault:{target:'C4020'}})
    for(let i=0;i<8&&view(g).pending?.losses;i++)out=issue(g,view(g).to_act,'pass')
    if(trial==='unsupplied'){
      assert.ok(out.some(e=>e['ammunition-short']?.piece===defender))
      assert.deepEqual(out.find(e=>e['prisoners-taken'])['prisoners-taken'],{hex:'C4021',points:7,side:'cw'})
      assert.equal(view(g).pending['forced-retreat'].reason,'rommel-alone')
    }else{
      const a=out.find(e=>e.assault).assault
      assert.deepEqual(out.filter(e=>e['die-rolled']).map(e=>e['die-rolled'].value),[64,12,14,63,3])
      assert.deepEqual([a.attacker_raw,a.defender_raw,a.basic],[6,14,0])
      assert.deepEqual([a.shifts,a.column],trial==='present'?[-6,'-8']:[-5,'-6'])
      assert.equal(view(g).pieces[defender].morale,2)
    }
    roundTrip(g)
  }
})
