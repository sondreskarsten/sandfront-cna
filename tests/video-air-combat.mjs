import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import '../sim-data.js'
import '../land-runtime.mjs'

const air=globalThis.SandAir
const table=name=>JSON.parse(readFileSync(new URL('../vendor/cna/data/tables/'+name+'.json',import.meta.url)))
const plane=id=>SimData.aircraft.aircraft[id].configurations[0]
const between=(x,band)=>band!=null&&x>=(band.from??-Infinity)&&x<=(band.to??Infinity)
const at=(name,x)=>table(name).rows.find(r=>between(x,r.differential))
const shot=(model,crew,enemy,opposingCrew)=>{
  const own=plane(model),foe=plane(enemy)
  const raw=own.tacair+crew-foe.tacair-opposingCrew
  const delta=own.maneuver-foe.maneuver
  const shift=Math.sign(delta)*at('maneuver-adjustment',Math.abs(delta)).adjustment
  const limit=d=>at('tacair-kill',d).kill_max
  return [raw,delta,shift,raw+shift,limit(raw+shift),limit(-raw-shift)]
}

test('4:07:31–4:15:51 | the two close duels use opposite maneuver shifts',()=>{
  assert.deepEqual(shot(5,4,65,0),[2,-2,-1,1,15,13])
  assert.deepEqual(shot(5,0,65,0).slice(0,4),[-2,-2,-1,-3])
  // The observed tens dice alone guarantee misses in both directions.
  assert.ok(61>13&&41>15)
  assert.deepEqual([plane(45).tacair,plane(45).maneuver,plane(46).maneuver],[3,25,28])
  assert.ok(shot(45,2,5,1)[4]>=11)
  // §45.36 gives the 24 Ju 88Ds two points each. Their pilots add none.
  assert.deepEqual(shot(5,2,77,2),[-1,7,2,1,15,13])
})

test('4:18:23–4:19:26 | the split correction permits a five and one allocation at 46',()=>{
  // Controlled low abort roll. These are independent calls to the native
  // chart, not a player selection of split fire in the campaign.
  const flak=(strength,planes,roll,fighters=false)=>{
    const dice=[Math.floor(roll/10),roll%10,1,1]
    const c={group:3,scenario:'operation-crusader',phase:'air',turn:57,stage:3,side:'axis',
      view:{weather:'normal',pieces:{},initiative:'cw'},roll:()=>dice.shift()}
    c.air=air.create(c)
    return air.flak(c,strength,planes,fighters)
  }
  for(const n of [5,6])assert.deepEqual(flak(n,22,46),{destroyed:1,aborted:0})
  assert.deepEqual(flak(1,18,11,true),{destroyed:0,aborted:0})
  assert.equal(flak(4,22,46).destroyed,0)
  assert.equal(flak(4,23,46).destroyed,0)
  assert.equal(flak(4,24,46).destroyed,1)
})

test('4:20:13–4:23:27 | table 41.5 resolves 21 Ju 88Ds with a 15',()=>{
  const strength=plane(77).bombload*21
  assert.equal(strength,693)
  const t=table('air-bombardment')
  const col=t.columns.findIndex(c=>between(strength,c.bomb))
  assert.equal(col,t.columns.length-1)
  const rows=t.groups.find(g=>g.targets.includes('combat-units')).rows
  const hits=roll=>rows.find(r=>between(roll,r.dice[col])).result
  assert.deepEqual([hits(11),hits(15),hits(66)],[4,4,7])
  assert.ok(1+2<=hits(15),'infantry plus guns fit under §41.31')
})

