import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {Game} from '../land-runtime.mjs'
import {wholeColumn} from '../audit/2026-12-28-water55/whole-column.mjs'
import {start,compare} from '../audit/2026-12-28-water55/paired.mjs'
import {project} from '../audit/2026-12-28-water55/view.mjs'

const read=file=>readFileSync(new URL('../audit/2026-12-28-water55/'+file,import.meta.url),'utf8').trim()
const archive=read('observed.jsonl').split('\n').map(JSON.parse)
const directory=process.env.SANDFRONT_WATER_SAVES

test('complete smaller column only when ordinary emergency water is insufficient',()=>{
  const {view,first}=archive[0].input
  const before=JSON.stringify(view)
  const proposal=wholeColumn(view,first)
  assert.deepEqual(proposal,archive[0].offer)
  assert.deepEqual([proposal.partial.amount,proposal.partial.need,proposal.whole.amount,proposal.whole.need],
    [22,27,9,8])
  assert.equal(proposal.whole.park,proposal.partial.park)
  assert.equal(proposal.whole.to,'C3825')
  assert.equal(before,JSON.stringify(view))
  const later=archive[1].input
  assert.equal(wholeColumn(later.view,later.first),undefined)
  assert.equal(wholeColumn(view,proposal.order),undefined,'do not repeat an accepted delivery')
  assert.equal(wholeColumn(view,{campaign:'end'}),undefined)
  assert.equal(wholeColumn(view,{move:{}}),undefined)

  // Vary projections only. These checks cannot make a forged game state.
  const veto=(name,edit)=>{
    const v=structuredClone(view)
    const order=id=>v.support.commands.find(q=>q.id===id)
    edit(v,order(proposal.whole.id),order(proposal.partial.id))
    assert.equal(wholeColumn(v,first),undefined,name)
  }
  veto('wrong side',v=>v.to_act='cw')
  veto('not combined',v=>v.combined=false)
  veto('different phase',v=>v.support.phase='logistics')
  veto('stale estimates',(_,x)=>x.detail='')
  veto('unknown park',(_,x)=>x.id=x.id.replace('T136','T900'))
  veto('different source',(_,x)=>x.title=x.title.replace('C4021','C4022'))
  veto('insufficient amount',(_,x)=>x.title=x.title.replace('9 water','7 water'))
  veto('complete original',(_,x,y)=>y.title=y.title.replace('22 water','27 water'))
  veto('additional fuel',(_,x)=>x.detail=x.detail.replace('1 fuel','3 fuel'))
  veto('higher breakdown risk',(_,x)=>x.detail=x.detail.replace('10 breakdown','20 breakdown'))
  veto('hot issue',v=>v.weather='hot')
  const id=proposal.whole.head
  veto('already watered',v=>v.field.units[id].dry=0)
  veto('unknown supply',v=>delete v.field.units[id])
  veto('pinned',v=>v.field.pins.push(id))
  veto('reserve',v=>v.pieces[id].reserve='I')
  veto('departure',v=>v.withdrawals_due[id]=true)
  veto('ambiguous carrier',v=>v.pieces[id].motorised=1)
  veto('different command',v=>v.pieces[id].attached_to=proposal.partial.head)
})

test('actual paired receipts preserve the opportunity cost and the late control',()=>{
  const [early,late]=archive
  const {control:a,trial:b,staged:c}=early
  assert.equal(a.fork,b.fork)
  assert.equal(a.fork,c.fork)
  assert.equal(a.transports[0].source,58)
  assert.equal(a.transports[0].id,early.offer.partial.id)
  assert.deepEqual(b.transports.map(t=>t.id),[early.offer.whole.id,'run-T171-C3925-water'])
  assert.deepEqual(b.transports,c.transports)
  const [base]=a.log,[moved,dry]=b.log,[via,next]=c.log
  assert.equal(base.entered.Aresca.routes,0)
  assert.equal(base.entered.Maletti.routes,0)
  assert.equal(moved.entered.Maletti.routes,0)
  assert.equal(moved.entered.Aresca.routes,56)
  assert.deepEqual([moved.entered.Aresca.direct,moved.after.Aresca.gap],[2,2])
  assert.deepEqual([moved.moves[0].cp,moved.moves[0].fuel],[3,8])
  assert.equal(dry.entered.Aresca.routes,0)
  assert.equal(dry.entered.Aresca.dry,2)
  assert.equal(base.entered.dry+2,moved.entered.dry)
  assert.ok(moved.entered.Maletti.dry>base.entered.Maletti.dry)
  assert.equal(via.moves[0].to,'C3926')
  assert.equal(via.waterStop.water,138)
  assert.ok(next.entered.Aresca.routes>0)
  assert.equal(next.after.Aresca.where,dry.after.Aresca.where)
  assert.equal(via.moves[0].cp+next.moves[0].cp,moved.moves[0].cp)
  assert.equal(via.moves[0].fuel+next.moves[0].fuel,2*moved.moves[0].fuel)
  assert.deepEqual(late.control,late.trial)
  assert.equal(late.control.log[0].entered.Maletti.routes,18)
  assert.equal(late.control.log[0].entered.Aresca.routes,79)
})

if(directory)for(const [i,year] of [20,30].entries()){
  test('native paired replay from checkpoint '+year,()=>{
    const snapshot=readFileSync(join(directory,'checkpoint'+year,'stall-axis.json'),'utf8')
    const g=Game.load(snapshot)
    try{
      const {v,first}=start(g)
      assert.deepEqual(JSON.parse(JSON.stringify(project(v,first))),archive[i].input)
    }finally{g.free()}
    const d=compare(snapshot,i===0?2:1)
    assert.deepEqual(JSON.parse(JSON.stringify(d)),archive[i])
  })
}
