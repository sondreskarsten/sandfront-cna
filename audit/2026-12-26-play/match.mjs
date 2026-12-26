// Deterministic activity census. No changes to policy or game state outside accepted game orders.
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const {Game,LandOrders}=await import(pathToFileURL(resolve('land-runtime.mjs')))
const [name='the-last-chance',seed='7',limit='2500',out]=process.argv.slice(2)
const game=Game.combinedGame(name,BigInt(seed))
const init=()=>({decisions:0,movementCP:0,combatCP:0,refundedCP:0,steps:0,orders:{},support:{},attacks:{},phases:{}})
const data={name,seed,limit:Number(limit),axis:init(),cw:init(),events:{},steps:0,restores:0}
const count=(a,k)=>a[k]=(a[k]||0)+1
const emit=()=>{if(out)writeFileSync(out,JSON.stringify(data,null,2)+'\n')}
try{
 LandOrders.deploy(game)
 let v=JSON.parse(game.view())
 while(!v.over&&data.steps<data.limit){
  const side=v.to_act,p=data[side],pick=LandOrders.candidates(game,v)[0]
  assert.ok(pick,'no legal order at '+data.steps)
  const o=pick.order,result=JSON.parse(game.apply(side,JSON.stringify(o)))
  assert.ok(result.ok,JSON.stringify([name,seed,data.steps,pick.id,result.illegal]))
  count(p.orders,typeof o==='string'?o:Object.keys(o)[0])
  count(p.phases,v.support?.phase||v.clock.segment||v.clock.phase)
  if(o.campaign&&o.campaign!=='end')count(p.support,v.support.phase)
  p.decisions++
  data.steps++
  for(const e of result.ok){
   const k=typeof e==='string'?e:Object.keys(e)[0],x=e[k]
   count(data.events,k)
   const team=id=>data[v.pieces?.[id]?.side]||data[x?.side]
   if(k==='moved')for(const id of x.pieces){
    const army=team(id)
    assert.ok(army,'missing moving side')
    army.steps++
    army.movementCP+=x.cost
   }
   if(k==='combat-cp')team(x.piece).combatCP+=x.cost
   if(k==='combat-cp-refunded')team(x.piece).refundedCP+=x.cp
   if(['assault','barrage','anti-armour','ship-shelled','facility-barrage'].includes(k)){
    const owner=team(x.attackers?.[0]||x.firers?.[0])
    if(owner)count(owner.attacks,k)
   }
  }
  v=JSON.parse(game.view())
  data.clock=v.clock
  if(data.steps%64===0){
   const s=game.save(),copy=Game.load(s)
   try{assert.ok(s===copy.save()&&game.view()===copy.view(),'save divergence')}finally{copy.free()}
   data.restores++
   emit()
  }
 }
 data.complete=Boolean(v.over)
 data.result=v.over||null
 emit()
 for(const side of ['axis','cw']){
  const p=data[side]
  console.log(name,seed,side,p.decisions,p.movementCP,p.combatCP,p.refundedCP,JSON.stringify(p.attacks),data.complete)
 }
}finally{game.free()}