function position(){
  const c={group:3,scenario:'operation-crusader',phase:'air',stage:3,turn:57,side:'axis',
    logs:[],effects:[],view:{weather:'normal',pieces:{},initiative:'cw'},
    roll:()=>3,emit:x=>c.logs.push(x),effect:x=>c.effects.push(x)}
  c.air=air.create(c)
  // A controlled mid-campaign state. A scenario's very first stage has
  // no maintenance. Use the same date and make the start one stage prior.
  c.air.start--
  const h='C4029'
  const pieces=c.view.pieces
  pieces.clowns={id:'clowns',side:'axis',nation:'de',kind:'combat',toe:6,location:{hex:'C4028'},unit_type:'Infantry Bn-Eq'}
  pieces.peterhead={id:'peterhead',side:'cw',nation:'cw',kind:'combat',toe:6,location:{hex:h},unit_type:'Infantry Bn-Eq'}
  pieces.aa={id:'aa',side:'cw',nation:'cw',kind:'combat',toe:6,location:{hex:h},unit_type:'Anti-Aircraft',weapons:[{weapon:'Light AA (Bofors 40mm)',points:6}]}
  function squad(side,i,nation,model,base,qty,pilots=[]){
    const q=c.air[side].squadrons[i]
    return Object.assign(q,{nation,model,base,qty,ready:qty,fuelled:qty,armed:qty,pilots})
  }
  c.air.axis.squadrons=[
    squad('axis',0,'de',65,'C4414',12,[6,4,3,2,1,1]),
    squad('axis',1,'it',45,'C4414',9,[2,2,1,1]),
    squad('axis',2,'de',77,'C4414',12),
    squad('axis',3,'de',77,'C4414',12),
    // §§43.11–13. Of 96 level bombers keep 72 off-map, 48 in Crete.
    ...Array.from({length:6},(_,i)=>squad('axis',i+4,'de',77,i<4?'Crete':'Sicily',12))
  ]
  c.air.cw.squadrons=[
    squad('cw',0,'cw',5,'C4807',12,[2,2,2,3,3,1]),
    squad('cw',1,'cw',5,'C4807',12,[4,3,2,2,2,1])
  ]

  const stock=()=>({fuel:100,ammo:100,stores:100,water:100})
  const state=base=>({dumps:{[base]:stock()},units:{},pipe:{},trucks:[],dummies:[]})
  c.logistics={axis:state('C4414'),cw:state('C4807')}
  c.logistics.cw.dumps[h]={fuel:0,ammo:24,stores:0,water:0}
  assert.ok(air.validate(c.air))
  return c
}

// The planes that meet are paired as printed: neither side gives an order.
function settle(c){
  assert.equal(c.air.joined,true)
  c.phase='scramble'
  for(const side of ['axis','cw']){
    Object.assign(c,{side,lastSide:side==='cw'})
    air.finish(c)
  }
  c.phase='air'
}

function flight(c,index,size){
  const wing=c.air[c.side]
  const q=wing.squadrons[index]
  air.act(c,'sector.C4029')
  if(size)air.act(c,'size.'+size)
  const role=q.model===77?'pin':'escort'
  const cmd=q.id+'.'+role+'.day.C4029'+(size?'.'+size:'')
  assert.ok(air.options(c).some(x=>x.id===cmd),cmd)
  air.act(c,cmd)
  const f=wing.orders.at(-1)
  assert.deepEqual([f.id,f.h,f.mission],[q.id,'C4029',role])
  return f.count
}

// Fix the number sent by varying the second squadron's readiness. Keep
// both flights on the same target and mission so they form a single group.
function twoBomberFlights(c,size,dice){
  const q=c.air.axis.squadrons[3]
  Object.assign(q,{ready:size-12,armed:size-12,fuelled:size-12})
  assert.ok(air.validate(c.air))
  c.roll=max=>{
    const n=dice.shift()??max
    assert.ok(n>=1&&n<=max)
    return n
  }
  air.begin(c)
  assert.deepEqual([flight(c,2),flight(c,3)],[12,size-12])
  air.finish(c)
  c.side='cw'
  c.lastSide=true
  air.begin(c)
}

test('4:14:54 | a Hurricane pilot rated two against a formation of Ju 88Ds',()=>{
  for(const [size,first,reply,losses] of [
    [24,13,66,[0,1]],[24,14,15,[1,0]],[24,14,16,[0,0]],
    [17,13,66,[0,0]],[18,13,66,[0,1]]
  ]){
    const c=position()
    delete c.view.pieces.aa
    assert.equal(c.air.cw.squadrons[0].pilots[0],2)
    const pair=n=>[Math.floor(n/10),n%10]
    twoBomberFlights(c,size,[...pair(first),...pair(reply)])
    assert.equal(flight(c,0,1),1)
    air.finish(c)
    settle(c)
    assert.deepEqual([c.air.axis.losses,c.air.cw.losses],losses)
  }
})

