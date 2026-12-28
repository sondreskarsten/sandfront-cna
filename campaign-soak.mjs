// Exercise a complete game from setup to victory, using the same offers a model receives.
// A checkpoint directory is optional. Its files are tied to a scenario and seed.
import {Game,LandOrders,brief} from './land-runtime.mjs'
import {existsSync,readFileSync,writeFileSync,renameSync,mkdirSync,appendFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const [slug='campaign-game',seed='7',directory]=process.argv.slice(2)
const file=directory&&join(directory,slug+'-'+seed)
if(directory)mkdirSync(directory,{recursive:true})
const resume=process.env.CAMPAIGN_RESUME==='1'
const keepLast=!!file&&process.env.CAMPAIGN_LAST_ORDER==='1'
const end=JSON.parse(readFileSync(new URL('./vendor/cna/data/scenarios/'+slug+'.json',import.meta.url))).end
const fresh=()=>process.env.SANDFRONT_LEGACY_OPENING==='1'
  ?Game.combinedGame(slug,BigInt(seed))
  :Game.combinedWithOpening(slug,BigInt(seed),true)
if(resume&&(!file||!existsSync(file+'.json')))throw Error('Cannot find the requested checkpoint')
let g=resume?Game.load(readFileSync(file+'.json','utf8')):fresh()
let v=resume?JSON.parse(g.view()):LandOrders.deploy(g).view
const start=Date.now(), stats={}
let checkpoint='', steps=0, restores=0
function verify(){
  const saved=g.save(),next=Game.load(saved)
  try{
    assert.ok(next.save()===saved,'Save no longer round trips')
    assert.ok(next.view()===g.view(),'Different position after reload')
    assert.deepEqual(brief(next),brief(g))
  }catch(err){next.free();throw err}
  g.free();g=next
  restores++
  if(file){
    writeFileSync(file+'.tmp',saved)
    renameSync(file+'.tmp',file+'.json')
  }
  const item={slug,seed,steps,restores,ply:JSON.parse(saved).log.length+g.ply,bytes:Buffer.byteLength(saved),
    turn:v.clock.game_turn,stage:v.clock.stage,side:v.to_act,phase:v.support?.phase||v.clock.phase,
    seconds:Math.round((Date.now()-start)/1000),result:v.over??undefined}
  if(file)appendFileSync(file+'.jsonl',JSON.stringify(item)+'\n')
  console.log(JSON.stringify({...item,result:item.result&&[item.result.axis,item.result.cw,item.result.points]}))
  v=JSON.parse(g.view())
}
try{
  assert.equal(v.scenario,slug)
  assert.ok(v.combined)
  while(!v.over){
    const stamp=[v.clock.game_turn,v.clock.stage].join('.')
    if(stamp!==checkpoint||steps%150===0){verify();checkpoint=stamp}
    assert.ok(++steps<=100000,'Exceeded 100000 decisions')
    const pick=LandOrders.candidates(g,v)[0]
    assert.ok(pick,'No order for '+v.to_act+' at '+JSON.stringify(v.clock))
    const kind=pick.order?.campaign?v.support.phase:typeof pick.order==='string'?pick.order:Object.keys(pick.order)[0]
    stats[kind]=(stats[kind]||0)+1
    // On the last stage only, retain a playable position one order from scoring.
    const before=keepLast&&v.clock.game_turn===end.game_turn&&v.clock.stage===end.opstage?g.save():null
    const response=JSON.parse(g.apply(v.to_act,JSON.stringify(pick.order)))
    assert.ok(response.ok,JSON.stringify({side:v.to_act,clock:v.clock,order:pick.order,error:response.illegal}))
    v=JSON.parse(g.view())
    if(v.over&&before){
      writeFileSync(file+'-last-order.json',before)
      console.log('Last order',JSON.stringify(pick))
    }
  }
  verify()
  assert.equal(v.to_act,null)
  assert.deepEqual(brief(g).legal,{})
  if(!v.over.automatic){
    assert.equal(v.clock.game_turn,end.game_turn+(end.opstage===3?1:0))
    assert.equal(v.clock.stage,1+end.opstage%3)
  }
  console.log('FINISHED',slug,JSON.stringify(stats))
}catch(e){
  if(file)writeFileSync(file+'-failure.json',g.save())
  console.error('STOP',slug,steps,v.clock,e)
  process.exitCode=1
}finally{g.free()}
