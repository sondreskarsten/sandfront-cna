// Run from the repository root with SANDFRONT_RULES pointing at the clean R checkout.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {test} from 'node:test'
import {fileURLToPath} from 'node:url'
import {Game,LandOrders} from '../land-runtime.mjs'

const rules = process.env.SANDFRONT_RULES
assert.ok(rules, 'Set SANDFRONT_RULES to the local sandfront-rules checkout')
const git = (...args) => execFileSync('git', ['-C',rules,...args], {encoding:'utf8'}).trim()
assert.equal(git('rev-parse','HEAD'), 'c62ff7e52f1923270bcadf5a9d7b40dfd5faf295')
assert.equal(git('status','--porcelain','--','R','data','NAMESPACE','data-raw/json'), '', 'Use a clean oracle')

const loader = fileURLToPath(new URL('../audit/2026-12-26-functions/load.R', import.meta.url))
const source = String.raw`
args <- commandArgs(TRUE)
source(args[2])
r <- load_rules(args[1])
turns <- 1:111
rates <- vapply(turns,r$convoy_level,character(1))
tons <- lapply(1:6,function(d) unname(vapply(rates,function(x) if(is.na(x)) 0 else r$convoy_tonnage(x,d),numeric(1))))
lanes <- lapply(c(1,31,32,34,35,36),function(t) r$convoy_lanes_allowed("Full campaign",t))
case <- function(expr) tryCatch({force(expr); NA_character_},rule_violation=function(e)e$case)
blank <- r$game_new(r$example_map(),turn=35,logistics=TRUE,strict=FALSE)
closed <- r$roll_bizerta(blank,11)
opened <- r$roll_bizerta(blank,12)
plan <- function(s) r$plan_convoy(s,1,stores=50,stage=1,roll=1)
bizerta <- list(whenClosed=case(plan(closed)),second=case(r$roll_bizerta(closed,12)),
                whenOpen=plan(opened)$convoys$turn,already=case(r$roll_bizerta(opened,12)))
# V105. Designation, flight and an opposing CAP over a located convoy.
set.seed(73)
s <- r$game_new(r$example_map(),air=TRUE,strict=TRUE)
s <- r$add_planes(s,"167 Maryland",6,"Luqa",squadron="Scout")
s <- r$add_planes(s,"G. 50 Freccia",9,"Sicily","Italian","Patrol")
s <- r$designate_strategic(r$advance_to(s,"air planning"),c("Scout","Patrol"))
s <- r$advance_to(s,"convoy resolution")
s$weather <- list(kind="normal",sections=LETTERS[1:5])
s$convoys <- tibble::tibble(turn=s$clock$turn,lane=2,tons=2008,ammunition=2,fuel=0,stores=2000,
                            spotted=TRUE,lost_percent=0,arrived=FALSE)
s <- r$fly_mission(s,"Scout","lane 2","convoy reconnaissance")
s <- r$fly_mission(s,"Patrol","lane 2","CAP-D")
fight <- function(a,b) case(r$fight_planes(s,a,b,rolls=rep(11,40)))
immunity <- list(attacked=fight("Patrol","Scout"),attacking=fight("Scout","Patrol"),
                 noFlak=is.na(r$flak_group("convoy reconnaissance","167 Maryland")),
                 bombsFlak=!is.na(r$flak_group("bomb","167 Maryland")),guns=r$convoy_flak(2008))
out <- list(rates=unname(rates),tons=tons,lanes=lanes,bizerta=bizerta,immunity=immunity)
out$suppression <- list(ruling=r$ruling("F52"),
                        noFlak=is.na(r$flak_group("flak suppression","Hurricane Mk. I")))
out$sizes <- lapply(c(4000,5000),r$convoy_size_answers)
# One fuel point is one eighth ton. Exercise just inside and outside each limit.
out$bounds <- lapply(c(3000,5000,7000,10000), function(t) {
  lapply(t+c(-1/8,0,1/8), function(w) list(tons=w,answers=I(r$convoy_size_answers(w))))
})
cat(jsonlite::toJSON(out,auto_unbox=TRUE,na="null"))
`
const oracle = JSON.parse(execFileSync(process.env.RSCRIPT || 'Rscript',
  ['--vanilla','-',rules,loader], {input:source, encoding:'utf8'}))
