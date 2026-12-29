// Ends each requested game at its scenario deadline using a quiet front policy.
// Use an active autoplay run for testing combat; this check stresses the calendar.
import {Game,LandOrders} from './land-runtime.mjs'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
const requested=process.argv.slice(2)
for(const {slug} of JSON.parse(Game.scenarios()).sort((a,b)=>a.slug==='campaign-game'?-1:b.slug==='campaign-game'?1:0)){
  if(requested.length&&!requested.includes(slug))continue
  const resuming=process.env.LAND_RESUME_DIR
  const g=resuming?Game.load(readFileSync(join(resuming,slug+'-checkpoint.json'),'utf8')):Game.landWithMonthlyTransport(slug,7n)
  let {view,count}=resuming?{view:JSON.parse(g.view()),count:JSON.parse(g.save()).log.length}:LandOrders.deploy(g)
  if(view.scenario!==slug)throw Error('Wrong scenario in checkpoint.')
  console.log(slug,resuming?'restored':'deployed',count)
  try{
    let side=view.to_act
    for(;!view.over && count<20000;count++){
      if(process.env.LAND_CHECKPOINT_DIR && count%50===0)
        writeFileSync(join(process.env.LAND_CHECKPOINT_DIR,slug+'-checkpoint.json'),g.save())
      let r=JSON.parse(g.apply(side,'"pass"'))
      if(r.illegal){
        side=side==='cw'?'axis':'cw'
        r=JSON.parse(g.apply(side,'"pass"'))
      }
      if(r.illegal){
        for(const player_a of [side,side==='axis'?'cw':'axis']){
          const attempt=JSON.parse(g.apply(player_a,JSON.stringify({'declare-initiative':{player_a}})))
          if(attempt.ok){side=player_a;r=attempt;break}
        }
      }
      if(r.illegal){
        view=JSON.parse(g.view())
        side=view.to_act
        const options=LandOrders.candidates(g,view)
        const choice=options.find(x=>['back','hold','decline'].includes(x.id))||options[0]
        if(!choice)throw Error('No choices for '+JSON.stringify(view.clock)+': '+r.illegal.reason)
        r=JSON.parse(g.apply(side,JSON.stringify(choice.order)))
        if(r.illegal)throw Error(JSON.stringify(r.illegal))
      }
      if(!(count%500)||r.ok.some(e=>e['game-over']))view=JSON.parse(g.view())
      if(!(count%500))console.log(slug,'order',count,'GT',view.clock.game_turn)
    }
    if(!view.over)throw Error('Unexpectedly high order count.')
    if(!view.over.automatic){
      const {end}=JSON.parse(readFileSync(new URL('./vendor/cna/data/scenarios/'+slug+'.json',import.meta.url)))
      if(view.clock.game_turn!==end.game_turn+(end.opstage===3?1:0)||view.clock.stage!==1+end.opstage%3)
        throw Error('Scoring at unexpected deadline '+JSON.stringify(view.clock))
    }
    const final=Game.load(g.save())
    if(final.save()!==g.save()) throw Error('Final save did not round trip')
    final.free()
    console.log('FINISHED',slug,count,'orders',view.over.automatic?'automatic':'deadline',view.clock.game_turn-(!view.over.automatic&&view.clock.stage===1?1:0),view.over.axis,view.over.cw)
  }catch(e){console.error('FAIL',slug,count,view.clock,e);process.exitCode=1}
  finally{try {g.free()}catch{/* A WASM panic keeps the value borrowed. */}}
}
