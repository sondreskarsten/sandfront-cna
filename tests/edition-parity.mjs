import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {test} from 'node:test'
import {fileURLToPath} from 'node:url'
import {Game,LandOrders} from '../land-runtime.mjs'
import {issue,roundTrip} from './video-tools.mjs'

// R d7b9bb4. Compare the unmodified game and the same six observed
// overrides as the native profile. These are separate inputs to rules_hash.
const spi={
  version:'spi-1979',points:117,played:98,changes:[],F130:'A',F206:'B',
  hash:'99431f51dc252c9b768df55c5d50b086',projected:'e3db1fdad9de0f68323d506213568030',
  weapons:[8,48],fire:[1,0,5],actual:[0,0,1,1,1,1,1,1,2,9],basic:[0,1,1,1]
}
const vassal={...spi,version:'vassal-2.1.0',changes:['F130'],F130:'B',
  hash:'904ead70cb611e6edc8ec6dad490e5a6',projected:'9b6731a179a983e5ec7315fd13fc1cf6',
  fire:[80,23,480],actual:[0,0,50,60,90,100,120,140,150,850],basic:[70,1,1,1]}
const video={...spi,version:'valefisk-video'}

test('R | named editions, active hashes, §11.32 conversion and §15.26 differential',
  {skip:!process.env.SANDFRONT_RULES},()=>{
    const script=fileURLToPath(new URL('../audit/2026-12-28-versions/editions.R',import.meta.url))
    const out=execFileSync(process.env.RSCRIPT||'Rscript',['--vanilla',script],{encoding:'utf8'})
    const pin=execFileSync('git',['-C',process.env.SANDFRONT_RULES,'rev-parse','HEAD'],{encoding:'utf8'}).trim()
    if(pin==='3a7317f801a2e5466500f9679fcfa5083a1d14fc'){
      const archived={points:116,played:90,hash:'1d6948c3cda758a82ed768febd4cc245',
        projected:'2b07ad8d746573ffcabffa9edb979fcf'}
      assert.deepEqual(JSON.parse(out),[{...spi,...archived},{...vassal,...archived,
        hash:'71112c98fa3532b4f1685e28eec65f2e',projected:'9eb014c72e799fe51820bec291c719c8'},
        {...video,...archived}])
    }else assert.deepEqual(JSON.parse(out),[spi,vassal,video])
  })

test('Reference | relabelling a combined save does not select a different edition',()=>{
  const g=Game.combinedWithReadings('campaign-game',5n,true,{})
  try{
    const s=JSON.parse(g.save()),original=s.rule_reference
    assert.equal(original.version,spi.version)
    assert.equal(original.rules_hash,spi.projected)
    assert.notEqual(original.rules_hash,spi.hash)
    for(const entry of [video,vassal]){
      s.rule_reference={...original,version:entry.version,rules_hash:entry.projected,
        rulings:{...original.rulings,F130:entry.F130}}
      const copy=Game.load(JSON.stringify(s))
      try{
        assert.deepEqual(JSON.parse(copy.save()).rule_reference,original)
        roundTrip(copy)
      }finally{copy.free()}
    }
  }finally{g.free()}
})

// Isolated abstract-supply engagements as in rules-combat.mjs. Preserve
// the scenario weapons and vary only the committed strength in each series.
const a='unit:cw:1-6-rajrf',b='unit:cw:1-buffs',d='unit:it:viii-libyan-bn'
const target='C3823',assign=assignments=>({'assign-forces':{assignments}})
function position(ids,side='cw',guns=false){
  const g=Game.newGame('campaign-game',5n)
  let s
  try{LandOrders.deploy(g);s=JSON.parse(g.save())}finally{g.free()}
  for(const p of Object.values(s.pieces))if(p.location.hex)
    p.location.hex=p.side==='cw'?'D3615':'B1705'
  for(const id of [...ids,'supply:cw:1','supply:axis:1']){
    const p=s.pieces[id]
    p.location={hex:p.side==='cw'?'C3824':target}
    delete p.attached_to
  }
  s.clock={game_turn:1,stage:1,phase:'movement-combat',half:'A',
    segment:guns?'position-determination':'force-assignment'}
  s.player_a=side
  s.cycle=1
  s.pending={sealed:{step:guns?'gun-positions':'assign-forces',waiting:[side,side==='cw'?'axis':'cw']}}
  s.modules.loss_choices=false
  s.fortifications={}
  return s
}

test('Barrage and anti-armour | compare actual points and the same phasing die roll',t=>{
  const gun='unit:cw:4-rha',at='unit:it:1st-libyan-anti-tank-coy',tank='unit:cw:1-rtr'
  const s=position([at,tank],'axis')
  s.combat.forward=[at]
  const g=Game.load(JSON.stringify(s))
  t.after(()=>g.free())
  issue(g,'axis',assign([{piece:at,anti_armour:[{points:2,target:'C3824'}]}]))
  const events=issue(g,'cw',assign([{piece:tank,close_assault:[{points:7}]}]))
  const shot=events.find(e=>e['anti-armour'])['anti-armour']
  assert.deepEqual([shot.side,shot.reading,shot.shift],['axis',21,0])
  const h=Game.load(JSON.stringify(position([gun,d],'cw',true)))
  t.after(()=>h.free())
  issue(h,'cw',{'gun-positions':{forward:[gun]}})
  issue(h,'axis',{'gun-positions':{forward:[]}})
  const fire={piece:gun,target:'blind:C3823:infantry:1',points:6}
  issue(h,'cw',{barrage:{fires:[fire]}})
  const hit=issue(h,'axis',{barrage:{fires:[]}}).find(e=>e.barrage).barrage
  const observed=[shot.points,shot.damage,hit.points]
  assert.deepEqual(observed,spi.fire)
  assert.deepEqual(observed,video.fire)
  assert.notDeepEqual(observed,vassal.fire)
})

test('Assault | distinguish F130 from the separate weak-side floor discrepancy',()=>{
  const s=position([a,b,d])
  const seen=[[12,5],[6,5],[4,3],[5,4]].map(([attack,defence])=>{
    const game=Game.load(JSON.stringify(s))
    try{
      const rows=[{piece:a,close_assault:[{points:Math.min(attack,6),target}]}]
      if(attack>6)rows.push({piece:b,close_assault:[{points:attack-6,target}]})
      issue(game,'cw',assign(rows))
      issue(game,'axis',assign([{piece:d,close_assault:[{points:defence}]}]))
      const event=issue(game,'cw',{assault:{target}}).find(e=>e.assault)?.assault
      assert.ok(event)
      assert.deepEqual([event.attacker_raw,event.defender_raw],[attack,defence])
      return event.basic
    }finally{game.free()}
  })
  assert.deepEqual(seen.slice(0,2),spi.basic.slice(0,2))
  assert.notEqual(seen[0],vassal.basic[0])
  // Native flooring precedes the two-weak-sides exception. R returns
  // the raw pair unchanged when both sides are below ten.
  assert.deepEqual(seen.slice(2),[0,5])
  assert.deepEqual(spi.basic.slice(2),[1,1])
})
