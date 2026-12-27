import {test} from 'node:test'
import assert from 'node:assert/strict'
import {campaign,issue,reopen,view} from './video-tools.mjs'

test('§53.31 | surrender after a forced retreat into salt marsh depends on nearby combat units',t=>{
  const from='C0127',marsh='C0128',rider='unit:cw:3-cldgds'
  const setup=JSON.parse(campaign(t,'grazianis-offensive',23n).save())
  // Bring an infantry battalion and its truck park to Siwa. The live
  // motorisation order splits the carrier and assigns its fuel.
  setup.clock.phase='organisation'
  setup.sandfront.queue=[{phase:'logistics',side:'cw',turn:1,stage:1,lastSide:true,started:true}]
  setup.pieces[rider].location={hex:from}
  const army=setup.sandfront.logistics.cw
  army.trucks.find(x=>x.id==='T23').hex=from
  army.dumps[from]={water:20,fuel:50,stores:0,ammo:0}
  const g=reopen(t,JSON.stringify(setup))
  issue(g,'cw',{campaign:'mount-'+rider+'-T23'})
  const carrier=g.state.logistics.cw.trucks.find(x=>x.rider===rider)
  assert.deepEqual([carrier.count,carrier.fuel,view(g).pieces[rider].motorised],[6,36,6])

  // Isolate the retreat decision. The rider cannot count as its own
  // rescue party, and a distant enemy cannot take prisoners here.
  const saved=JSON.parse(g.save())
  Object.assign(saved.clock,{phase:'movement-combat',half:'A',segment:'close-assault'})
  saved.sandfront.queue=[]
  saved.pending={'forced-retreat':{side:'cw',pieces:[rider],hexes:1,from:['C0126'],
    reason:'assault-result',raw:30,read:20,overrun:false}}
  for(const [enemy,relief,taken] of [['C0126',false,true],['C0126',true,false],['C0123',false,false]]){
    const s=structuredClone(saved)
    s.pieces['unit:it:1-saharan-libyan-bn'].location={hex:enemy}
    if(relief)s.pieces['unit:cw:1-krrc'].location={hex:from}
    const battle=reopen(t,JSON.stringify(s))
    const events=issue(battle,'cw',{retreat:{path:[marsh]}})
    const after=JSON.parse(battle.save()),cw=after.sandfront.logistics.cw
    const truck=cw.trucks.find(x=>x.id===carrier.id)
    assert.deepEqual([truck.hex,truck.abandoned,truck.count,truck.fuel,truck.cp],[marsh,'1.1',6,30,3])
    assert.equal(truck.attached,null)
    assert.equal(truck.rider,undefined)
    assert.equal(cw.units[rider].carrier,undefined)
    assert.deepEqual(cw.dumps[from],army.dumps[from])
    assert.equal(events.some(e=>e.surrendered?.pieces.includes(rider)),taken)
    assert.equal(after.prisoners?.axis?.[marsh]??0,taken?6:0)
    const p=view(reopen(t,battle.save())).pieces[rider]
    assert.deepEqual(p.location,taken?'eliminated':{hex:marsh})
    assert.equal(p.toe,taken?0:6)
    assert.equal(p.motorised??0,0)
  }
})
