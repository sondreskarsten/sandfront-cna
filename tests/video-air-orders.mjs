import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import '../land-runtime.mjs'

const {SandAir:air,SimData}=globalThis
const table=name=>JSON.parse(readFileSync(new URL('../vendor/cna/data/tables/'+name+'.json',import.meta.url)))
const choices=c=>air.options(c).map(o=>o.id)
function orders(c,...ids){
  for(const id of ids){
    assert.ok(choices(c).includes(id),'Unavailable order '+id)
    air.act(c,id)
  }
}

// Isolate the tutorial rules with two nearby airfields. The video gives
// no particular hexes or formations in these examples. Use a controlled
// mid-campaign date, no flak and deterministic dice at the module boundary.
const area='C4409'
function desk(){
  const c={scenario:'operation-crusader',group:3,phase:'air',turn:57,stage:3,
    side:'axis',logs:[],effects:[],view:{weather:'normal',initiative:'cw',pieces:{}},
    roll:max=>max,emit:x=>c.logs.push(x),effect:x=>c.effects.push(x)}
  c.air=air.create(c)
  c.air.start--
  const squad=(side,i,nation,model,base,qty)=>Object.assign(c.air[side].squadrons[i],{
    nation,model,base,qty,armed:qty,ready:qty,fuelled:qty,pilots:[]
  })
  c.air.axis.squadrons=[
    squad('axis',0,'de',65,'C4414',12),
    squad('axis',1,'it',45,'C4414',9),
    squad('axis',2,'de',77,'C4414',12),
    // §43 allocation. Keep three bomber units off map, two on Crete.
    squad('axis',3,'de',77,'Crete',12),squad('axis',4,'de',77,'Crete',12),
    squad('axis',5,'de',77,'Sicily',12)
  ]
  c.air.cw.squadrons=[squad('cw',0,'cw',5,'C4807',12),squad('cw',1,'cw',9,'C4807',12)]
  const stock=base=>({dumps:{[base]:{fuel:100,ammo:100,stores:100,water:100}},units:{},pipe:{},trucks:[],dummies:[]})
  c.logistics={axis:stock('C4414'),cw:stock('C4807')}
  const piece=(id,side,hex,toe,weapon)=>({id,side,nation:side==='cw'?'cw':'de',kind:'combat',toe,
    location:{hex},unit_type:weapon?'Tank Bn-Eq':'Infantry Bn-Eq',weapons:weapon?[{weapon,points:toe}]:[]})
  c.view.pieces={
    target:piece('target','cw','C4029',6),
    foot:piece('foot','cw',area,6),
    armor:piece('armor','cw',area,3,'Matilda'),
    axisTank:piece('axisTank','axis','C4028',8,'Pz IIIH')
  }
  assert.ok(air.validate(c.air))
  return c
}

function plan(c,side,...ids){
  c.side=side
  c.lastSide=side==='cw'
  air.begin(c)
  orders(c,...ids)
  air.finish(c)
  if(c.air.joined&&c.lastSide)settle(c)
}
// The planes that meet are paired as printed: neither side gives an order.
function settle(c){
  const phase=c.phase
  c.phase='scramble'
  for(const side of ['axis','cw']){
    Object.assign(c,{side,lastSide:side==='cw'})
    air.finish(c)
  }
  c.phase=phase
}
function resolve(c,...responses){
  assert.ok(c.air.placed)
  c.phase='scramble'
  plan(c,'axis')
  plan(c,'cw',...responses)
}


