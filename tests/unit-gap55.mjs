// The menu is optional. Explicit commands provide an independent comparison
// with the same engine and exact same save, including costs and followers.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,rmdirSync,unlinkSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {planLand} from '../server-3d.mjs'
import {Game,LandOrders,apply,brief} from '../land-runtime.mjs'
import {issue,roundTrip,view} from './video-tools.mjs'

const axis='unit:it:1-saharan-libyan-bn',cw='unit:cw:1-6-rajrf'
const away={axis:'unit:it:aresca-1st-regt-hq',cw:'unit:cw:1-krrc'}
const attach=(piece,to)=>({attach:{piece,to}})
const detach=piece=>({detach:{piece}})
const preview=(g,side,order)=>JSON.parse(g.preview(side,JSON.stringify(order)))

function organisation(t,seed,land=false){
  const g=land?Game.landWithSupplyFuel('grazianis-offensive',seed)
    :Game.combinedWithOpening('grazianis-offensive',seed,true,{})
  t.after(()=>g.free())
  LandOrders.deploy(g)
  for(let n=0;n<20;n++){
    const v=view(g)
    if(!v.pending&&!v.support&&v.clock.phase==='organisation')return g
    issue(g,v.to_act,v.support?{campaign:'end'}:{'declare-initiative':{player_a:'axis'}})
  }
  assert.fail('Did not reach organisation')
}

function commandLine(g,b){
  const dir=mkdtempSync(join(tmpdir(),'sandfront-rejoin-')),file=join(dir,'field.json')
  try{
    writeFileSync(file,g.save(),{flag:'wx'})
    const cli=fileURLToPath(new URL('../land.mjs',import.meta.url))
    const output=execFileSync(process.execPath,[cli,'brief',file],{encoding:'utf8'})
    assert.deepEqual(JSON.parse(output).legal,b.legal)
  }finally{
    unlinkSync(file)
    rmdirSync(dir)
  }
}

function reunite(g,piece,terminal=false){
  const v=view(g),side=v.to_act,to=v.pieces[piece].parent,order=attach(piece,to)
  const ids=()=>LandOrders.candidates(g).map(e=>e.id)
  const original=ids()
  assert.equal(v.pieces[piece].attached_to,to)
  assert.ok(!original.some(id=>id.startsWith('rejoin-')))
  const remote=away[side],far=attach(remote,v.pieces[remote].parent)
  assert.notEqual(v.pieces[remote].location.hex,v.pieces[far.attach.to].location.hex)
  assert.equal(preview(g,side,far).illegal.case,'19.4x')
  issue(g,side,detach(piece))
  const before=g.save(),b=brief(g),offered=LandOrders.candidates(g)
  const separate=view(g)
  assert.equal(separate.pieces[piece].attached_to,undefined)
  for(const id of [piece,to])assert.equal(separate.pieces[id].cp_spent-v.pieces[id].cp_spent,1)
  const quote=preview(g,side,order)
  assert.ok(quote.ok.some(e=>e.attached?.piece===piece&&e.attached.to===to))
  const candidate=offered.find(e=>e.order.attach?.piece===piece)
  assert.ok(candidate,'Native attach is legal but absent from '+side+' suggestions')
  assert.deepEqual(candidate.order,order)
  assert.deepEqual(ids(),[...original,candidate.id])
  assert.equal(b.recommended,original[0])
  assert.equal(b.legal[candidate.id],candidate.description)
  assert.ok(candidate.description.includes(v.pieces[piece].location.hex))
  assert.match(candidate.description,/1 CP each/)
  assert.ok(offered.slice(0,12).includes(candidate))
  assert.ok(original.includes('pass')&&offered.indexOf(candidate)>original.indexOf('pass'))
  assert.ok(!offered.some(e=>e.order.attach?.piece===remote))
  if(terminal)commandLine(g,b)
  const batch={side,ply:b.ply,ids:[candidate.id]}
  assert.throws(()=>apply(g,{...batch,side:side==='cw'?'axis':'cw'}),/Wrong commander/)
  assert.throws(()=>apply(g,{...batch,ids:[candidate.id,candidate.id]}),/not available/)
  assert.ok(g.save()===before,'inspection or failed batch altered the position')
  const direct=Game.load(before)
  try{
    const directEvents=issue(direct,side,order)
    assert.deepEqual(apply(g,batch),directEvents)
    assert.ok(g.save()===direct.save(),'menu and direct attachments differ')
  }finally{direct.free()}
  const after=view(g)
  assert.equal(after.pieces[piece].attached_to,to)
  for(const id of [piece,to])assert.equal(after.pieces[id].cp_spent-separate.pieces[id].cp_spent,1)
  assert.deepEqual(ids(),original)
  assert.throws(()=>apply(g,batch),/Stale order sequence/)
  assert.equal(preview(g,side,order).illegal.case,'19.4x')
  roundTrip(g)
}