test('4:18:48 | four guns need the second complete dozen to destroy a bomber on 46',()=>{
  for(const [n,lost] of [[22,0],[23,0],[24,1]]){
    const c=position(),h='C4029'
    const guns=c.view.pieces.aa
    guns.toe=guns.weapons[0].points=4
    // Same 46 and abort check at 11. Only a kill needs a target roll.
    twoBomberFlights(c,n,[4,6,1,1,...(lost?[1]:[]),1,5])
    air.finish(c)
    assert.equal(c.air.axis.losses,lost)
    assert.equal(c.logistics.cw.dumps[h].ammo,16)
    assert.ok(c.logs.includes(h+' · 4 AA vs Axis pin · '+lost+' down, 0 aborted (§46.3)'))
    assert.ok(c.logs.some(x=>x.includes((n-lost)*33+' bomb points')))
  }
})

test('4:20:13, 4:22:30 | twenty-one bombers can pin four to seven infantry targets',()=>{
  for(const [roll,hits] of [[11,4],[15,4],[66,7]]){
    const c=position(),p=c.view.pieces
    delete p.aa
    // The two filmed targets cannot distinguish four from seven hits.
    // Use eight small infantry targets in this separate module control.
    p.peterhead.toe=1
    for(let i=1;i<8;i++){
      const id='foot'+i
      p[id]={...p.peterhead,id}
    }
    twoBomberFlights(c,21,[Math.floor(roll/10),roll%10])
    air.finish(c)
    const pins=c.effects.filter(e=>e.kind==='pin')
    assert.equal(pins.length,hits)
    assert.equal(new Set(pins.map(e=>e.piece)).size,hits)
    assert.ok(pins.every(e=>p[e.piece].side==='cw'&&e.amount===1))
    assert.ok(c.logs.some(x=>x.includes('693 bomb points, '+hits+' pinned')))
  }
})

// One possible completion of the unreported dice. It is not a transcript
// of the off-camera combats. Preserve the reported tens, kills and survivors.
function diceForRaid(abort){
  const dice=[]
  for(let i=0;i<21;i++){
    if(i===12)dice.push(1,1) // Italian 11. The Hurricane cannot fire back.
    else if(i===7)dice.push(6,6,4,6) // 6x and 4x. The second dice are controls.
    else if([4,5,13,14,15].includes(i))dice.push(6,6,1,1) // 2 German, 3 CW kills
    else dice.push(6,6,6,6)
  }
  dice.push(6,6,6,6,6,6) // extra Hurricanes, Germans have already fired
  dice.push(6,6,6,6,6,6,1,1,6,6,1,1) // bomber duels, last two down
  dice.push(4,6) // reported bomber flak
  if(abort)dice.push(4,6,1,1) // EK.3, independent abort roll then two selections
  else dice.push(1,1,1) // first account, no abort, one selection
  dice.push(1,1,1,5) // fighter miss, bombing 15
  dice.push(6,6,6,6,6,6,6,6,2) // recovery, one CW pilot survives on 2
  dice.push(1,1,1,1,1,1) // German refit 1, five other controlled rolls
  return dice
}