const {SandConvoys:C,SandAir:A} = globalThis
function game(turn=1,roll=() => 1) {
  const c = {scenario:'campaign-game',group:1,turn,stage:1,phase:'convoys',side:'axis',
    view:{pieces:{}},messages:[],roll,effect() {}}
  c.emit = text => c.messages.push(text)
  c.convoys = C.create(c)
  return c
}

test('1:43:53 | §§56.4–5 calendar and all six lift rolls through the end of the campaign', () => {
  assert.equal(oracle.rates.length,111)
  assert.deepEqual([...new Set(oracle.rates)].filter(Boolean).sort(),[...'ABCDEFG'])
  for (let die=1; die<=6; die++) {
    // Drop previously inspected plans. Each call begins a new scheduling
    // window, except the first which includes the two opening plans.
    const c = game(1,() => die)
    for (let turn=1; turn<=110; turn++) {
      c.turn = turn
      c.convoys.scheduled = {}
      C.begin(c)
      for (const t of turn===1 ? [1,2] : [turn+1]) {
        const p = c.convoys.scheduled[t]
        const rate = oracle.rates[t-1]
        const label = 'GT'+t+' d'+die
        if (rate===null) assert.equal(p,undefined,label)
        else assert.deepEqual([p?.turn,p?.rate,p?.die,p?.tons],[t,rate,die,oracle.tons[die-1][t-1]],label)
      }
    }
  }
})

test('1:56:23 | §§55.17, 56.14 lane dates and Bizerta booking require the same two-dice roll', () => {
  const turns = [1,31,32,34,35,36]
  const lanes = (c,t) => C.lanes(c,t).map(x => x.lane)
  const closed = game(34,() => 6)
  C.begin(closed)
  assert.ok(!closed.convoys.bizerta)
  for (const [i,t] of turns.entries()) {
    assert.deepEqual(lanes(closed,t),oracle.lanes[i].filter(l => l!==1))
  }
  assert.deepEqual(oracle.bizerta,{whenClosed:'55.17',second:'55.17',whenOpen:36,already:'55.17'})
  for (const die of [5,6]) {
    const rolls = [6,die,1]
    const c = game(35,() => { assert.ok(rolls.length); return rolls.shift() })
    C.begin(c)
    C.begin(c)
    assert.equal(rolls.length,0)
    assert.equal(c.convoys.bizertaRoll,die+6)
    const open = die===6
    assert.equal(!!c.convoys.bizerta,open)
    if (open) assert.deepEqual(lanes(c,35),oracle.lanes[4])
    C.act(c,'custom-36')
    assert.equal(C.options(c).some(x=>x.id==='lane-36-1'),open)
    if (!open) {
      assert.throws(()=>C.act(c,'lane-36-1'))
      continue
    }
    for (const id of ['lane-36-1','stage-36-1-1','load-36-1-1-stores-10']) C.act(c,id)
    for (let i=1;i<5;i++) C.act(c,'load-36-1-1-stores-10')
    assert.deepEqual(c.convoys.scheduled[oracle.bizerta.whenOpen].orders,[{lane:1,stage:1,cargo:{stores:50}}])
    c.turn = 36
    rolls.push(4)
    C.begin(c)
    assert.equal(rolls.length,0)
    assert.deepEqual(lanes(c,36),oracle.lanes[5])
  }
})

function searchSetup() {
  const c = game()
  c.air = A.create(c)
  const squad = id => [...c.air.axis.squadrons,...c.air.cw.squadrons].find(q=>q.id===id)
  Object.assign(squad('A1'),{nation:'de',model:68,base:'Sicily'})
  for (const side of ['axis','cw']) for (const q of c.air[side].squadrons) q.assigned=1
  C.begin(c)
  for (const stage of [1,2]) {
    const slot = '1-2-'+stage
    for (const id of ['custom-1','lane-1-2','stage-'+slot,'load-'+slot+'-stores-1000','load-'+slot+'-ammo-1','back']) C.act(c,id)
  }
  C.finish(c)
  c.side = 'cw'
  C.begin(c)
  return {c,squad}
}