test('§19.41 | Both Combined commanders can rejoin their own HQ without changing previous suggestions',t=>{
  const g=organisation(t,19n)
  reunite(g,axis,true)
  issue(g,'axis','pass')
  reunite(g,cw)
})

test('§19.41 | Land uses the same observed parent and does not offer enemy reunions',t=>{
  const g=organisation(t,37n,true)
  reunite(g,axis)
  issue(g,'axis',detach(axis))
  issue(g,'axis','pass')
  assert.equal(view(g).pieces[axis].attached_to,undefined)
  reunite(g,cw)
})

test('§19.41 | A single-choice model pass gives way to a real choice after detachment',async t=>{
  const g=organisation(t,19n)
  const env={SANDFRONT_AUTO_SINGLE:'1',SANDFRONT_URL:'https://unused.invalid',SANDFRONT_MODEL:'offline'}
  let request
  const provider=t.mock.method(globalThis,'fetch',async (_url,{body})=>{
    request=JSON.parse(JSON.parse(body).messages[1].content)
    const key=Object.keys(request.legal).find(id=>id.startsWith('rejoin-'))
    return Response.json({choices:[{message:{content:JSON.stringify({ids:[key]})}}]})
  })
  assert.deepEqual((await planLand(g.save(),env)).ids,['pass'])
  assert.equal(provider.mock.callCount(),0)
  issue(g,'axis',detach(axis))
  const b=brief(g),batch=await planLand(g.save(),env)
  assert.equal(provider.mock.callCount(),1)
  assert.deepEqual(request.legal,b.legal)
  assert.equal(request.recommended,'pass')
  const events=apply(g,batch)
  assert.ok(events.some(e=>e.attached?.piece===axis))
  assert.deepEqual((await planLand(g.save(),env)).ids,['pass'])
  assert.equal(provider.mock.callCount(),1)
})

test('§19.41 | Dated changes, withdrawals or inconclusive previews suppress the optional offer',t=>{
  const g=organisation(t,19n)
  issue(g,'axis',detach(axis))
  const v=view(g),to=v.pieces[axis].parent
  const offered=x=>LandOrders.candidates(g,x).some(e=>e.order.attach?.piece===axis&&e.order.attach.to===to)
  assert.ok(offered(v))
  // Exercise the menu guards in isolation. These overlays never enter the engine.
  assert.ok(!offered({...v,parent_shifts:[{piece:axis,to:null}]}))
  for(const id of [axis,to])assert.ok(!offered({...v,withdrawals_due:{[id]:true}}))
  const previewOrder=g.preview.bind(g)
  let answer
  t.mock.method(g,'preview',(s,o)=>JSON.parse(o).attach?JSON.stringify(answer):previewOrder(s,o))
  for(answer of [{hidden:'dice'},{illegal:{case:'19.4x'}},{ok:[]},{ok:[{attached:{piece:axis,to:cw}}]}])
    assert.ok(!offered({...v}))
})

test('§19.43 | The reunited battalion follows the Saharan HQ in Combined movement',t=>{
  const g=organisation(t,83n)
  reunite(g,axis)
  for(let i=0;i<40;i++){
    const v=view(g)
    if(!v.support&&!v.pending&&v.clock.segment==='movement')break
    const menu=LandOrders.candidates(g,v)
    issue(g,v.to_act,v.support?{campaign:'end'}:menu.find(e=>e.order==='pass')?.order??menu[0].order)
  }
  const v=view(g),hq=v.pieces[axis].parent
  assert.equal(v.clock.segment,'movement')
  assert.equal(v.to_act,'axis')
  assert.equal(JSON.parse(g.reachable('axis',JSON.stringify([axis]),'move')).illegal.case,'19.4x')
  const initial=g.state.logistics.axis
  const escort=initial.trucks.find(x=>x.attached===hq&&x.hex==='C0716')
  assert.ok(escort)
  const events=issue(g,'axis',{move:{pieces:[hq],path:['C0717']}})
  const move=events.find(e=>e.moved)?.moved
  assert.equal(move.from,'C0716')
  assert.equal(move.cost,1.5)
  const final=g.state.logistics.axis
  const arrived=final.trucks.find(x=>x.id===escort.id)
  assert.equal(arrived.hex,'C0717')
  assert.equal(initial.dumps.C0716.fuel-final.dumps.C0716.fuel,5)
  assert.equal(escort.fuel-arrived.fuel,5)
  assert.ok(move.pieces.includes(axis)&&move.pieces.includes(hq))
  for(const id of [hq,axis])assert.equal(view(g).pieces[id].location.hex,'C0717')
  roundTrip(g)
})
