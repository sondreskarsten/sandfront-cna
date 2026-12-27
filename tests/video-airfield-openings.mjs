import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {currentAirOrder} from '../audit/2026-12-26-play/air-orders.mjs'
import {campaign,roundTrip} from './video-tools.mjs'

const original=JSON.parse(readFileSync(new URL('../audit/2026-12-26-play/order-of-play-frozen.json',import.meta.url)))
const sha=text=>createHash('sha256').update(text).digest('hex')

// 1:58:15. Keep the original games with their original aircraft in replay.mjs.
// New games use the same orders except for two assignments that are no longer
// offered after C3618 changes hands. Freeze these choices independently of the
// current computer player's ranking. Each trace includes the complete saves,
// views, acting sides, orders and responses for the first 48 decisions.
const starts=[
  ['campaign-game',29,
    '4b86e55195b25b7732e259e3baf5af53715bd7652a4b791f141c66dd4549f950',
    'acf298ef3261760a2688b9d71fdf196f60628314ee33e6d68218012c08381ffe',
    '82cc7cd0a779345c084f92f84074994b75fc255d6cbb7d42000b5a32776443df'],
  ['grazianis-offensive',28,
    '19506d917735ddf79b8f10aa6eb2e90c2ba543792d4424018b8d1c8960f9ab77',
    'd4333a9abc6291caf0df1abef8752221b11dca2c35c1720d8f7e04ce82f46987',
    '1b82dde75c150d345e5b0fb2ebf56c9122a6fbdfbf4c932977ff05b02faae258'],
  ['italian-campaign',28,
    '528141740f2f2341b0e2b27a76990334f360405ab115601bc2317ed208e95ab3',
    'e258621c3bb458e9999b52812aa3667c298927cb0255b4dc86b8749f2dc71e28',
    '4b491d967a72351dde4db7d22bb180b4b1230441dfa2704031f9641fab0a2151']
]

for(const [slug,axis,opening,trace,ending] of starts){
  test('1:58:15 | '+slug+' deploys at the corrected fields and plays 48 orders',t=>{
    const g=campaign(t,slug),trail=[]
    assert.equal(sha(g.save()),opening)
    const assignments=new Map([
      [axis,['A7.pin.day.D3701','A13.pin.day.D3701','2× Ba 65']],
      [axis+9,['C5.pin.day.C4120','C6.pin.day.C4120','2× Blenheim Mk. I']]
    ])
    for(let i=0;i<48;i++){
      const raw=g.view(),side=JSON.parse(raw).to_act,save=g.save()
      let order=original[slug][i].order
      if(assignments.has(i)){
        const [retired,id,flight]=assignments.get(i)
        assert.equal(order.campaign,retired)
        const menu=g.choices()
        assert.ok(!menu.some(c=>c.id===retired))
        assert.equal(JSON.parse(g.apply(side,JSON.stringify(order))).illegal.case,'48.0')
        assert.ok(g.save()===save && g.view()===raw,'refusal changed position or menu')
        assert.equal(menu.find(c=>c.id===id)?.title,'Bomb troops · '+flight)
        order=currentAirOrder(order)
        assert.deepEqual(order,{campaign:id})
      }
      const events=g.apply(side,JSON.stringify(order))
      assert.ok(JSON.parse(events).ok,slug+' decision '+i)
      trail.push([side,order,sha(save),sha(raw),sha(events)])
    }
    assert.equal(sha(JSON.stringify(trail)),trace)
    assert.equal(sha(g.save()),ending)
    roundTrip(g)
  })
}