for(const divided of [false,true])for(const abort of [false,true])test('3:58:28–4:29:45 | Peterhead patrols, bombing and maintenance · '+(abort?'EK.3':'first account')+(divided?' · divided 5+1':' · full AA'),()=>{
  const c=position()
  const dice=diceForRaid(abort),limits=[]
  c.roll=max=>{
    limits.push(max)
    const d=dice.shift()
    assert.ok(d>=1&&d<=max,'unexpected roll '+limits.length)
    return d
  }
  air.begin(c)
  assert.deepEqual([2,3,0,1].map(i=>flight(c,i)),[12,12,12,9])
  air.finish(c)
  // 3:50:01, §33.0 F.1–7. Assignment is private until both plots close.
  assert.equal(c.air.axis.orders.length,4)
  assert.ok(!c.logs.some(x=>x.includes('§37.13')||x.includes('§45.22')))
  c.side='cw'
  c.lastSide=true
  air.begin(c)
  // §39.16 permits a split. This order pairs a grade 4 Hurricane with
  // an unrated Bf 109E and keeps the first three attacking pilots at +2.
  assert.deepEqual([flight(c,0,7),flight(c,1),flight(c,0)],[7,12,5])
  assert.deepEqual(c.air.cw.squadrons[0].pilots.slice(0,3),[2,2,2])
  assert.equal(c.air.cw.squadrons[1].pilots[0],4)
  assert.equal(c.air.axis.squadrons[0].pilots[7]??0,0)
  if(divided){
    // The correction calls for a split but gives no sizes. 5+1 is a
    // controlled reading of the attack with the same die stream.
    for(const choice of ['aa.plan','aa.site.C4029','aa.split.1'])air.act(c,choice)
    const sealed=JSON.parse(JSON.stringify(c.air))
    assert.ok(air.validate(sealed))
    assert.deepEqual(sealed.cw.fighterReserve,{C4029:1})
    c.air=sealed
  }
  air.finish(c)
  settle(c)
  assert.equal(c.air.cw.fighterReserve,undefined)
  assert.equal(dice.length,0)
  assert.deepEqual(limits.filter(n=>n!==6),abort?[22,21]:[22],'22 bombers remained for flak')
  const {axis,cw}=c.air
  assert.deepEqual([axis.sorties,cw.sorties],[45,24])
  // Deployment, combat, flak, mission, return and refit are separate
  // events even though some share a single player control.
  const segments=['§37.13','§45.22',' AA vs ','bomb points, 2 pinned',' flown, ',' maintenance · ']
  let last=-1
  for(const marker of segments){
    const index=c.logs.findIndex(x=>x.includes(marker))
    assert.ok(index>last,'missing or early '+marker)
    last=index
  }
  assert.deepEqual(c.logs.filter(x=>x.includes('§37.13')).map(x=>x.split(' · ')[1]),
    ['Axis counters','Commonwealth counters'])
  assert.equal(c.logs.filter(x=>x.includes(' flown, ')).length,7)
  assert.deepEqual([axis.orders,cw.orders],[[],[]])
  assert.deepEqual([axis.losses,cw.losses],[6,3])
  const roster=q=>[q.qty,q.ready,q.fuelled,q.armed,q.flying]
  assert.deepEqual(axis.squadrons.slice(0,4).map(roster),[
    [12,10,12,12,0],[6,5,6,6,0],[9,8,9,9,0],[12,10,12,12,0]
  ])
  assert.deepEqual(cw.squadrons.map(roster),[[10,10,10,10,0],[11,11,11,11,0]])
  assert.deepEqual(c.logs.filter(x=>x.includes('AA vs')),[
    'C4029 · '+(divided?5:6)+' AA vs Axis pin · 1 down, '+(abort?1:0)+' aborted (§46.3)',
    'C4029 · '+(divided?1:6)+' AA vs Axis fighter · 0 down, 0 aborted (§46.3)'
  ])
  assert.ok(c.logs.some(x=>x.includes((abort?660:693)+' bomb points, 2 pinned')))
  assert.deepEqual(c.effects,[
    {kind:'bombed',amount:1,hex:'C4029'},
    {kind:'pin',piece:'peterhead',amount:1},
    {kind:'pin',piece:'aa',amount:1}
  ])
  assert.equal(c.logistics.cw.dumps.C4029.ammo,divided?12:0,'Divided guns pay once, full fire pays per group')
  assert.deepEqual(c.logistics.axis.dumps.C4414,{fuel:36,ammo:70,stores:92,water:96})
  const refit=table('aircraft-refit').by_squadron.find(r=>between(1+1,r.die))
  assert.equal(refit.percent_refitted,80)
  assert.equal(axis.squadrons[0].ready,Math.ceil(12*refit.percent_refitted/100))
  assert.deepEqual(axis.queue,[])
  assert.deepEqual(cw.queue,[{id:'C2',plane:false,pilot:1,due:174}])
  // Reopen the support record. Check the third stage after the raid
  // directly, without simulating intervening land operations.
  c.air=JSON.parse(JSON.stringify(c.air))
  assert.ok(air.validate(c.air))
  c.turn=58
  c.stage=2
  air.begin(c)
  assert.equal(c.air.cw.queue.length,1)
  c.stage=3
  air.begin(c)
  assert.deepEqual(c.air.cw.queue,[])
  assert.deepEqual(c.air.cw.squadrons[1].pilots,[4,3,2,2,2,1])
})

