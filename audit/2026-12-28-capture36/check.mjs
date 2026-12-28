// Compare games launched with the damage rule and games opened from the
// old format. The seed-23 position (die 3) needs no edits. The other five
// controls vary only the starting dice offset before the original assault.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {Game,LandOrders} from '../../land-runtime.mjs'

const [rules,rscript='Rscript']=process.argv.slice(2)
const archive=rules==='--legacy'
const root='audit/2026-12-28-capture36/'
const json=path=>JSON.parse(readFileSync(path))
const field=json('theatre3d/test-field-battle.json')
const controls=json(root+'dice.json')
const read=g=>JSON.parse(g.view())
const digest=s=>createHash('sha256').update(s).digest('hex')
const hashes={}
const foot='unit:cw:1-krrc'
const gunId=gun=>'unit:cw:'+gun
const slug='grazianis-offensive'
assert.ok(rules,'Supply the sandfront-rules checkout or use --legacy on the earlier build')
const R=archive?null:JSON.parse(execFileSync(rscript,['--vanilla',root+'capture.R',rules],
  {encoding:'utf8',stdio:['ignore','pipe','pipe']}))
if(R){
  assert.equal(R.rows.length,24)
  assert.deepEqual(R.single,{original:0,ordinary:1})
}

function order(g,actor,cmd){
  const result=JSON.parse(g.apply(actor,JSON.stringify(cmd)))
  assert.ok(result.ok,JSON.stringify(result.illegal))
  return result.ok
}

function use(save,fn){
  const g=Game.load(save)
  try{return fn(g)}finally{g.free()}
}

function opening(mode){
  const g=Game.combinedWithReadings(slug,23n,true,{F118:mode==='B'})
  try{
    LandOrders.deploy(g)
    for(const cmd of field.slice(0,42))order(g,read(g).to_act,cmd)
    const saved=JSON.parse(g.save())
    assert.equal(saved.rng.draws,34)
    assert.equal(saved.modules.capture_by_damage,archive?undefined:true)
    assert.equal(saved.ruleset.F118,mode==='B'?2:1)
    return saved
  }finally{g.free()}
}

function hold(before,cmd,needed,answers){
  return use(before,g=>{
    const actor=read(g).to_act
    const events=order(g,actor,cmd)
    assert.deepEqual(events,[{'losses-due':{side:'cw',points:needed}}])
    const saved=g.save(),s=JSON.parse(saved)
    const prev=JSON.parse(before),held=s.pending.losses.held
    assert.deepEqual(held.order,field[42])
    assert.equal(held.player,'axis')
    assert.deepEqual(held.answers??[],answers)
    assert.deepEqual(s.rng,prev.rng)
    assert.deepEqual(s.prisoners,prev.prisoners)
    assert.deepEqual(s.broken_down,prev.broken_down)
    assert.equal(s.sandfront.logistics.cw.dumps.C3922.ammo,prev.sandfront.logistics.cw.dumps.C3922.ammo)
    assert.equal(s.log.length,prev.log.length+1)
    return saved
  })
}

