// Read either the measured rows or a fresh capture of contact.mjs.
// Fail if a changed engine, response or checkpoint breaks the comparison.
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const file=process.argv[2]||new URL('./observed.jsonl',import.meta.url)
const rows=readFileSync(file,'utf8').trim().split(/\r?\n/).map(JSON.parse)
assert.deepEqual(rows.map(x=>x.arm),['control','stop','resume','cover'])
const [control,stop,resume,cover]=rows
const sum=xs=>xs.reduce((n,x)=>n+x,0)
const totals=[]
for(const r of rows){
  assert.deepEqual(r.prefix,control.prefix)
  assert.deepEqual(r.screen,control.screen)
  assert.equal(r.stages.length,2)
  const moves=r.events.filter(e=>e.advance)
  const assaults=r.events.filter(e=>e.attacking==='axis')
  const lost=sum(r.events.map(e=>e.losses?.points||0))
  const initial=sum(r.screen.before.strength)
  const left=sum(r.stages.at(-1).strength)
  assert.equal(initial-left,lost)
  const used=re=>sum(r.events.flatMap(e=>[e.campaign,...(e.bill||[])].map(s=>Number(s?.match(re)?.[1]||0))))
  const fuel=used(/(\d+) fuel for \d+ movement CP/)
  const ammo=used(/AXIS · (\d+) ammunition for combat/)
  const cp=sum(moves.map(e=>e.cp))
  const breakdown=sum(r.events.map(e=>e['broke-down']?.points||0))
  const casualties=sum(assaults.map(a=>a.loss[0]))
  assert.equal(lost,breakdown+casualties)
  totals.push([cp,fuel,ammo,breakdown,casualties,left])
  console.log(JSON.stringify({arm:r.arm,cp,fuel,ammo,breakdown,casualties,left,
    adjacentNext:r.next.adjacent,adjacentEnd:r.stages.at(-1).adjacent,
    assaults:assaults.map(e=>[e.index,e.target,e.raw]),decisions:r.decisions}))
}
assert.deepEqual(totals,[[0,0,0,0,0,13],[9,28,0,4,0,9],[10,28,20,4,2,7],[10,20,10,3,1,9]])
assert.equal(control.next.adjacent,false)
assert.deepEqual(stop.resume,resume.resume)
assert.equal(stop.resume.moved,true)
assert.equal(stop.resume.ordinary,'pass')
assert.deepEqual(resume.resume.quote.path,[resume.screen.options[0][0]])
assert.equal(resume.resume.quote.fuel,0)
assert.equal(resume.resume.quote.cp,1)
assert.equal(resume.resume.quote.ends_in_zoc,true)
assert.deepEqual(stop.events.slice(0,2),resume.events.slice(0,2))
assert.equal(stop.events[1].answer['declare-zoc'].exerting.length,1)
assert.equal(stop.next.adjacent,false)
assert.equal(resume.next.adjacent,true)
assert.equal(resume.stages.at(-1).adjacent,true)
assert.ok(!control.events.some(e=>e.attacking==='axis'))
assert.ok(!stop.events.some(e=>e.attacking==='axis'))
for(const r of [resume,cover]){
  const assaults=r.events.filter(e=>e.attacking==='axis')
  assert.deepEqual(assaults.map(e=>e.index),[0,1])
  assert.ok(assaults.every(e=>e.attackers.some(id=>r.screen.pieces.includes(id))))
  assert.equal(r.next.adjacent,true)
  assert.ok(r.stages.every(s=>s.adjacent))
  assert.ok(r.events.some(e=>e.surrendered?.pieces.length===2&&e.index===1))
}
assert.deepEqual(cover.resume.quote,resume.resume.quote)
const guard=cover.events[0].detached,i=cover.screen.pieces.indexOf(guard)
assert.ok(i>=0)
assert.deepEqual(cover.events[0].quote.path,cover.screen.path)
for(const s of [cover.resume.after,cover.next,...cover.stages]){
  assert.equal(s.guard.piece,guard)
  assert.equal(s.guard.hex,cover.screen.before.hex)
  assert.equal(s.guard.toe,cover.screen.before.strength[i])
  assert.ok(s.ammo[i]>0&&s.fuel[i]>0&&!s.dry[i])
}
