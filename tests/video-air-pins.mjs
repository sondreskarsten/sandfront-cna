import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game,LandOrders} from '../land-runtime.mjs'
import {view,issue,reopen,roundTrip} from './video-tools.mjs'

const rifle='unit:cw:1-krrc'
const move=(who,...path)=>({move:{pieces:[who],path}})
function opening(player,exert=false){
  const g=Game.combinedGame('grazianis-offensive',9n)
  try{
    LandOrders.deploy(g)
    for(let i=0;i<30;i++){
      const v=view(g)
      if(!v.support&&v.clock.segment==='movement'&&!v.pending)return JSON.parse(g.save())
      const order=v.pending?.['declare-zoc']?{'declare-zoc':{exerting:exert?['C4020']:[]}}
        :v.support?{campaign:'end'}
        :v.clock.phase==='initiative-declaration'?{'declare-initiative':{player_a:player}}:'pass'
      issue(g,v.to_act,order)
    }
    assert.fail('Movement did not open')
  }finally{g.free()}
}

// Peterhead is fictional. Apply its air-pin outcome to a six-point
// battalion in a deployed combined game. The aircraft are checked in
// video-air-combat. These land orders start with the pin already recorded.
function place(base,pinned,h='C2020'){
  const s=structuredClone(base),p=s.pieces[rifle]
  p.location={hex:h}
  p.contact=h==='C3921'
  for(const truck of s.sandfront.logistics.cw.trucks)if(truck.attached===rifle)truck.hex=h
  if(pinned)s.sandfront.pins=[rifle]
  s.weather='normal'
  return s
}

function refuse(g,actor,order){
  const before=g.save()
  const result=JSON.parse(g.apply(actor,JSON.stringify(order)))
  assert.equal(result.illegal?.case,'41.9',JSON.stringify(result))
  assert.equal(g.save(),before)
  return result.illegal.reason
}

function skip(g){
  const v=view(g),c=v.clock
  if(v.support)return issue(g,v.to_act,{campaign:'end'})
  if(v.pending?.['declare-zoc'])return issue(g,v.to_act,{'declare-zoc':{exerting:[]}})
  const skip={
    movement:'end-segment',
    'gun-positions':{'gun-positions':{forward:[]}},
    barrage:{barrage:{fires:[]}},
    'retreat-before-assault':'pass',
    'force-assignment':{'assign-forces':{assignments:[]}},
    'reserve-release':'pass'
  }
  return issue(g,v.to_act,c.segment?(skip[c.segment]??LandOrders.candidates(g,v)[0].order):'pass')
}

test('4:24:09–4:25:21 | half CPA applies to the acting side, a second-player air pin lasts through both halves',t=>{
  for(const player of ['cw','axis']){
    const start=opening(player),g=reopen(t,JSON.stringify(place(start,true)))
    const inA=player==='cw'
    assert.deepEqual(g.pinned,[rifle])
    assert.equal(view(g).pieces[rifle].toe,6)
    for(let step=0;step<60&&view(g).clock.stage===1;step++){
      const v=view(g),{half,segment}=v.clock
      assert.deepEqual(g.pinned,inA&&half==='B'?[]:[rifle])
      if(segment==='movement'&&v.to_act==='cw'&&!v.pending){
        assert.equal(half,inA?'A':'B')
        const at=v.pieces[rifle].location.hex
        if(at==='C2020'){
          assert.match(refuse(g,'cw',move(rifle,'C2019','C2018','C2017')),/past 5/)
          issue(g,'cw',move(rifle,'C2019','C2018'))
          assert.equal(view(g).pieces[rifle].cp_spent,5)
          assert.equal(view(g).pieces[rifle].toe,6)
          roundTrip(g)
        }
      }
      skip(g)
    }
    assert.equal(view(g).clock.stage,2)
    assert.deepEqual(g.state.pins,[])
    assert.equal(view(g).pieces[rifle].location.hex,'C2018')
  }
})

test('4:24:18, 5:06:05 | pin refuses both entry and exit, while ordinary contact costs two CP to break',t=>{
  const base=opening('cw',true)
  for(const [from,to] of [['C3922','C3921'],['C3921','C3922']]){
    for(const pin of [false,true]){
      const g=reopen(t,JSON.stringify(place(base,pin,from)))
      // C4020 already exerts a zone over C3921 at the opening declaration.
      const order=move(rifle,to)
      if(pin){
        assert.match(refuse(g,'cw',order),/cannot enter or leave/)
        assert.equal(view(g).pieces[rifle].location.hex,from)
      }else{
        const result=issue(g,'cw',order)
        const entry=from==='C3922'
        assert.equal(result.find(e=>e.moved).moved.cost,entry?8:6)
        assert.equal(result.find(e=>e['contact-broken'])?.['contact-broken'].cost,entry?undefined:2)
        assert.equal(view(g).pieces[rifle].location.hex,to)
      }
      roundTrip(g)
    }
  }
})
