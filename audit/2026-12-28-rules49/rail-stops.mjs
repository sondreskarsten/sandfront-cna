// At the first rail window of the Graziani scenario, isolate destination
// capacity. The two edited garrisons use existing friendly counter IDs only.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {Game,LandOrders} from '../../land-runtime.mjs'
const digest=text=>createHash('sha256').update(text).digest('hex')
const prior=process.argv.includes('--prior')
const read=g=>JSON.parse(g.view())
const ids=['supply:cw:1','supply:cw:2']
const quote=(g,pieces=ids)=>JSON.parse(g.reachable('cw',JSON.stringify(pieces),'rail')).ok
function order(g,pieces,path,stops=[],blocked=false){
  const copy=g.fork()
  try{
    const before=digest(copy.save())
    const command=JSON.stringify({rail:{pieces,path,stops}})
    const preview=JSON.parse(copy.preview('cw',command))
    assert.equal(digest(copy.save()),before)
    const reply=JSON.parse(copy.apply('cw',command))
    assert.deepEqual(reply,preview)
    if(blocked){
      assert.equal(reply.illegal?.case,'32.1x')
      assert.equal(digest(copy.save()),before)
    }else{
      assert.ok(reply.ok,JSON.stringify(reply))
      const saved=copy.save(),again=Game.load(saved)
      try{assert.equal(digest(again.save()),digest(saved))}finally{again.free()}
    }
    return [reply,digest(copy.save())]
  }finally{copy.free()}
}
const g=Game.newGame('grazianis-offensive',53n)
try{
  LandOrders.deploy(g)
  assert.ok(JSON.parse(g.apply('axis',JSON.stringify({'declare-initiative':{player_a:'axis'}}))).ok)
  for(let n=0;read(g).clock.phase!=='rail';n++){
    assert.ok(n<80)
    const v=read(g),side=v.to_act
    // Explicit quiet half-turns keep this independent of commander ranking.
    const pick={
      movement:'end-segment',
      'position-determination':{'gun-positions':{forward:[]}},
      barrage:{barrage:{fires:[]}},
      'force-assignment':{'assign-forces':{assignments:[]}}
    }[v.clock.segment]??'pass'
    const result=JSON.parse(g.apply(side,JSON.stringify(pick)))
    assert.ok(result.ok,JSON.stringify({clock:v.clock,pick,illegal:result.illegal}))
  }
  const saved=g.save(),full=quote(g)
  assert.equal(full.length,40)
  const west=['supply:cw:10','supply:cw:12']
  const westward=quote(g,west)
  assert.equal(westward.length,prior?40:39)
  const recorded={
    before:digest(saved),
    east:digest(JSON.stringify(full)),
    west:digest(JSON.stringify(westward.filter(q=>q.hex!=='D3714'))),
  }
  const routes=h=>full.find(x=>x.hex===h).path
  const stop='E3001',city='E3613'
  const fixture=JSON.parse(saved)
  // One real and one dummy on the clear station. Alexandria starts with
  // two real supply units. Raise that to four with a second pair.
  for(const [n,hex] of [[1,stop],[2,city]]){
    fixture.pieces['supply:cw:dummy-'+n].location={hex}
    fixture.pieces['supply:cw:'+(n+2)].location={hex}
  }
  const populated=Game.load(JSON.stringify(fixture))
  try{
    const legal=full.filter(r=>r.hex!==stop&&r.hex!==city)
    assert.deepEqual(quote(populated),prior?full:legal)
    assert.deepEqual(quote(populated,ids.slice(0,1)),full)
    for(const h of [stop,city]){
      const path=routes(h)
      order(populated,ids,path,[],true)
      order(populated,ids.slice(0,1),path)
      const [events,hash]=order(populated,ids,path,[{at:path.at(-2),off:[ids[0]]}])
      assert.deepEqual(events.ok.map(x=>x.railed.to),[path.at(-2),h])
      recorded[h]=hash
    }
    const beyond=routes('E3002')
    assert.ok(beyond.includes(stop))
    const [events,hash]=order(populated,ids,beyond)
    assert.equal(events.ok[0].railed.to,'E3002')
    recorded.through=hash
  }finally{populated.free()}
  assert.equal(digest(g.save()),recorded.before)
  // Captured on 561404b using packaged 82d2f347. The original westward
  // list includes a false endpoint, so pin its other 39 quotes separately.
  assert.deepEqual(recorded,{
    before:'73e45639d6a8720daff4431b0d87b469f32b34f1d8ac57ac6d26e5b28295aad0',
    east:'dd24589861a90cb89da1a5d903c3a115f317e49c7bd450ecd53ce48261ec6ac1',
    west:'7ac099f19b0a49a1115ede4f87e947560aee645585d69fa1518a3ad977c3f427',
    E3001:'2b1955123e90905764be7e4fc18c8dbc4a62954800d8d48af65725716e42fcfe',
    E3613:'58c3ee6a049daebd0f89d2de693ac34ffb4ef11f84059576461e8fdfbbd12484',
    through:'13b4fc4426e2dec324bd15e86f7b7ae2781eba6e82b7b9c3f133c625fabcce2c'
  })
  console.log('Verified 79 original routes, mixed real and dummy capacity, through and stop saves')
}finally{g.free()}