test('1:25:07 and 3:51:15 | the strategic and land-support charts count mission types differently',()=>{
  const rows=table('air-missions').rows
  const strategic=rows.filter(r=>r.kind==='strategic')
  const land=rows.filter(r=>r.kind==='land_support')
  assert.equal(strategic.length,9)
  assert.equal(land.length,23)
  const count=(side,theatre)=>strategic.filter(r=>r.side===side&&r.id.includes(theatre)).length
  assert.deepEqual(['cw','axis'].map(side=>[count(side,'convoy'),count(side,'malta')]),[[4,1],[1,3]])
  assert.deepEqual(['non-combat','fighter','bombing'].map(role=>land.filter(r=>r.role===role).length),[4,10,9])
  assert.equal(land.find(r=>r.id==='strafe-tanks').side,'cw')
  assert.equal(land.find(r=>r.id==='bomb-cw-ships').side,'axis')
  assert.equal(land.filter(r=>r.side==='both').length,21)
})

test('3:59:56–4:00:11 · §35.23 | readiness limits at GT62 and GT63, with reserve capacity counted separately',()=>{
  const rows=SimData.tables_01.tables.find(t=>t.id==='35.23').rows
  assert.deepEqual(rows.map(r=>r.slice(1)),[[9,3,12],[12,4,16],[12,4,16],[18,6,24]])
  const c=desk()
  for(const [side,i,turn,row] of [['axis',1,62,0],['axis',0,62,1],['cw',0,62,2],['cw',0,63,3]]){
    Object.assign(c,{side,turn})
    const q=c.air[side].squadrons[i]
    const [,ready,reserve,qty]=rows[row]
    // Ask the readiness service for the ceiling with the whole roster
    // available, including reserve. Do not fly an overstrength squadron.
    Object.assign(q,{qty,ready:qty,armed:qty,fuelled:qty})
    assert.equal(air.ready(c,q),ready)
    assert.equal(q.qty-air.ready(c,q),reserve)
  }
})


test('3:52:20 | a single reconnaissance die gains one per complete four survivors',()=>{
  const tableRows=table('air-reconnaissance')
  assert.equal(tableRows.planes_per_plus_one,4)
  for(const size of [3,4,7,8,11,12]){
    const c=desk(),rolls=[]
    c.roll=max=>{rolls.push(max);return 2}
    const split=size===12?[]:['size.'+size]
    plan(c,'axis','sector.'+area,...split,'A3.recon.day.'+area+(split.length?'.'+size:''))
    plan(c,'cw')
    assert.equal(c.air.axis.orders[0].count,size)
    resolve(c,'state.armor.2')
    assert.deepEqual(rolls,[6,6]) // one scouting roll, one refit
    const modified=2+Math.floor(size/4)
    const row=tableRows.rows.find(r=>r.roll.from<=modified&&r.roll.to>=modified)
    const seen=['No identification','Tank Bn-Eq 5','Tank Bn-Eq 5, Infantry Bn-Eq 6'][row.reveal]
    assert.ok(c.logs.some(m=>m.includes(seen+' (§42.27)')),c.logs.join('\n'))
    assert.equal(c.view.pieces.armor.toe,3)
  }
})

test('3:53:51 | fighters may remain on standby or intercept an actual raid, five succeeds and six fails',()=>{
  const threshold=table('scramble').rows.find(x=>x.distance.from===3&&x.distance.to===4)
  assert.equal(threshold.scramble,5)
  for(const response of [5,6,'stay']){
    const c=desk()
    plan(c,'axis','sector.'+area,'A3.pin.day.'+area)
    plan(c,'cw','sector.'+area,'C1.scramble.day.'+area)
    assert.equal(c.air.cw.sorties,0)
    let first=true
    c.roll=max=>{
      if(!first||response==='stay')return max
      first=false
      assert.equal(max,6)
      return response
    }
    resolve(c,'scramble.C1.'+(response==='stay'?'stay':area))
    assert.equal(c.air.cw.sorties,response==='stay'?0:12)
    assert.equal(c.logs.some(m=>m.includes('scramble succeeds')),response===5)
    assert.equal(c.logs.some(m=>m.includes('scramble fails')),response===6)
    assert.equal(c.logs.some(m=>m.includes('meet 12× Hurricane')),response===5)
    if(response==='stay')assert.equal(c.air.cw.squadrons[0].ready,12)
  }
})