test('4:14:36 | three surplus Hurricanes may concentrate on one bomber, or spread out',()=>{
  for(const focus of [true,false]){
    const c=position()
    delete c.view.pieces.aa
    c.roll=max=>max
    const available=id=>air.options(c).some(o=>o.id===id)
    air.begin(c)
    assert.equal(flight(c,2),12)
    air.finish(c)
    c.side='cw'
    c.lastSide=true
    air.begin(c)
    assert.ok(!available('fighters.focus'))
    assert.equal(flight(c,0,3),3)
    assert.ok(available('fighters.focus'))
    air.act(c,'fighters.focus')
    assert.ok(available('fighters.spread'))
    if(!focus)air.act(c,'fighters.spread')
    c.air=JSON.parse(JSON.stringify(c.air))
    assert.ok(air.validate(c.air))
    assert.equal(!!c.air.cw.concentrate,focus)
    assert.ok(!c.air.axis.concentrate)
    air.finish(c)
    settle(c)
    assert.equal(c.logs.some(t=>t.includes('3 spare fighters against one')),focus)
    assert.equal(c.air.cw.concentrate,undefined)
  }
})

test('4:08:04–4:10:11 | Bf 109E and Hurricane I direct fire cutoffs in native orders',()=>{
  function duel(grade,...dice){
    const c=position()
    delete c.view.pieces.aa
    // Exactly one against one. Commonwealth initiative breaks the tie.
    for(const [side,crew] of [['axis',[]],['cw',grade?[grade]:[]]]){
      const q=c.air[side].squadrons[0]
      c.air[side].squadrons=[Object.assign(q,{qty:1,ready:1,armed:1,fuelled:1,pilots:crew})]
    }
    assert.ok(air.validate(c.air))
    c.roll=()=>dice.shift()??6
    for(const side of ['axis','cw']){
      c.side=side
      c.lastSide=side==='cw'
      air.begin(c)
      assert.equal(flight(c,0),1)
      air.finish(c)
    }
    settle(c)
    return [c.air.axis.losses,c.air.cw.losses]
  }
  assert.deepEqual(duel(4,1,3,6),[0,1],'German first shot at 13')
  assert.deepEqual(duel(4,1,4,1,5,6),[1,0],'German 14 misses, British 15 hits')
  assert.deepEqual(duel(4,1,4,1,6),[0,0],'British 16 misses')
  assert.deepEqual(duel(4,6,6,4,6),[0,0],'reported tens with controlled ones')
  // With two unrated pilots, the Hurricane now fires first at -3.
  assert.deepEqual(duel(0,1,2),[1,0],'British 12 hits')
  assert.deepEqual(duel(0,1,3,2,2),[0,1],'British 13 misses, German 22 hits')
  assert.deepEqual(duel(0,1,3,2,3),[0,0],'German 23 misses')
})

test('4:03:48–4:08:04 | 24 Hurricanes pair once with 21 opponents before assigning three more attacks',()=>{
  // Controlled attack. Keep the displayed fighter types and counts.
  // Omit the bombers and AA, so no second combat can affect these losses.
  for(const [target,german,italian] of [
    ['strong',3,0],['weak',0,3],['strong-one',1,0],['weak-one',0,1]
  ]){
    const c=position()
    delete c.view.pieces.aa
    c.air.axis.squadrons.length=2
    for(const side of ['axis','cw'])for(const q of c.air[side].squadrons)q.pilots=[]
    assert.ok(air.validate(c.air))
    // 21 paired exchanges miss both ways. Each extra attack hits on 11.
    // If all target the same plane, the others cannot retarget after it falls.
    const dice=[...Array(21*4).fill(6),...Array(2*(german+italian)).fill(1)]
    c.roll=()=>dice.shift()??6
    air.begin(c)
    assert.deepEqual([flight(c,0),flight(c,1)],[12,9])
    air.act(c,'reply.weak')
    air.finish(c)
    c.side='cw'
    c.lastSide=true
    air.begin(c)
    assert.deepEqual([flight(c,0),flight(c,1)],[12,12])
    air.act(c,'double.'+target)
    c.air=JSON.parse(JSON.stringify(c.air))
    assert.ok(air.validate(c.air))
    assert.deepEqual([c.air.axis.reply,c.air.cw.double],['weak',target])
    air.finish(c)
    settle(c)
    assert.deepEqual([c.air.cw.losses,c.air.axis.losses],[0,german+italian])
    assert.deepEqual(c.air.axis.squadrons.map(q=>q.qty),[12-german,9-italian])
    assert.deepEqual([c.air.axis.reply,c.air.cw.double],[undefined,undefined])
    assert.equal(dice.length,0)
  }
})

