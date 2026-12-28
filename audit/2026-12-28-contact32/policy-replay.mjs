// Optional uninterrupted replays of a private Axis movement checkpoint.
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {Game,LandOrders} from '../../land-runtime.mjs'
import {createContactPolicy} from './policy.mjs'

const save=readFileSync(process.argv[2],'utf8')
const tick=v=>3*v.clock.game_turn+v.clock.stage

function play(mode){
  const game=Game.load(save)
  const log={mode,changes:[],policy:[],events:[]}
  const choose=mode==='ordinary'?null:createContactPolicy({
    maxOpposition:mode==='stress'?6:1,
    observe:({action,guard,from,goal,target,fire,foes,fuel,cp})=>
      log.policy.push({action,guard,from,goal,target,fire,foes,fuel,cp})
  })
  try{
    const start=tick(game.presentation())
    for(let i=0;i<600;i++){
      const v=game.presentation(),index=tick(v)-start,side=v.to_act
      if(index>=2||v.over){
        log.decisions=i
        console.log(JSON.stringify(log))
        return {log,state:game.save()}
      }
      const first=LandOrders.candidates(game,v)[0]
      const selected=choose?choose(game,v,first):first
      if(selected!==first)log.changes.push({index,i,ordinary:first.description,chosen:selected.description})
      const {ok,illegal}=JSON.parse(game.apply(side,JSON.stringify(selected.order)))
      assert.ok(ok,JSON.stringify({index,side,selected,illegal}))
      for(const e of ok){
        if(e.assault)log.events.push({index,target:e.assault.target,
          raw:[e.assault.attacker_raw,e.assault.defender_raw],
          attacking:v.pieces[e.assault.attackers[0]]?.side})
        if(e.surrendered||e['zoc-declared']||e['broke-down']||e.campaign?.match(/ammunition for combat|fuel for [\d.]+ movement CP/))
          log.events.push({index,...e})
      }
    }
    assert.fail('Two stages did not finish within the decision cap')
  }finally{game.free()}
}
const ordinary=play('ordinary')
const conservative=play('conservative')
assert.ok(ordinary.state===conservative.state,'Expected default play and conservative veto to match on this save')
assert.equal(conservative.log.changes.length,0)
const stress=play('stress').log
assert.deepEqual(stress.policy.slice(0,3).map(e=>e.action),['cover','advance','finish'])
assert.deepEqual(stress.events.filter(e=>e.attacking==='axis').map(e=>e.index),[0,1])