test('3:55:32 | offensive patrols intercept a crossing flight, defensive patrols can decline combat',()=>{
  for(const kind of ['cap','escort']){
    const c=desk()
    plan(c,'axis','sector.'+area,'via.'+area,'sector.C4029','A3.pin.day.C4029')
    plan(c,'cw','sector.'+area,'C1.'+kind+'.day.'+area)
    assert.equal(c.logs.some(m=>m.includes(area+' · Commonwealth CAP intercepted flights to C4029')),kind==='cap')
    assert.equal(c.air.axis.sorties,12)
  }
  const c=desk()
  for(const [side,id] of [['axis','A1'],['cw','C1']]){
    plan(c,side,'sector.'+area,id+'.escort.day.'+area,'recall.0','abort.now.12')
  }
  assert.ok(c.logs.some(m=>m.includes('neither side starts air combat')))
  assert.ok(!c.logs.some(m=>m.includes('meet ')))
})

test('3:56:50 | only the Hurricane IID can strafe armour',()=>{
  const planes=SimData.aircraft.aircraft.filter(p=>p.configurations.some(f=>
    f.missions?.cap_or_strafe?.includes('strafe armor')))
  assert.deepEqual(planes.map(p=>p.name),['Hurricane Mk. IID'])
  const c=desk()
  c.side='cw'
  air.begin(c)
  orders(c,'sector.C4028')
  assert.ok(!choices(c).includes('C1.strafe-armor.day.C4028'))
  assert.throws(()=>air.act(c,'C1.strafe-armor.day.C4028'),/Unavailable/)
  orders(c,'C2.strafe-armor.day.C4028')
  assert.equal(c.air.cw.orders.at(-1).count,12)
})

function transport(){
  const c=desk()
  c.air.axis.squadrons[2].model=74
  // Isolate the flight rules. Ground clearance is stipulated for the
  // destination field and a known clear hex adjoining the origin field.
  c.airLandable=(id,h,drop)=>drop?h==='C4415':h==='C4108'
  const base={side:'axis',kind:'combat',nation:'de',location:{hex:'C4414'},toe:6,unit_type:'Infantry Bn-Eq'}
  const add=(id,changes={})=>{c.view.pieces[id]={...base,...changes,id}}
  add('rifles')
  add('motor',{motorised:6})
  add('unit:it:1-sahariano-camel-bn',{nation:'it',toe:5,id_code:'zz',unit_type:'Recce Bn-Eq'})
  add('unit:it:60th-bersaglieri-mitrg-coy',{nation:'it',toe:1,id_code:'aaa',unit_type:'Reconnaissance Company-Eq'})
  add('unit:de:i-kroh-bn',{id_code:'h'})
  return c
}


test('3:51:32 | unmounted infantry and motorcycle recce may fly, mounted infantry and camel recce may not',()=>{
  const h='C4108'
  for(const [piece,count] of [['rifles',6],['unit:it:60th-bersaglieri-mitrg-coy',1],['unit:de:i-kroh-bn',6]]){
    const c=transport()
    air.begin(c)
    orders(c,'sector.'+h)
    const prefix='A3.airlift.'+h+'.'
    for(const forbidden of ['motor','unit:it:1-sahariano-camel-bn']){
      assert.ok(!choices(c).includes(prefix+forbidden))
      assert.throws(()=>air.act(c,prefix+forbidden),/Unavailable/)
    }
    orders(c,prefix+piece)
    assert.equal(c.air.axis.orders.at(-1).count,count)
    air.finish(c)
    plan(c,'cw')
    assert.deepEqual(c.effects,[{kind:'airlift',piece,amount:1,hex:h}])
    assert.equal(c.air.axis.sorties,count)
  }
})