test('2:00:26 | §42.54 searchers survive while escorts and flak inflict real losses on the strike', () => {
  assert.deepEqual(oracle.immunity,{attacked:'42.54',attacking:'42.54',noFlak:true,bombsFlak:true,guns:2})
  const {c,squad} = searchSetup()
  const scouts = squad('C3').qty
  const attackers = squad('C17').qty
  const patrol = squad('A1').qty
  assert.throws(()=>C.act(c,'cap-2-A1'))
  C.act(c,'recon-2-C3-8')
  assert.equal(c.air.cw.sorties,8)
  assert.equal(squad('C3').qty,scouts)
  C.finish(c)
  Object.assign(c,{phase:'lanes',side:'axis'})
  C.begin(c)
  C.act(c,'cap-2-A1')
  C.finish(c)
  c.side = 'cw'
  C.begin(c)
  let seed = 27
  c.roll = max => { seed=seed*48271%2147483647; return seed%max+1 }
  C.act(c,'strike-2-C17-1')
  C.finish(c)
  assert.ok(c.messages.some(m=>m.includes('2 AA (0 suppressed)')))
  assert.equal(squad('C17').qty,attackers-5)
  assert.equal(squad('A1').qty,patrol-1)
  assert.equal(squad('C3').qty,scouts)
  assert.ok(A.validate(c.air))
})

function openSea() {
  const g = Game.combinedGame('grazianis-offensive',7n)
  try {
    LandOrders.deploy(g)
    for (let i=0; i<50; i++) {
      const view = JSON.parse(g.view())
      if (view.to_act==='axis' && view.support?.phase==='convoys') return g.save()
      const selected = LandOrders.candidates(g,view)[0]
      assert.ok(selected)
      assert.ok(JSON.parse(g.apply(view.to_act,JSON.stringify(selected.order))).ok)
    }
    assert.fail('Axis naval planning not reached')
  } finally { g.free() }
}

function voyage(save,kind,count,reply) {
  let g = Game.load(save)
  try {
    const order = (side,campaign) => {
      assert.equal(g.current?.side,side)
      assert.ok(g.choices().some(o=>o.id===campaign) || campaign==='end',campaign)
      assert.ok(JSON.parse(g.apply(side,JSON.stringify({campaign}))).ok,campaign)
    }
    for (const id of ['custom-1','lane-1-2','stage-1-2-1']) order('axis',id)
    for (let i=0;i<count;i++) order('axis','load-1-2-1-'+kind+'-1000')
    order('axis','back')
    if (reply) {
      const view = JSON.parse(g.view())
      const staff = LandOrders.choose(g,view)
      const id = 'reply-1-2-'+reply
      assert.ok(LandOrders.candidates(g,view).some(x=>x.order?.campaign===id))
      const before = JSON.parse(g.save()).sandfront
      order('axis',id)
      const after = g.save()
      assert.ok(JSON.parse(g.apply('cw',JSON.stringify({campaign:'reply-1-2-small'}))).illegal)
      assert.ok(g.save()===after)
      assert.equal(LandOrders.choose(g,JSON.parse(g.view())),staff)
      const picked = JSON.parse(after).sandfront
      assert.deepEqual(picked.rng,before.rng)
      assert.deepEqual(picked.convoys.scheduled[1].orders,before.convoys.scheduled[1].orders)
      const sealed = Game.load(after)
      g.free()
      g = sealed
      assert.ok(g.save()===after)
      assert.ok(g.choices().some(x=>x.id==='reply-1-2-small'))
    }
    order('axis','end')
    assert.equal(g.current?.phase,'convoys')
    const sailing = g.state.convoys.sailing.find(o => o.lane===2)
    assert.equal(sailing.cargo[kind],1000*count)
    const unknown = g.view()
    order('cw','recon-2-C3-8')
    const located = g.view()
    const again = Game.load(g.save())
    try { assert.ok(again.view()===located,'reloading must preserve the search result') }
    finally { again.free() }
    return {unknown,located}
  } finally { g.free() }
}

