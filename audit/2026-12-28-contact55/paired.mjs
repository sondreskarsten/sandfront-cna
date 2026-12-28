import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {Game,LandOrders} from '../../land-runtime.mjs'
import {rank,approach,free,at,distance,fuelBill} from './approach.mjs'

const sha=s=>createHash('sha256').update(s).digest('hex')
const stamp=v=>v.clock.game_turn+'.'+v.clock.stage
const fighters=v=>Object.values(v.pieces).filter(p=>p.kind==='combat' && p.toe>0 &&
  at(p) && !p.guard && p.unit_type!=='Infantry guard')
const counters=()=>({orders:0,moves:0,starts:0,interruptions:0,steps:0,cp:0,fuel:0,
  combatCP:0,assaults:0,resolved:0,losses:0,breakdown:0,surrendered:0})
const both=()=>({axis:counters(),cw:counters()})

// Independent of the proposal. Price a bounded sample at the decision
// to end movement. A route is evidence of mobility, not spare army CP.
function inspect(g,v,queries,sample){
  const side=v.to_act,own=fighters(v).filter(p=>p.side===side)
  const idle=own.filter(p=>!p.cp_spent)
  const parent=p=>v.pieces[p.attached_to]
  const leader=p=>parent(p)&&at(parent(p))===at(p)?leader(parent(p)):p
  const moved=new Set(v.moved)
  const report={troops:own.length,idle:idle.length,idleArmed:idle.filter(p=>v.field.units[p.id]?.ammo>0).length,
    movedHeads:Object.values(v.pieces).filter(p=>p.side===side&&at(p)&&
      ['combat','hq'].includes(p.kind)&&moved.has(p.id)&&leader(p)===p).length,
    asked:queries.length,empty:queries.filter(q=>!q.ok?.length).length,
    fuelBlocked:queries.filter(q=>!q.ok?.length&&q.fuel_shortfall).length}
  if(!sample)return report
  const before=g.save()
  const foes=[...new Set(fighters(v).filter(p=>p.side!==side).map(at))]
  const gap=h=>Math.min(...foes.map(t=>distance(h,t)))
  const candidates=[...new Set(own.map(leader))].filter(p=>!moved.has(p.id)&&!p.garrison_of&&!p.reserve)
    .map(p=>({p,d:gap(at(p))})).filter(x=>x.d<=10).sort((a,b)=>a.d-b.d)
  report.near=candidates.length
  report.sample=candidates.slice(0,12).map(({p,d})=>{
    const group=own.filter(q=>leader(q)===p)
    const ordinary=queries.find(q=>q.ids[0]===p.id)
    const quote=ordinary||JSON.parse(g.reachable(side,JSON.stringify([p.id]),'move'))
    const choices=quote.ok?.filter(r=>r.path.length && r.hex!==at(p))||[]
    const routes=choices.filter(r=>!r.dp&&!r.short&&!r.may_be_interrupted)
    const contact=routes.filter(r=>gap(r.hex)===1)
    const [best]=(contact.length?contact:routes).sort((a,b)=>a.cp-b.cp||a.fuel-b.fuel)
    const item={head:p.abbreviation||p.id,hex:at(p),distance:d,asked:!!ordinary,
      dry:group.filter(q=>v.field.units[q.id]?.dry).length,
      short:group.filter(q=>v.field.units[q.id]?.short).length,
      routes:choices.length,direct:contact.length}
    if(quote.illegal)item.refused=quote.illegal.case
    if(quote.fuel_shortfall&&!choices.length)item.fuelGap=quote.fuel_shortfall.short
    if(best){
      const move={pieces:[p.id],path:best.path}
      const res=JSON.parse(g.preview(side,JSON.stringify({move})))
      if(res.ok?.some(e=>e.moved?.to===best.hex&&e.moved.pieces.includes(p.id))){
        item.preview={to:best.hex,cp:best.cp,fuel:best.fuel}
      }else item.preview=res.hidden||res.illegal?.case||'unconfirmed'
    }
    return item
  })
  assert.ok(before===g.save(),'Route survey changed the game')
  return report
}

function condition(v,offer){
  const before=offer.stack.map(id=>v.pieces[id]).filter(p=>p?.kind==='combat'&&at(p)&&p.toe)
  const enemy=fighters(v).filter(p=>p.side!==offer.side)
  const sum=f=>before.filter(f).reduce((n,p)=>n+p.toe,0)
  return {stage:stamp(v),strength:sum(()=>true),
    adjacent:sum(p=>enemy.some(q=>distance(at(q),at(p))===1)),
    dry:sum(p=>v.field.units[p.id]?.dry),short:sum(p=>v.field.units[p.id]?.short),
    carryingAmmo:sum(p=>v.field.units[p.id]?.ammo>0)}
}