test('3:52:03 | twelve ready fighters transfer from C4414 to C4108',()=>{
  const c=desk(),q=c.air.axis.squadrons[0]
  assert.deepEqual([q.base,air.ready(c,q)],['C4414',12])
  plan(c,'axis','sector.C4108','A1.transfer.day.C4108')
  plan(c,'cw')
  assert.deepEqual([q.base,q.qty,q.flying,q.fuelled],['C4108',12,0,0])
  assert.equal(c.air.axis.sorties,12)
})

test('3:53:25 | six airborne TOE or thirty stores may reach a non-airfield hex by air',()=>{
  const h='C4415',piece='unit:de:i-kroh-bn'
  for(const drop of [true,false]){
    const c=transport()
    assert.equal(c.air.axis.bases[h],undefined)
    air.begin(c)
    orders(c,'grid.C','grid.C44','sector.'+h)
    assert.ok(!choices(c).some(id=>id.includes('.airlift.')||id.includes('.carry-stores.')))
    assert.throws(()=>air.act(c,'A3.airdrop.'+h+'.rifles'),/Unavailable/)
    orders(c,drop?'A3.airdrop.'+h+'.'+piece:'A3.drop-stores.day.'+h)
    air.finish(c)
    plan(c,'cw')
    if(drop){
      assert.equal(c.air.axis.sorties,6)
      assert.deepEqual(c.effects,[{kind:'airdrop',piece,amount:1,hex:h}])
    }else{
      assert.equal(c.air.axis.sorties,12)
      assert.equal(c.logistics.axis.dumps[h].stores,30)
    }
  }
})

test('4:04:28 | a Hurricane pilot transferring to a Beaufighter sits out three stages',()=>{
  const c=desk(),a=c.air.cw
  c.side='cw'
  a.squadrons[0].pilots=[4]
  a.squadrons[1].model=0
  assert.deepEqual(a.squadrons.map(q=>SimData.aircraft.aircraft[q.model].name),['Hurricane Mk. I','Beaufighter Mk. IF'])
  air.begin(c)
  orders(c,'pilots','pilot.C1.4','post.C2')
  const entry={from:'C1',to:'C2',rating:4,due:174}
  assert.deepEqual(a.training,[entry])
  for(const stage of [1,2,3]){
    Object.assign(c,{turn:58,stage})
    air.begin(c)
    assert.deepEqual(a.training,stage<3?[entry]:[])
    assert.deepEqual(a.squadrons.slice(0,2).map(q=>q.pilots),[[],stage<3?[]:[4]])
  }
})

function duel(c,roll){
  const dice=[1,3,roll] // d66 of 13, followed by the recovery die
  c.roll=max=>{assert.equal(max,6);return dice.shift()??6}
  for(const side of ['axis','cw']){
    const q=c.air[side].squadrons[0]
    c.air[side].squadrons=[Object.assign(q,{qty:1,ready:1,armed:1,fuelled:1})]
  }
  plan(c,'axis','sector.'+area,'A1.escort.day.'+area)
  plan(c,'cw','sector.'+area,'C1.escort.day.'+area)
  assert.equal(dice.length,0)
}

test('4:05:01 | a downed fighter on 1, its pilot alone on 2, neither on 3',()=>{
  for(const roll of [1,2,3]){
    const c=desk(),a=c.air.cw,q=a.squadrons[0]
    q.pilots=[4]
    duel(c,roll)
    assert.deepEqual([q.qty,q.pilots],[0,[]])
    const pending=roll===3?[]:[{id:'C1',plane:roll===1,pilot:4,due:174}]
    assert.deepEqual(a.queue,pending)
    for(const stage of [1,2,3]){
      Object.assign(c,{turn:58,stage,side:'cw'})
      air.begin(c)
      assert.deepEqual(a.queue,stage<3?pending:[])
      assert.deepEqual(q.pilots,stage===3&&roll<=2?[4]:[])
      assert.equal(q.qty,Number(stage===3&&roll===1))
    }
  }
})

