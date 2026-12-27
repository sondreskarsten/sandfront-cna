// Run from a game checkout. Record once from the pristine base and replay
// the exact accepted orders on subsequent builds, regardless of bot ranking.
import {readFileSync,writeFileSync,readdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
import {oldView,mounts} from './previous-view.mjs'
const [mode,file,limit='48',option]=process.argv.slice(2)
assert.ok(!option || mode==='check' && ['--mounted','--arrival-choice'].includes(option))
const viewBytes=raw=>option==='--mounted'?oldView(raw):raw
// The optional stage editor adds exactly one command in Commonwealth
// production. Check it before comparing every other byte with the archive.
let editors=0
function priorOffers(raw,v,g){
 if(option!=='--arrival-choice')return raw
 const command=v.support?.commands?.find(c=>c.id==='stages')
 if(!command)return raw
 assert.equal(v.support.phase,'production')
 assert.equal(v.to_act,'cw')
 const {roll:{draws,infantry,due},incoming}=g.state.production.cw
 // Combine the draw with equipment already booked for this delivery.
 const booked=incoming.filter(x=>x.due===due&&!x.stage).reduce((n,x)=>n+x.n,0)
 const total=draws.reduce((n,x)=>n+x,infantry+booked)
 const shares=[0,1,2].map(i=>Math.floor((total+2-i)/3))
 assert.deepEqual(command,{id:'stages',title:'Choose arrival stages',
   detail:'Turn '+due+' · '+shares.join('/')+' points in stages 1/2/3',priority:0,section:'Arrival stages'})
 const entry=JSON.stringify(command)
 assert.ok(raw.includes(entry)&&raw.indexOf(entry)===raw.lastIndexOf(entry))
 editors++
 return raw.replace(entry+',','').replace(','+entry,'').replace('['+entry+']','[]')
}
assert.ok(['record','check'].includes(mode))
const {Game,LandOrders}=await import(pathToFileURL(resolve('land-runtime.mjs')))
const sha=x=>createHash('sha256').update(x).digest('hex')
const old=mode==='check'?JSON.parse(readFileSync(file)):null
const trace={}
let orders=0, changed=0
for(const scenario of readdirSync('vendor/cna/data/scenarios').filter(f=>f.endsWith('.json')).sort()){
 const slug=scenario.slice(0,-5)
 let g=Game.combinedGame(slug,7n)
 try{
  LandOrders.deploy(g)
  const rows=trace[slug]=[]
  for(let i=0;i<=Number(limit);i++){
   const save=g.save(),view=g.view(),v=JSON.parse(view),before=old?.[slug][i]
   const at=slug+' '+i
   const row={save:sha(save),view:sha(viewBytes(priorOffers(view,v,g)))}
   if(before){assert.equal(row.save,before.save,at+' save');assert.equal(row.view,before.view,at+' view')}
   rows.push(row)
   if(v.over||i===Number(limit))break
   const pick=LandOrders.candidates(g,v)[0]?.order
   assert.ok(pick,at)
   if(before&&JSON.stringify(pick)!==JSON.stringify(before.order))changed++
   row.order=before?before.order:pick
   const answer=g.apply(v.to_act,JSON.stringify(row.order))
   assert.ok(JSON.parse(answer).ok,at+' '+answer.slice(0,150))
   row.events=sha(answer);orders++
   if(before)assert.equal(row.events,before.events,at+' events')
   if(i%12===11){
    const next=Game.load(g.save())
    assert.ok(g.save()===next.save()&&g.view()===next.view(),at+' reload')
    g.free();g=next
   }
  }
  if(old)assert.equal(rows.length,old[slug].length)
  console.log('PASS',slug,rows.length-1)
 }finally{g.free()}
}
for(const path of [...readdirSync('theatre3d').filter(f=>/^service-.*\.json$/.test(f)).map(f=>'theatre3d/'+f),'examples/campaign-game-7-last-order.json','examples/campaign-game-7.json']){
 const g=Game.load(readFileSync(path,'utf8'))
 try{
  trace[path]=[sha(g.save()),sha(viewBytes(g.view()))]
  if(old)assert.deepEqual(trace[path],old[path],path)
 }finally{g.free()}
}
if(!old)writeFileSync(file,JSON.stringify(trace))
else assert.deepEqual(Object.keys(old),Object.keys(trace))
console.log({orders,changed,digest:sha(JSON.stringify(trace))})
if(option==='--arrival-choice'){
 if(Number(limit)===48)assert.equal(editors,7)
 console.log('Verified',editors,'arrival stage offers before comparison')
}
if(option==='--mounted'){
 if(Number(limit)===48)assert.equal(mounts.size,14,'unexpected mounted identities in the 48-order sample')
 console.log('Verified',mounts.size,'distinct mounted labels against the original views')
}