test('2:01:34 | §42.53 differing private cargo yields the same public view within a size band', () => {
  const save = openSea()
  // 4,000 stores weigh 4,000 t. One thousand ammunition points also
  // weigh 4,000 t. Five thousand stores stay in the overlapping band.
  const first = voyage(save,'stores',4)
  const second = voyage(save,'ammo',1)
  const third = voyage(save,'stores',5)
  for (const key of ['unknown','located']) {
    assert.ok(first[key]===second[key],'public cargo type differs '+key)
    assert.ok(first[key]===third[key],'public cargo mass differs '+key)
    const v = JSON.parse(first[key])
    assert.equal(v.to_act,'cw')
    const lane = v.lanes.find(x=>x.lane===2)
    assert.equal(lane.searched,key==='unknown'?null:'small')
    assert.equal(v.support.lines.some(line=>line.includes('Lane 2') && line.includes('small')),key==='located')
    for (const name of ['sailing','planned','cargo','tons']) assert.ok(!(name in lane))
  }
  const selected = voyage(save,'stores',4,'medium')
  assert.ok(selected.unknown===first.unknown,'a sealed reply must not change the view before contact')
  const medium = JSON.parse(selected.located)
  assert.equal(medium.lanes.find(x=>x.lane===2).searched,'medium')
  assert.ok(medium.support.lines.some(line=>line.includes('Lane 2') && line.includes('medium')))
  // The smallest permitted report remains the default.
  assert.deepEqual(oracle.sizes,[['small','medium'],['small','medium']])
})

test('2:01:54 | §46.24 suppressors silence one gun and remain outside the flak targets', () => {
  assert.deepEqual(oracle.suppression,{ruling:'B',noFlak:true})
  for (const role of ['suppress','escort']) {
    const {c,squad} = searchSetup()
    const before = squad('C18').qty
    C.act(c,'recon-2-C3-8')
    C.finish(c)
    Object.assign(c,{phase:'lanes',side:'axis'})
    C.begin(c)
    C.finish(c)
    c.side = 'cw'
    C.begin(c)
    C.act(c,'support-2')
    C.act(c,role+'-2-C18')
    let draws = 0
    c.roll = () => { draws++; return 1 }
    C.finish(c)
    const suppress = role==='suppress'
    assert.ok(c.messages.some(m=>m.includes((2-Number(suppress))+' AA ('+Number(suppress)+' suppressed)')))
    assert.equal(draws===0,suppress,'only the escort is fired upon')
    if (suppress) assert.equal(squad('C18').qty,before)
    assert.equal(squad('C18').fuelled,0)
    assert.ok(A.validate(c.air))
  }
})

function scheduled() {
  const c = game(1,()=>6)
  C.begin(c)
  return c
}
function startSearch(c) {
  C.finish(c)
  c.side = 'cw'
  c.air = A.create(c)
  for (const q of c.air.cw.squadrons) q.assigned=1
  C.begin(c)
}
function replies(c) { return C.options(c).filter(x=>x.id.startsWith('reply-')) }

test('§42.53 | use exact lane weights and offer only printed alternatives at the four boundaries', () => {
  assert.equal(oracle.bounds.flat().length,12)
  for (const {tons,answers} of oracle.bounds.flat()) {
    // Isolate the weight calculation. Split one controlled cargo across two
    // stages. Each individual stage is below 5,001 t and the sum governs.
    const c = scheduled()
    const fuel = tons*8
    const part = Math.floor(fuel/2)
    c.convoys.scheduled[1].orders = [
      {lane:2,stage:1,cargo:{fuel:part}},
      {lane:2,stage:2,cargo:{fuel:fuel-part}}
    ]
    const base = JSON.stringify(c.convoys)
    assert.equal(C.validate(c.convoys),true)
    const list = replies(c)
    assert.deepEqual(list.map(x=>x.id),answers.slice(1).map(x=>'reply-1-2-'+x),tons+' t')
    assert.equal(JSON.stringify(c.convoys),base)
    const [first,other] = answers
    assert.throws(()=>C.act(c,'reply-1-2-'+first))
    if (other) {
      const id = list[0].id
      assert.equal(list[0].section,'Convoy reports')
      assert.ok(list[0].detail.includes('reported as '+first))
      assert.ok(!(list[0].priority>0))
      C.act(c,id)
      assert.throws(()=>C.act(c,id),'stale command')
      assert.equal(C.validate(c.convoys),true)
      assert.deepEqual(c.convoys.scheduled[1].replies,{2:other})
      assert.ok(replies(c)[0].detail.includes('reported as '+other))
      C.act(c,'reply-1-2-'+first)
      assert.equal(JSON.stringify(c.convoys),base,'undo must restore legacy bytes')
      C.act(c,id)
    }
    startSearch(c)
    assert.equal(C.validate(c.convoys),true)
    if (other) {
      const bad = structuredClone(c.convoys)
      bad.replies[2] = first
      assert.throws(()=>C.validate(bad))
      bad.replies[2] = other
      bad.reports[2] = 'missed'
      assert.throws(()=>C.validate(bad))
    }
    assert.deepEqual(replies(c),[])
    C.act(c,'recon-2-C3-8')
    assert.equal(c.convoys.reports[2],other??first,tons+' t')
    assert.equal(c.convoys.replies,undefined)
  }
})