test('4:19:41 | a bomber recall on contact needs three escorts against twelve enemy fighters',()=>{
  for(const [escort,opposition,condition,recalled] of [
    [2,12,'contact',0],[3,12,'contact',12],[3,12,'outnumbered',12],
    [3,3,'outnumbered',null],[3,3,'contact',12],[3,12,'cancel',null]
  ]){
    const c=position()
    delete c.view.pieces.aa
    c.roll=max=>max
    air.begin(c)
    assert.equal(flight(c,2),12)
    assert.equal(flight(c,0,escort),escort)
    air.act(c,'recall.0')
    air.act(c,'abort.'+(condition==='cancel'?'contact':condition)+'.12')
    if(condition==='cancel'){
      air.act(c,'recall.0')
      air.act(c,'abort.cancel')
    }
    c.air=JSON.parse(JSON.stringify(c.air))
    assert.ok(air.validate(c.air))
    air.finish(c)
    c.side='cw'
    c.lastSide=true
    air.begin(c)
    assert.equal(flight(c,0,opposition===12?undefined:opposition),opposition)
    air.finish(c)
    if(c.air.joined)settle(c)
    const events=c.logs.filter(x=>x.includes('recalled before combat'))
    assert.deepEqual(events,recalled===null?[]:['A3 · C4029 · '+recalled+' of 12 recalled before combat (§39.3)'])
    assert.equal(c.logs.some(x=>x.includes('396 bomb points')),recalled!==12)
    assert.equal(c.effects.some(x=>x.kind==='pin'),recalled!==12)
    assert.deepEqual([c.air.axis.losses,c.air.cw.losses],[0,0])
  }
})

test('4:19:41 | recalling before combat still consumes fuel and the bomb load',()=>{
  for(const recalled of [0,3,12]){
    const c=position()
    delete c.view.pieces.aa
    c.roll=max=>max
    air.begin(c)
    assert.equal(flight(c,2),12)
    if(recalled){
      air.act(c,'recall.0')
      air.act(c,'abort.now.'+recalled)
    }
    air.finish(c)
    c.side='cw'
    c.lastSide=true
    air.begin(c)
    air.finish(c)
    const expected=(12-recalled)*33
    assert.deepEqual(c.logs.filter(x=>x.includes('bomb points')).map(x=>x.split(' · ')[2]),
      expected?[expected+' bomb points, 1 pinned (§41.91)']:[])
    assert.deepEqual(c.logistics.axis.dumps.C4414,{fuel:72,ammo:88,stores:95,water:96})
    assert.equal(c.air.axis.sorties,12)
  }
})

test('4:05:44–4:07:31, 4:12:16 | the group 3 Commonwealth comparison excludes Malta',()=>{
  const c={group:3,scenario:'operation-crusader',turn:57,stage:3,phase:'air',side:'axis',
    roll:()=>3,view:{weather:'normal',pieces:{},initiative:'cw'}}
  const {cw,axis}=air.create(c)
  function totals(squadrons){
    return squadrons.reduce(([planes,ready,pilots],q)=>[
      planes+q.qty,ready+q.ready,pilots+q.pilots.length
    ],[0,0,0])
  }
  const onMalta=q=>q.base.startsWith('M')
  assert.deepEqual(totals(cw.squadrons.filter(q=>!onMalta(q))),[628,464,41])
  assert.deepEqual(totals(cw.squadrons.filter(onMalta)),[74,66,10])
  assert.deepEqual(totals(cw.squadrons),[702,530,51])
  assert.equal(axis.squadrons.filter(q=>q.nation==='de').flatMap(q=>q.pilots).filter(p=>p===6).length,1)
  assert.deepEqual([5,6,7,8,9].map(id=>plane(id).tacair),[4,4,6,8,8])
})