test('4:02:44 | equal fighter counts and pilot grades leave the deciding shot to the initiative holder',()=>{
  for(const initiative of ['cw','axis']){
    const c=desk()
    c.view.initiative=initiative
    // Synthetic mirror matchup to eliminate all tactical and pilot
    // advantages. Neither aircraft has a rated pilot.
    c.air.axis.squadrons[0].model=c.air.cw.squadrons[0].model
    duel(c,3)
    for(const side of ['axis','cw']){
      const a=c.air[side]
      assert.equal(a.sorties,1)
      assert.equal(a.squadrons[0].qty,Number(side===initiative))
      assert.deepEqual(a.squadrons[0].pilots,[])
    }
  }
})

test('4:27:17–4:28:23 | borrowed support, separate refit and fuel ceilings, captured aircraft and repeat attempts',()=>{
  const chart=table('aircraft-refit').by_squadron
  const ready=(roll,qty)=>Math.ceil(qty*chart.find(r=>r.die.from<=roll&&roll<=r.die.to).percent_refitted/100)
  assert.deepEqual([1,2,3].map(n=>ready(n,12)),[12,10,9])
  for(const initial of ['normal','captured','busy','capacity']){
    const c=desk(),a=c.air.cw,[own,other]=a.squadrons,stock=c.logistics.cw.dumps.C4807
    // Keep both attempts in one game turn, clear of fresh arrivals.
    c.stage=2
    c.air.start--
    // Captured aircraft never provide their own support crew. The
    // Commonwealth squadron is already known to have the planes here.
    Object.assign(other,{ready:0,fuelled:0})
    if(initial!=='normal')Object.assign(other,{make:'de',model:65})
    if(initial==='busy')Object.assign(own,{ready:2,fuelled:4})
    if(initial==='capacity')a.bases.C4807.capacity=1
    let rolls=0
    c.roll=max=>{assert.equal(max,6);rolls++;return 1}
    plan(c,'axis')
    plan(c,'cw')
    if(initial==='normal'){
      assert.deepEqual([other.ready,other.fuelled,rolls,stock.stores],[12,12,1,97])
    }else if(initial==='busy'){
      // Of 16 refit slots, ten went to the home squadron. Of 16
      // refuelling slots, eight were already used.
      assert.deepEqual([own.ready,own.fuelled],[12,12])
      assert.deepEqual([other.ready,other.fuelled,rolls,stock.stores],[ready(3,6),8,2,97])
    }else if(initial==='capacity'){
      assert.deepEqual([other.ready,other.fuelled,rolls,stock.stores],[0,0,0,99])
    }else{
      // Roll 1 plus one for German aircraft (F116 A) plus one for
      // another squadron's crew. No second basic service bill.
      assert.deepEqual([other.ready,other.fuelled,rolls,stock.stores],[9,12,1,98])
      c.stage=3
      plan(c,'axis')
      plan(c,'cw')
      assert.deepEqual([other.ready,other.fuelled,rolls,stock.stores],[12,12,2,97])
    }
  }
})

test('4:28:31 | sandstorm counts ready aircraft in one hex, ignores the delta and unaffected sheets',()=>{
  for(const [base,sheet,pending] of [['C4807','C',5],['C4807','B',0],['E0126','E',0]]){
    const c=desk(),a=c.air.cw
    c.side='cw'
    c.view.weather={sandstorm:{sheets:[sheet]}}
    if(base!=='C4807')a.bases[base]={...a.bases.C4807,hex:base}
    for(const q of a.squadrons)q.base=base
    air.begin(c)
    // 24 ready in the hex costs ceil(24/5)=5, not 2 × ceil(12/5)=6.
    const pair=a.squadrons.slice(0,2)
    assert.deepEqual(pair.map(q=>q.base),[base,base])
    assert.equal(pair.reduce((n,q)=>n+q.ready,0),24-pending)
    assert.deepEqual(pair.map(q=>q.qty),[12,12])
  }
})

