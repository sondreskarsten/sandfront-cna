import assert from 'node:assert/strict'
import {Game,LandOrders} from '../../../land-runtime.mjs'
import {issue,roundTrip,view} from '../../../tests/video-tools.mjs'

const donor='unit:cw:11-hus',raider='unit:cw:lrdg-1',rommel='unit:de:rommel'
const form={'form-raider':{raider,from:donor}},raid={'raid-rommel':{piece:raider}}
const pieces=['unit:cw:1-krrc'],mark={'designate-reserve':{pieces}},release={'release-reserve':{pieces}}
function check(game,order,id,expected,prepare=()=>{}){
  const s=JSON.parse(game.save())
  prepare(s.pieces)
  if(id)s.pieces[id].location='eliminated'
  const g=Game.load(JSON.stringify(s))
  try{
    const before=g.save(),raw=JSON.stringify(order)
    const preview=JSON.parse(g.preview('cw',raw))
    assert.ok(before===g.save())
    const result=JSON.parse(g.apply('cw',raw))
    console.log(Object.keys(order)[0],id||'active',JSON.stringify(result))
    assert.deepEqual(preview.illegal,result.illegal)
    if(expected){
      assert.equal(result.illegal?.case,expected)
      assert.ok(before===g.save())
    }else{
      assert.ok(result.ok && g.save()!==before)
      if(id)assert.equal(JSON.parse(g.save()).pieces[id].location,'eliminated')
      roundTrip(g)
    }
  }finally{g.free()}
}
function advance(g,until){
  for(let i=0;i<40;i++){
    const v=view(g)
    if(until(v.clock)&&!v.pending)return
    const order=v.pending?.['declare-zoc']?{'declare-zoc':{exerting:[]}}:
      v.pending || v.clock.segment==='close-assault' && v.assaults_to_resolve.length?
        LandOrders.candidates(g,v)[0].order:v.clock.segment==='movement'?'end-segment':'pass'
    issue(g,v.to_act,order)
  }
  assert.fail('Opening never reached decision')
}
const g=Game.newGame('operation-crusader',5n)
try{
  LandOrders.deploy(g)
  issue(g,view(g).to_act,{'declare-initiative':{player_a:'cw'}})
  check(g,form,donor,'27.13')
  check(g,form)
  issue(g,'cw',form)
  advance(g,c=>c.phase==='reserve-designation')
  check(g,mark,pieces[0],'18.1x')
  check(g,mark)
  issue(g,'cw',mark)
  advance(g,c=>c.segment==='movement')
  const place=p=>{p[raider].location.hex=p[rommel].location.hex;p[raider].hidden=true}
  check(g,raid,null,null,place)
  for(const id of [raider,rommel])check(g,raid,id,'27.61',place)
  advance(g,c=>c.segment==='reserve-release')
  check(g,release)
  // Controlled copy follows the zero TOE removal in combat/losses.rs.
  // No assertion that combat produced this loss in the opening.
  const casualty=p=>{p[pieces[0]].toe=0}

  const copy=JSON.parse(g.save())
  casualty(copy.pieces)
  copy.pieces[pieces[0]].location='eliminated'
  const absent=Game.load(JSON.stringify(copy))
  try{
    issue(absent,'cw','pass')
    const after=JSON.parse(absent.save()).pieces[pieces[0]]
    assert.notEqual(after.reserve,'II')
    assert.equal(after.location,'eliminated')
    roundTrip(absent)
  }finally{absent.free()}
  check(g,release,pieces[0],'19.62',casualty)
}finally{g.free()}