function play(source,stages,act,sample){
  const fresh=typeof source==='number'
  const g=fresh?Game.combinedWithOpening('campaign-game',BigInt(source),true,{}):Game.load(source)
  const trial=approach(),orders=createHash('sha256'),offers=[],reports=[],battles=[],follow=[]
  try{
    if(fresh)LandOrders.deploy(g)
    let v=g.presentation(),counts=both(),n=0,watch
    const start=sha(g.save())
    while(!v.over&&reports.length<stages){
      assert.ok(++n<=600*stages,'Decision limit')
      const side=v.to_act,s=counts[side]
      if(watch&&side===watch.side&&free(v)&&!follow.some(t=>t.stage===stamp(v)))follow.push(condition(v,watch))
      const before=v.paused?g.save():null
      const {first,queries}=rank(g,v)
      const option=trial.propose(g,v,first.order)
      if(before)assert.ok(before===g.save(),'Scoring changed the game')
      if(option){
        const {stack,...rest}=option.detail
        offers.push({...rest,pieces:stack.length,decision:n,prefix:orders.copy().digest('hex'),ordinary:first.id})
        if(!watch){watch=option.detail;follow.push(condition(v,watch))}
      }
      const order=act&&option?option.order:first.order
      if(free(v)&&['pass','end-segment'].includes(order))s.finish=inspect(g,v,queries,sample&&reports.length===0)
      orders.update(JSON.stringify([side,order]))
      const answer=JSON.parse(g.apply(side,JSON.stringify(order)))
      assert.ok(answer.ok,JSON.stringify([stamp(v),side,order,answer.illegal]))
      const events=answer.ok
      trial.accepted(v,order,events,queries)
      s.orders++
      if(order.move){
        s.moves++
        const steps=events.flatMap(e=>e.moved?[e.moved]:[])
        if(steps.length)s.starts++
        s.steps+=steps.length
        const paid=steps.reduce((sum,m)=>sum+m.cost,0)
        s.cp+=paid
        s.fuel+=fuelBill(events)
        if(events.some(e=>e['move-interrupted']))s.interruptions++
        if(act&&option){
          assert.equal(steps.length,1)
          assert.equal(steps[0].to,option.detail.step)
          assert.deepEqual(steps[0].pieces,option.detail.stack)
          assert.equal(paid,option.detail.stepCP)
          assert.equal(fuelBill(events),option.detail.stepFuel)
        }
      }
      if(order.assault)s.assaults++
      const owner=id=>counts[v.pieces[id]?.side]
      for(const e of events){
        for(const [k,m] of [['losses','losses'],['broke-down','breakdown'],['combat-cp','combatCP']]){
          const event=e[k]
          if(event)owner(event.piece)[m]+=k==='combat-cp'?event.cost:event.points
        }
        for(const id of e.surrendered?.pieces||[])owner(id).surrendered++
        const a=e.assault
        if(a){
          const attacker=v.pieces[a.attackers[0]].side
          counts[attacker].resolved++
          battles.push([stamp(v),attacker,a.target,a.attacker_raw,a.defender_raw,a.attacker.toe_lost,a.defender.toe_lost])
        }
      }
      const next=g.presentation()
      if(stamp(next)!==stamp(v)||next.over){
        reports.push({stage:stamp(v),...counts})
        counts=both()
      }
      v=next
    }
    return {start,offers,reports,battles,follow,orders:orders.digest('hex'),end:sha(g.save())}
  } finally {g.free()}
}

const [from='97',amount='2']=process.argv.slice(2)
const source=/^\d+$/.test(from)?Number(from):readFileSync(from,'utf8')
const stages=Number(amount)
assert.ok(Number.isSafeInteger(stages)&&stages>=1&&stages<=333)
const control=play(source,stages,false,true),treatment=play(source,stages,true,false)
assert.equal(control.start,treatment.start)
assert.deepEqual(control.offers[0],treatment.offers[0])
if(!control.offers.length){
  assert.equal(control.orders,treatment.orders)
  assert.equal(control.end,treatment.end)
}
const inputs=typeof source==='number'?{seed:source}:{snapshot:sha(source)}
console.log(JSON.stringify({inputs,stages,control,treatment}))