test('4:16:56–4:19:26 | gun priority and a fighter reserve survive a reload together',()=>{
  const h='C4029'
  // Isolate the fire decision with no opposing patrol. Both groups reach
  // the guns with twelve planes each, unlike the filmed encounter.
  function engage(orders,expected,ammo=24,multiple=true){
    const c=position()
    c.roll=max=>max
    c.logistics.cw.dumps[h].ammo=ammo
    air.begin(c)
    assert.equal(flight(c,2),12)
    if(multiple)assert.equal(flight(c,0),12)
    air.finish(c)
    c.side='cw'
    c.lastSide=true
    air.begin(c)
    for(const order of orders){
      for(const id of ['aa.plan','aa.site.'+h,'aa.'+order])air.act(c,id)
    }
    const loaded=JSON.parse(JSON.stringify(c.air))
    assert.ok(air.validate(loaded))
    if(orders.includes('order.fighter')&&!orders.includes('order.all')){
      assert.deepEqual(loaded.cw.flakOrder,{[h]:'fighter'})
      const bad=structuredClone(loaded)
      bad.cw.flakOrder[h]='pin'
      assert.throws(()=>air.validate(bad))
    }
    if(orders.includes('split.1'))assert.deepEqual(loaded.cw.fighterReserve,{[h]:1})
    c.air=loaded
    air.finish(c)
    const shots=c.logs.filter(x=>x.includes(' AA vs '))
    assert.deepEqual(shots.map(line=>line.split(' · ')[1]),expected.map(([n,key])=>n+' AA vs Axis '+key),orders.join(', '))
    const spent=2*expected.reduce((sum,[n])=>sum+n,0)
    assert.equal(c.logistics.cw.dumps[h].ammo,ammo-spent)
    assert.equal(c.air.cw.flakOrder,undefined)
    assert.equal(c.air.cw.fighterReserve,undefined)
  }
  engage([],[[6,'pin'],[6,'fighter']])
  engage(['order.fighter'],[[6,'fighter'],[6,'pin']])
  engage(['order.fighter','order.all'],[[6,'pin'],[6,'fighter']])
  engage(['order.only-fighter'],[[6,'fighter']])
  engage(['order.only-low'],[])
  engage(['order.fighter'],[[3,'fighter']],6)
  engage(['order.fighter','split.1'],[[6,'pin']],24,false)
  engage(['split.1'],[[5,'pin'],[1,'fighter']])
  engage(['order.fighter','split.1'],[[1,'fighter'],[5,'pin']])
  engage(['split.1','order.fighter'],[[1,'fighter'],[5,'pin']])
  engage(['split.1','order.fighter'],[[1,'fighter'],[5,'pin']],12)
  for(const ammo of [24,12]){
    engage(['split.2'],[[4,'pin'],[2,'fighter']],ammo)
    engage(['split.2','order.fighter'],[[2,'fighter'],[4,'pin']],ammo)
  }
  engage(['split.2'],[[3,'pin']],6)
  engage(['split.2','order.fighter'],[[2,'fighter'],[1,'pin']],6)
  engage(['split.2'],[],1)
})


test('§34.87 | the four weekly Cicogna deliveries cannot be collected twice',()=>{
  const c=position()
  c.air=air.create(c)
  const total=()=>c.air.axis.squadrons.filter(q=>q.model===55).reduce((n,q)=>n+q.qty,0)
  for(let turn=63;turn<=66;turn++){
    Object.assign(c,{turn,stage:1})
    const before=total()
    air.begin(c)
    assert.equal(total()-before,2)
    c.air=JSON.parse(JSON.stringify(c.air))
    air.begin(c)
    assert.equal(total()-before,2)
  }
})
