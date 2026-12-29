// Run from a game checkout. Record once from the pristine base and replay
// the exact accepted orders on subsequent builds, regardless of bot ranking.
import {readFileSync,writeFileSync,readdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import {gunzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
import {earlyViews,priorGunRooms} from './prior-gun-rooms.mjs'
import {oldView,mounts} from './previous-view.mjs'
const [mode,file,limit='48',option]=process.argv.slice(2)
assert.ok(!option || mode==='check' && ['--mounted','--arrival-choice','--production','--headquarters','--order-of-play','--open-choices'].includes(option))
const choices=option==='--open-choices'
const headquarters=option==='--headquarters'
const reordered=option==='--order-of-play'
const trucks=reordered?JSON.parse(readFileSync(new URL('./truck-views.json',import.meta.url))):{}
let truckViews=0,truckOffers=0
// Verify the complete menu and each new recipient, then compare all the
// old choices and their order with the previous replay.
function priorRecipients(raw,v,at){
 if(!trucks[at])return raw
 assert.equal(sha(raw),trucks[at],at+' all truck choices')
 assert.equal(v.support.phase,'logistics')
 const o=JSON.parse(raw),retained=new Map()
 const count=truckOffers
 o.support.commands=o.support.commands.filter(c=>{
   if(/^attach-T\d+$/.test(c.id))retained.set(c.id,c)
   const m=/^(attach-T\d+)-(unit:.+)$/.exec(c.id)
   if(!m)return true
   const p=v.pieces[m[2]],first=retained.get(m[1])
   assert.ok(first&&p&&p.side===v.to_act,at+' '+c.id)
   assert.equal(c.hex,p.location?.hex)
   assert.deepEqual({...c,id:first.id,detail:first.detail},first,at+' same truck')
   assert.equal(c.detail,'Assign to '+p.name+' · '+m[1].slice(7))
   truckOffers++
   return false
 })
 assert.ok(truckOffers>count,at)
 truckViews++
 return JSON.stringify(o)
}
const demolition=reordered?JSON.parse(readFileSync(new URL('./demolition-display.json',import.meta.url))):null
let demolitionViews=0,demolitionQuotes=0
const actors=reordered?JSON.parse(readFileSync(new URL('./acting-views.json',import.meta.url))):{}
let handovers=0,combinedQuotes=0
// Pins from the paired comparison at 52069334042. Never replace a saved
// state or an order. These hashes cover the entire changed display/event.
const production=option==='--production'
const display=production?JSON.parse(readFileSync(new URL('./production-display.json',import.meta.url))):{}
let checkedViews=0,checkedMessages=0,checkedReplies=0
const viewBytes=raw=>option==='--mounted'?oldView(raw):raw
// The optional stage editor adds exactly one command in Commonwealth
// production. Check it before comparing every other byte with the archive.
let editors=0
function priorOffers(raw,v,g){
 if(!production&&option!=='--arrival-choice')return raw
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
// The September manifest is now visible to its owner before sailing.
// Verify each new booking, then compare all other bytes (including GT2)
// with the original recording. The saved plan and events are never edited.
let bookingViews=0
function priorBookings(raw,v,slug,i){
 if(!choices || ![6,7].includes(i) ||
    !['campaign-game','grazianis-offensive','italian-campaign'].includes(slug))return raw
 assert.deepEqual([v.clock.game_turn,v.to_act,v.support?.phase],[1,'axis','convoys'])
 const lanes=JSON.parse(raw).lanes
 assert.deepEqual(lanes.map(l=>l.lane),[2,3,6])
 for(const row of lanes){
  assert.deepEqual(row.planned[0],{turn:1,stage:1})
  assert.deepEqual(row.sailing,[])
  row.planned.shift()
 }
 bookingViews++
 return raw.replace('"lanes":'+JSON.stringify(v.lanes),'"lanes":'+JSON.stringify(lanes))
}
// F152 B. T4 takes twelve extra breakdown points on the opening
// escort. Check its new cost and column before comparing the old snapshot.
// Every other field, including its position, cargo and losses, stays pinned.
let trackChecks=0
// The last command in the archived El Alamein opening seals ammunition
// for two targets. Pin the exact debit record and check the original save
// independently. No second order may gain or lose this record unnoticed.
let billsChecked=0
function priorReceipts(save,slug,i){
 if(!choices||slug!=='the-last-chance'||i!==48)return save
 const bills=JSON.parse(save).sandfront.logistics.axis.assaultBills
 assert.equal(Object.keys(bills).length,66)
 const field=',"assaultBills":'+JSON.stringify(bills)
 assert.equal(sha(field),'3ee2489a4edf955787d17ce95b6673d961c9223a728622d40ef41acbae283aeb')
 assert.equal(sha(save),'e43fa4c9afbfbc1aa82ced574fdd1590335ef3faa5c8dbb6cb310c196ead7a47')
 billsChecked++
 return save.replace(field,'')
}
function priorTruck(save,slug,i){
 if(!choices||i<37||i>48||!['desert-fox-campaign','rommels-arrival','short-campaign-game'].includes(slug))return save
 const t=JSON.parse(save).sandfront.logistics.axis.trucks[3]
 assert.deepEqual([t.id,t.type,t.hex,t.attached,t.bp,t.column],
   ['T4','light','A2124','unit:it:132nd-artillery-regt',49,3],slug+' '+i+' track cost')
 trackChecks++
 return save.replace(JSON.stringify(t),JSON.stringify({...t,bp:37,column:2}))
}
let orders=0, changed=0
for(const scenario of readdirSync('vendor/cna/data/scenarios').filter(f=>f.endsWith('.json')).sort()){
 const slug=scenario.slice(0,-5)
 let g=Game.combinedGame(slug,7n)
 try{
  if(production&&slug==='operation-crusader'){
   // These orders begin with the GT56 plan. Load the old pre-deployment
   // envelope. New deployments with a GT55 plan have separate tests.
   const fresh=g.save(),legacy=fresh.replace(',"crusader_opening":true','')
   assert.notEqual(legacy,fresh)
   g.free()
   g=Game.load(legacy)
  }
  // Sidi Omar changes aircraft IDs, loads, and the orders they can fly.
  // Never send a previous formation's order to a different squadron.
  // These are the original, already deployed, seed 7 saves. The first
  // comparison below checks the complete position against its old digest.
  // All nine open-choice seeds have a pre-R-072 deployment. Deploying
  // with today's clock would test a new game instead of resuming this one.
  if(choices || (reordered&&['campaign-game','grazianis-offensive','italian-campaign'].includes(slug))){
   const prefix=choices?'choices-':''
   const archived=gunzipSync(readFileSync(new URL('./openings/'+prefix+slug+'.json.gz',import.meta.url))).toString()
   assert.equal(sha(archived),old[slug][0].save,slug+' archived opening')
   const loaded=Game.load(archived)
   g.free()
   g=loaded
  }else LandOrders.deploy(g)
  const rows=trace[slug]=[]
  for(let i=0;i<=Number(limit);i++){
   const save=g.save(),raw=g.view(),v=JSON.parse(raw),before=old?.[slug][i]
   const at=slug+' '+i
   const booked=priorBookings(raw,v,slug,i)
   const view=priorRecipients(choices?priorGunRooms(booked,v,slug,i):booked,v,at)
   const delta=display[at],prior=priorOffers(view,v,g)
   const row={save:sha(priorTruck(priorReceipts(save,slug,i),slug,i)),view:sha(viewBytes(production?view:prior))}
   // Paired run 52076150830 found a single additional Axis command.
   // Verify the new bytes AND the entire old view without this one offer.
   let expectedView=delta?.view??before?.view
   const acting=actors[at]
   if(acting){
    // The support seat can differ from the paused land player. Check the
    // same seat and phase as the paired run, including ownership changes
    // that also change which units are available for spotting.
    assert.deepEqual([v.to_act,v.support?.phase],acting.slice(0,2),at+' support seat')
    for(const m of Object.values(v.minefields??{})){
     if(m.side!==v.to_act)assert.equal(m.real,undefined,at+' opposing minefield')
    }
    expectedView=acting[2]
    handovers++
   }
   if(demolition?.views[at]){
    // Only the demolition price and die modifier changed. Undo the exact
    // checked labels and compare every other byte with the reordered archive.
    const original=JSON.parse(view)
    let count=0
    for(const c of [...(original.raids??[]),...(original.support?.commands??[])]){
     if(!c.id?.startsWith('blow-')||!Object.hasOwn(demolition.revert,c.detail))continue
     c.detail=demolition.revert[c.detail]
     count++
    }
    assert.ok(count>0,at+' has a corrected demolition quote')
    // Thirteen menus also switch the observer. Their new hash covers
    // both corrections. Only the other menus have the same old observer.
    if(acting)combinedQuotes++
    else {
     assert.equal(sha(JSON.stringify(original)),before.view,at+' before demolition quotes')
     expectedView=demolition.views[at]
    }
    demolitionViews++
    demolitionQuotes+=count
   }
   if((production||headquarters)&&at==='campaign-game 8'){
    assert.equal(v.to_act,'axis')
    const replies=v.support.commands.filter(c=>c.id.startsWith('reply-'))
    assert.deepEqual(replies.map(c=>c.id),['reply-2-2-large'])
    const item=JSON.stringify(replies[0])
    assert.ok(view.includes(item)&&view.indexOf(item)===view.lastIndexOf(item))
    assert.equal(sha(view.replace(item+',','').replace(','+item,'')),before.view,at+' previous menu')
    expectedView=headquarters
      ? '7fadc31289b7c99439cd9c3c082396ffa8d6a932666eaadb38fcc614e641493d'
      : 'c0ffff1bc8142aec3aa47ef4f8114cace427ab3cd3bccc8cea6464ce34914b5a'
    checkedReplies++
   }
   if(delta){
    assert.equal(v.support?.phase,'production',at)
    assert.ok(['campaign-game','operation-crusader','rommels-arrival','the-long-retreat'].includes(slug))
    checkedViews++
   }
   if(before){assert.equal(row.save,before.save,at+' save');assert.equal(row.view,expectedView,at+' view')}
   rows.push(row)
   if(v.over||i===Number(limit))break
   const pick=LandOrders.candidates(g,v)[0]?.order
   assert.ok(pick,at)
   if(before&&JSON.stringify(pick)!==JSON.stringify(before.order))changed++
   row.order=before?before.order:pick
   const answer=g.apply(v.to_act,JSON.stringify(row.order))
   assert.ok(JSON.parse(answer).ok,at+' '+answer.slice(0,150))
   row.events=sha(answer);orders++
   if(delta?.events){
    assert.match(row.order.campaign,/^buy-/)
    assert.match(JSON.parse(answer).ok[0].campaign,/left in the pool\.$/)
    checkedMessages++
   }
   if(before)assert.equal(row.events,delta?.events??before.events,at+' events')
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
if(choices&&Number(limit)===48){
 assert.equal(bookingViews,6,'Axis views with an extra GT1 booking on each of three lanes')
 assert.deepEqual([earlyViews,trackChecks,billsChecked],[47,36,1])
 console.log('Verified',earlyViews,'early Axis menus and',trackChecks,'light truck costs against the original replay')
}
if(headquarters&&Number(limit)===48)assert.equal(checkedReplies,1,'sealed convoy reply checks')
if(reordered&&Number(limit)===48)assert.deepEqual([Object.keys(demolition.views).length,demolitionViews,demolitionQuotes],[80,80,672])
if(reordered&&Number(limit)===48)assert.deepEqual([Object.keys(actors).length,handovers,combinedQuotes],[156,156,13])
if(reordered&&Number(limit)===48)assert.deepEqual([Object.keys(trucks).length,truckViews,truckOffers],[33,33,3588])
if(production&&Number(limit)===48){
 assert.equal(checkedReplies,1,'sealed convoy reply checks')
 assert.deepEqual([Object.keys(display).length,checkedViews,checkedMessages],[22,22,14])
 console.log('Verified 22 production views and 14 booking messages against the paired comparison')
}
if(production||option==='--arrival-choice'){
 if(Number(limit)===48)assert.equal(editors,7)
 console.log('Verified',editors,'arrival stage offers before comparison')
}
if(option==='--mounted'){
 if(Number(limit)===48)assert.equal(mounts.size,14,'unexpected mounted identities in the 48-order sample')
 console.log('Verified',mounts.size,'distinct mounted labels against the original views')
}