test('§42.53 | a missed search discloses no selection and consumes the reply', () => {
  const choices = []
  for (const alternate of [false,true]) {
    const c = scheduled()
    c.convoys.scheduled[1].orders = [{lane:2,stage:1,cargo:{stores:4000}}]
    if (alternate) C.act(c,'reply-1-2-medium')
    startSearch(c)
    assert.throws(()=>C.act(c,'reply-1-2-small'))
    choices.push({commands:C.options(c),summary:C.summary(c)})
    C.act(c,'recon-2-C3-1')
    assert.equal(c.convoys.reports[2],'missed')
    assert.equal(c.convoys.replies,undefined)
    assert.throws(()=>C.act(c,'recon-2-C3-8'))
    choices.at(-1).after = C.summary(c)
  }
  assert.deepEqual(choices[0],choices[1])
})

test('§42.53 | edits remove obsolete replies, preserve other lanes and reject forged saves', () => {
  const c = scheduled()
  const p = c.convoys.scheduled[1]
  p.orders = [{lane:2,stage:1,cargo:{stores:5000}},{lane:3,stage:1,cargo:{stores:1500}},
              {lane:3,stage:2,cargo:{stores:1500}}]
  for (const id of ['reply-1-2-medium','reply-1-3-medium']) C.act(c,id)
  for (const fake of [{},{2:'small'},{2:'large'},{4:'medium'},{7:'medium'}]) {
    const bad = structuredClone(c.convoys)
    bad.scheduled[1].replies = fake
    assert.throws(()=>C.validate(bad))
  }
  for (const id of ['custom-1','lane-1-2','stage-1-2-1','load-1-2-1-fuel-1','back']) C.act(c,id)
  assert.deepEqual(c.convoys.scheduled[1].replies,{3:'medium'})
  assert.deepEqual(replies(c).map(x=>x.id),['reply-1-3-small'])
  assert.throws(()=>C.act(c,'reply-1-2-small'))
  C.act(c,'clear-1')
  assert.equal(c.convoys.scheduled[1].replies,undefined)
  assert.deepEqual(replies(c),[])
  assert.equal(C.validate(c.convoys),true)
})

test('§42.53 | future sealed plans remain private and expire after the search phase', () => {
  const c = scheduled()
  c.convoys.scheduled[2].orders = [{lane:2,stage:1,cargo:{stores:4000}}]
  C.act(c,'reply-2-2-medium')
  C.finish(c)
  assert.equal(c.convoys.scheduled[2].sealed,true)
  assert.equal(c.convoys.replies,undefined)
  assert.deepEqual(replies(c),[])
  c.turn = 2
  C.begin(c)
  assert.deepEqual(c.convoys.replies,{2:'medium'})
  assert.equal(c.convoys.scheduled[2],undefined)
  assert.equal(C.validate(c.convoys),true)
  c.side = 'cw'
  C.begin(c)
  C.finish(c)
  assert.equal(c.convoys.replies,undefined)
  assert.deepEqual(c.convoys.reports,{})
})

test('§56.15 | losing the destination also cancels its sealed answer', () => {
  const c = scheduled()
  c.convoys.scheduled[2].orders = [1,2,3].map(stage=>({lane:3,stage,cargo:{stores:1000}}))
  C.act(c,'reply-2-3-medium')
  C.finish(c)
  c.turn = 2
  const hex = C.lanes(c,2).find(x=>x.lane===3).hex
  c.view.pieces.enemy = {id:'enemy',side:'cw',kind:'combat',toe:1,location:{hex}}
  C.begin(c)
  assert.ok(c.messages.some(m=>m.includes('Lane 3 cancelled')))
  assert.deepEqual(c.convoys.sailing,[])
  assert.equal(c.convoys.replies,undefined)
  assert.equal(C.validate(c.convoys),true)
})