function finish(held,gun,face,explicit=false){
  return use(held,g=>{
    assert.ok(g.save()===held)
    const q=read(g).pending.losses.ask
    const selected=q.options.find(o=>o.piece===gunId(gun))
    assert.equal(selected.rate,gun==='4-rha'?5:7)
    assert.equal(q.usual[0].piece,gunId('7-med'))
    const cmd=!explicit && gun==='7-med'?'pass':{'take-losses':{losses:[{...selected,points:1}]}}
    const events=order(g,'cw',cmd)
    const saved=g.save(),state=JSON.parse(saved)
    const fight=events.find(e=>e.assault).assault
    assert.deepEqual([fight.column,fight.attacker.reading,fight.defender.reading,
      fight.defender.raw_lost,fight.defender.captured],['+9',face.attack,face.defence,6,true])
    const rolls=events.flatMap(e=>e['die-rolled']??[])
    assert.deepEqual(rolls.filter(e=>e.purpose==='prisoners from cw').map(e=>e.value),[face.die])
    assert.equal(state.rng.draws,face.draws+9)
    assert.equal(state.sandfront.logistics.cw.dumps.C3922.ammo,416)
    assert.equal(state.log.length,JSON.parse(held).log.length+1)
    assert.equal(state.pending?.losses,undefined)
    const people=events.find(e=>e.prisoners?.side==='cw').prisoners.points
    const gear=events.find(e=>e['equipment-captured'])?.['equipment-captured']?.points??0
    assert.equal(state.prisoners.axis.C3921,people)
    const wrecks=state.broken_down?.C3921??[]
    assert.equal(wrecks.filter(x=>x.side==='axis' && x.weapon==='captured artillery')
      .reduce((n,x)=>n+x.points,0),gear)
    assert.equal(state.repaired?.axis?.C3921?.['captured artillery']??0,0)
    assert.ok(use(saved,h=>h.save()===saved))
    const combat=events.filter(e=>!e.prisoners && !e['prisoners-taken'] && !e['equipment-captured'])
    return {people,gear,combat,events,hash:digest(saved)}
  })
}

function trial(initial,mode,face,modern){
  const start=structuredClone(initial)
  if(!modern)delete start.modules.capture_by_damage
  start.rng.draws=face.draws
  const ordinary=mode==='A'?6:3
  const afterAssault=hold(JSON.stringify(start),field[42],ordinary,[])
  const raw=JSON.parse(afterAssault).pending.losses.ask
  assert.deepEqual(raw.usual,[{piece:foot,points:Math.ceil(ordinary/2),rate:2}])
  const afterInfantry=hold(afterAssault,'pass',3,[null])
  const saveKey=mode+'-'+face.die
  if(!modern && face.die===3){
    hashes[saveKey]=[digest(afterAssault),digest(afterInfantry)]
  }
  const record={}
  for(const gun of ['4-rha','7-med']){
    const end=finish(afterInfantry,gun,face)
    record[gun]=end
    if(face.die===3){
      if(!modern)hashes[saveKey].push(end.hash)
      if(gun==='7-med')assert.deepEqual(finish(afterInfantry,gun,face,true).events,end.events)
    }
    const quota=n=>Math.ceil(face.pct*n/100)
    if(modern){
      const control=R.rows.find(row=>row.F118===mode && row.die===face.die && row.gun===gun)
      assert.equal(control.ordinary,ordinary)
      assert.deepEqual([end.people,end.gear],[control.people,control.gear])
      assert.equal(end.people,Math.ceil(quota(ordinary)/2))
      assert.equal(end.gear,Number(quota(ordinary+3)>quota(ordinary)))
    }else{
      const lost=Math.ceil(ordinary/2)
      const legacy=quota(2*lost+(gun==='4-rha'?5:7))
      assert.equal(end.people,Math.min(lost,Math.ceil(legacy/2)))
      assert.equal(end.gear,Number(legacy>lost*2))
    }
  }
  return record
}

for(const raw of [Game.combinedGame(slug,23n),Game.combinedWithRail(slug,23n,true)]){
  try{assert.equal(JSON.parse(raw.save()).modules.capture_by_damage,undefined)}finally{raw.free()}
}
for(const mode of ['A','B']){
  const initial=opening(mode)
  for(const face of controls){
    const old=trial(initial,mode,face,false)
    if(!archive){
      const active=trial(initial,mode,face,true)
      for(const gun of ['4-rha','7-med'])assert.deepEqual(active[gun].combat,old[gun].combat)
      console.log(mode,face.die,active['4-rha'].people,'prisoner points',active['4-rha'].gear,'captured gun points')
    }
  }
}
if(archive)console.log(JSON.stringify(hashes,null,2))
else{
  assert.deepEqual(hashes,json(root+'legacy.json'))
  console.log('24 new and 24 legacy payments. Held answers, dice, expenditure and archived saves verified.')
}