test('4:29:08 | optional §38.39 refit by individual aircraft, all 36 pairs per crew and nation',()=>{
  const limits=table('aircraft-refit').by_plane
  const outcomes=Array.from({length:36},(_,n)=>2+Math.floor(n/6)+n%6)
  const count=(nation,borrowed)=>{
    const {from,to}=limits[nation]
    const add=borrowed?limits.other_squadron_add:0
    return outcomes.filter(n=>n+add>=from&&n+add<=to).length
  }
  assert.deepEqual(['cw','de','it'].map(n=>[count(n,false),count(n,true)]),[[26,15],[21,10],[15,6]])

  // Choose the method through the initial air menu. The desk represents
  // a controlled start one stage earlier than the displayed combat.
  const opening=desk()
  opening.stage=2
  plan(opening,'axis','refit.method')
  plan(opening,'cw')
  assert.equal(opening.air.single,true)
  const saved=JSON.stringify(opening.air)
  for(const [nation,side,index,model] of [['cw','cw',0,5],['de','axis',0,65],['it','axis',1,45]]){
    for(const borrowed of [false,true]){
      let refitted=0
      for(let first=1;first<=6;first++){
        const c=desk()
        c.air=JSON.parse(saved)
        // As in the previous service test, captured aircraft must borrow
        // a crew. Their original nationality determines the threshold.
        const owner=borrowed?(side==='axis'?'cw':'axis'):side
        const q=c.air[owner].squadrons[borrowed?1:index]
        if(borrowed)Object.assign(q,{model,make:nation})
        assert.equal(q.model,model)
        q.ready-=6
        const ready=q.ready
        assert.ok(air.validate(c.air))
        const dice=Array.from({length:6},(_,n)=>[first,n+1]).flat()
        c.roll=max=>{
          assert.equal(max,6)
          assert.ok(dice.length)
          return dice.shift()
        }
        plan(c,'axis')
        plan(c,'cw')
        assert.deepEqual(dice,[])
        const gain=q.ready-ready
        assert.equal(gain,Math.min(6,Math.max(0,limits[nation].to-first-(borrowed?2:0))))
        refitted+=gain
      }
      assert.equal(refitted,count(nation,borrowed))
    }
  }
})

test('4:31:45 | a Bf 109E defensive patrol can reach 41 hexes but cannot launch to 42',()=>{
  for(const h of ['C0314','C0214']){
    const c=desk(),id='A1.escort.day.'+h
    c.view.pieces.foot.location.hex=h
    air.begin(c)
    orders(c,'sector.'+h)
    const alternative=air.options(c).find(o=>o.id==='A2.escort.day.'+h)
    assert.ok(alternative.detail.includes((h==='C0314'?41:42)+' hexes'))
    if(h==='C0314'){
      orders(c,id)
      assert.equal(c.air.axis.orders[0].count,12)
    }else{
      assert.ok(!choices(c).includes(id))
      assert.throws(()=>air.act(c,id),/Unavailable/)
      assert.equal(c.air.axis.orders.length,0)
    }
  }
})

test('4:31:56 | repair an existing airfield and construct a separate flying boat basin',()=>{
  for(const [h,kind,stages,fuel,stores] of [['C4414','repair',1,10,20],['D3714','basin',3,25,50]]){
    const c=desk(),a=c.air.axis
    c.phase='works'
    c.worksAllowed=()=>true
    c.view.pieces.eng={id:'eng',name:'Engineers',engineer:true,side:'axis',kind:'combat',
      unit_type:'Engineer battalion',equivalent:'battalion',location:{hex:h},toe:4}
    const stock=c.logistics.axis.dumps[h]={fuel,stores,water:0,ammo:0}
    if(kind==='repair'){
      assert.equal(a.bases[h].capacity,6)
      assert.ok(!choices(c).includes('airworks.repair.eng'))
      a.bases[h].capacity=5
    }else{
      assert.equal(a.bases[h],undefined)
    }
    orders(c,'airworks.'+kind+'.eng')
    assert.deepEqual([stock.fuel,stock.stores],[0,0])
    for(let i=1;i<=stages;i++){
      Object.assign(c,{turn:58,stage:i})
      c.view.workers_rested=['eng']
      // §24.11 counts the stage before opening the completed site.
      air.completeWorks(c,c.view,[])
      assert.equal(a.construction[0].left,stages-i)
      assert.equal(a.bases[h]?.capacity,kind==='repair'?5:undefined)
      air.completeWorks(c,c.view,[],true)
      if(i<stages)assert.equal(a.bases[h],undefined)
    }
    const field=a.bases[h]
    assert.deepEqual([field.water,field.capacity,field.maximum],kind==='repair'?[false,6,6]:[true,3,3])
  }
})

