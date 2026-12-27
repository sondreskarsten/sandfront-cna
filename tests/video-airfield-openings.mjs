import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {currentAirOrder} from '../audit/2026-12-26-play/air-orders.mjs'
import {campaign,roundTrip} from './video-tools.mjs'

const original=JSON.parse(readFileSync(new URL('../audit/2026-12-26-play/open-choices-frozen.json',import.meta.url)))
const sha=text=>createHash('sha256').update(text).digest('hex')

// 1:58:15. Keep the original games with their original aircraft in replay.mjs.
// New games use the same orders except for two assignments that are no longer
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
