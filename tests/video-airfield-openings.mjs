import {test} from 'node:test'
import {gunzipSync} from 'node:zlib'
import {priorBookings} from '../audit/2026-12-26-play/prior-bookings.mjs'
import {priorGunRooms} from '../audit/2026-12-26-play/prior-gun-rooms.mjs'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {currentAirOrder} from '../audit/2026-12-26-play/air-orders.mjs'
import {campaign,reopen,roundTrip} from './video-tools.mjs'

const original=JSON.parse(readFileSync(new URL('../audit/2026-12-26-play/open-choices-frozen.json',import.meta.url)))
const sha=text=>createHash('sha256').update(text).digest('hex')

// 1:58:15. Keep the original games with their original aircraft in replay.mjs.
// Corrected games use the same orders except for two assignments no longer
// offered after C3618 changes hands. Freeze these choices independently of the
// current computer player's ranking. Each trace includes the complete saves,
// views, acting sides, orders and responses for the first 48 decisions.
const starts=[
  ['campaign-game',29,
    '77d90f20d6553c3146ece7d38892217433dc597a72b91f2626f45fbadeecf441',
    '9662c4ea7ae9008a48193cd1f23753dd236d13f946dd006dcb57450dcbac8d89',
    '81987c7b470332bfa34f4568b7a13fb6c9a90eeb69062f6331bebcd7cc957321'],
  ['grazianis-offensive',28,
    '65790cad5bf2682f6b80bccf19d14518eda89c663151c5489a80ec554e8987e0',
    '1447ecf0338610f83206ad0d6eeb53922b741f73a3096b5d974826a09bb52d0d',
    '37b0b636ffd84e9162eed6fe37e08ad837b8355a1f359b87b65e7a770bc1d2a7'],
  ['italian-campaign',28,
    '317d8423f21893847ac6c7c68aa7f280347b19ac1fb6ef9cb7423bfd71d3988d',
    '09564eb539319fff536e7f8b20636a0050db3758c6fe7d52093dbb91ed614419',
    'dbe4e50da8d106e32d25688b2979c1bc9afe0d7ef7d3ddacc761add1e1e9cf9e']
]

const position=x=>[x.to_act,x.clock,x.support?.phase,x.pending&&Object.keys(x.pending)]
for(const [slug,axis,opening,trace,ending] of starts){
  test('1:58:15 | '+slug+' replays the corrected fields and a fresh deployment',t=>{
    // Seed 7 on dc60bd1. The earlier choices-* openings still place
    // C3618 on the Axis side and use the retired flight identifiers.
    const saved=gunzipSync(readFileSync(new URL('./fixtures/airfield-openings/'+slug+'.json.gz',import.meta.url))).toString()
    assert.equal(sha(saved),opening)
    const legacy=reopen(t,saved)
    assert.equal(legacy.save(),saved)
    const g=campaign(t,slug),trail=[]
    const state=JSON.parse(g.save()), {air,queue}=state.sandfront
    assert.equal(state.ruleset['R-072'],2)
    assert.equal(state.rule_reference.rulings.F206,'B')
    assert.deepEqual(queue.filter(x=>x.phase==='axis-rail').map(x=>x.side),['axis'])
    const rail=queue.findIndex(x=>x.phase==='axis-rail')
    assert.deepEqual(queue.slice(rail-1,rail+2).map(x=>x.phase),['convoys','axis-rail','lanes'])
    assert.equal(air.axis.bases.C3618,undefined)
    assert.equal(air.cw.bases.C3618.capacity,1)
    assert.equal(air.cw.bases.E2212,undefined)
    assert.equal(air.cw.bases.E3212.capacity,6)
    assert.equal(air.cw.bases.E1730.capacity,6)
    assert.deepEqual(['M0802','M0704','M0604','M0505'].map(h=>air.cw.bases[h].capacity),[0,5,0,0])
    assert.deepEqual(['Tripolitania','Tripoli','Gabes','Tunis'].map(h=>air.axis.bases[h].aa),[10,26,10,15])
    assert.equal(air.cw.squadrons.find(q=>q.id==='C5').base,'C3618')
    const assignments=new Map([
      [axis,['A7.pin.day.D3701','A13.pin.day.D3701','2× Ba 65']],
      [axis+9,['C5.pin.day.C4120','C6.pin.day.C4120','2× Blenheim Mk. I']]
    ])
    for(let i=0;i<48;i++){
      const old=legacy.view(),v=JSON.parse(old),side=v.to_act
      const current=JSON.parse(g.view())
      assert.deepEqual(position(current),position(v),slug+' decision '+i)
      if(i>=15&&i<=26)assert.deepEqual(current.gun_room,{})
      const order=original[slug][i].order, actual=currentAirOrder(order)
      if(assignments.has(i)){
        const [retired,id,flight]=assignments.get(i)
        assert.equal(order.campaign,retired)
        for(const game of [legacy,g]){
          const menu=game.choices(),save=game.save(),raw=game.view()
          assert.ok(!menu.some(c=>c.id===retired))
          assert.equal(JSON.parse(game.apply(side,JSON.stringify(order))).illegal.case,'48.0')
          assert.ok(game.save()===save && game.view()===raw,'refusal changed position or menu')
          assert.equal(menu.find(c=>c.id===id)?.title,'Bomb troops · '+flight)
        }
        assert.deepEqual(actual,{campaign:id})
      }else assert.deepEqual(actual,order)
      const save=legacy.save(),raw=priorGunRooms(priorBookings(old,v,slug,i),v,slug,i)
      const events=legacy.apply(side,JSON.stringify(actual))
      assert.ok(JSON.parse(events).ok,slug+' archived decision '+i)
      const live=g.apply(side,JSON.stringify(actual))
      assert.ok(JSON.parse(live).ok,slug+' fresh decision '+i)
      // The new opening stocks lose one less fuel point to heat.
      // Bind the complete response in both runs, including the water issue.
      if(i===18){
        const heat=fuel=>({ok:[{campaign:'Water · 1034 points issued, 0 dry units.'},
          {campaign:'Heat · 5% lost, '+fuel+' fuel and 26 water.'}]})
        assert.deepEqual(actual,{campaign:'end'})
        assert.deepEqual(JSON.parse(events),heat(194))
        assert.deepEqual(JSON.parse(live),heat(193))
      }else assert.equal(live,events,slug+' response '+i)
      trail.push([side,actual,sha(save),sha(raw),sha(events)])
    }
    assert.equal(sha(JSON.stringify(trail)),trace)
    assert.equal(sha(legacy.save()),ending)
    roundTrip(legacy)
    roundTrip(g)
  })
}