test('3:57:40, 4:03:48 | deployed counters announce class, then model and count, withholding pilot grades',()=>{
  for(const ace of [false,true]){
    const c=desk()
    if(ace)c.air.axis.squadrons[0].pilots=[6]
    plan(c,'axis','sector.'+area,'A1.escort.day.'+area,'sector.'+area,'A2.escort.day.'+area)
    assert.deepEqual(c.logs,['Axis · sealed air assignment 1','Axis · sealed air assignment 2'])
    plan(c,'cw','sector.'+area,'C1.escort.day.'+area)
    const reveal=c.logs.findIndex(m=>m.includes('(§45.22)'))
    assert.ok(reveal>2)
    assert.deepEqual(c.logs.slice(reveal-2,reveal+1),[
      area+' · Axis counters · fighter (§37.13)',
      area+' · Commonwealth counters · fighter (§37.13)',
      area+' · 12× Bf. 109E, 9× C.R. 32 meet 12× Hurricane Mk. I (§45.22)'
    ])
    assert.ok(!c.logs.slice(0,reveal+1).some(m=>/pilot|\+6/.test(m)))
  }
})

test('4:06:21 | two opposed flights launch their full twelve fighters with no rated pilots',()=>{
  const c=desk()
  // Keep one full squadron per side. Every plane has skill zero,
  // including the last aircraft in each flight. Sixes miss throughout.
  for(const side of ['axis','cw']){
    c.side=side
    const a=c.air[side]
    const q=a.squadrons[0]
    assert.deepEqual([q.qty,air.ready(c,q),q.pilots],[12,12,[]])
    a.squadrons=[q]
  }
  plan(c,'axis','sector.'+area,'A1.escort.day.'+area)
  plan(c,'cw','sector.'+area,'C1.escort.day.'+area)
  for(const side of ['axis','cw']){
    const a=c.air[side]
    assert.deepEqual([a.sorties,a.losses,a.squadrons[0].pilots],[12,0,[]])
  }
})

test('4:21:43 | a flying boat, reconnaissance aircraft, bomber and transport all fly without fighter pilots',()=>{
  // Controlled alternatives from one base. The two Italian types have
  // nine ready under the date limit. Only the Cant uses a water base.
  for(const [model,nation,mission,count] of [
    [58,'it','recon',9],[61,'it','recon',9],[77,'de','pin',12],[74,'de','airlift',6]
  ]){
    const c=transport(),a=c.air.axis,q=a.squadrons[2]
    q.model=model
    q.nation=nation
    if(model===58)a.bases.C4414.water=true
    assert.deepEqual(q.pilots,[])
    if(mission==='airlift'){
      plan(c,'axis','sector.C4108','A3.airlift.C4108.rifles')
      plan(c,'cw')
      assert.deepEqual(c.effects,[{kind:'airlift',piece:'rifles',amount:1,hex:'C4108'}])
    }else{
      air.begin(c)
      orders(c,'sector.'+area,'A3.'+mission+'.day.'+area)
      assert.equal(a.orders[0].count,count)
      air.finish(c)
      plan(c,'cw')
      if(c.air.placed){
        if(mission==='recon')resolve(c,'state.armor.2')
        else resolve(c)
      }
    }
    assert.deepEqual([a.sorties,q.pilots],[count,[]])
  }
})
