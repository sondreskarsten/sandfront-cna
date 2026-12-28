// Optional full-campaign experiment. The regular commander still ranks all
// purchases. After six Axis points, try one extra gun with a viable receiver.
// No module installation, mutation of the active save or fabricated orders.
const sum = (rows,weight) => rows.reduce((total,row)=>total+weight(row),0)
const stamp = step => ({turn:Math.floor((step-1)/3)+1,stage:1+(step-1)%3})
const move = (g,id,base) => {
  const view=JSON.parse(g.view())
  if(view.to_act!=='axis' || view.support?.phase!=='production' || !view.support.commands.some(x=>x.id===id))return false
  // The commander exposes only a shortlist. Avoid changing port if a later
  // step is legal in the rule engine but missing from that shortlist.
  const menu=base?.candidates(g,view)
  if(menu && (menu[0]?.order?.campaign!=='end' || !menu.some(x=>x.order.campaign===id)))return false
  return !!JSON.parse(g.apply('axis',JSON.stringify({campaign:id}))).ok
}

// Forecast under an unchanged board and successful shipping. This detached
// ledger asks the native engine to nominate a receiver, quote a direct trip
// if needed and offer actual absorption. It cannot change a campaign.
function receipt(c,view,row,port,due) {
  const {SandProduction:P,SandLogistics:L}=globalThis
  const a=c.production.axis
  const f={side:'axis',phase:'arrivals',scenario:c.scenario,group:c.group,
    turn:due,stage:1,map:c.map,view:{...view,replacement_room:a.targets},
    roll(){throw Error('Forecast cannot roll dice')},
    effect(){throw Error('Forecast cannot change units')}}
  f.logistics=L.create(f)
  f.production=P.create(f)
  f.logistics.axis=structuredClone(c.logistics.axis)
  f.production.axis=structuredClone(a)
  f.production.axis.menu=null
  const ledger=f.production.axis
  P.land(f,port.hex,{[row.id]:1})
  const lot=ledger.stocks.find(l=>l.uid>a.serial && l.id===row.id && l.n===1)
  if(!lot?.recipient || lot.ready>333)return null
  const id=lot.recipient,to=view.pieces[id]?.location?.hex
  // The native need already deducts remote stock. Reserve local and
  // dispatched lots against the receiver's remaining room as well.
  const promised=sum(a.stocks.filter(s=>s.recipient===id && s.id===row.id &&
    (s.transit || s.hex===to || s.hex===port.hex)),s=>s.n)
  if(!to || !(a.targets?.[id]>promised))return null
  let ready=lot.ready
  if(to!==port.hex){
    Object.assign(f,stamp(ready),{phase:'drafts'})
    const send=P.options(f).find(x=>x.id==='move-'+lot.uid+'-'+to && x.priority>0)
    if(!send)return null
    P.act(f,send.id)
    const trip=ledger.stocks.find(l=>l.id===row.id && l.recipient===id && l.hex===to && l.transit)
    if(!trip || trip.ready>333)return null
    ready=trip.ready
  }
  Object.assign(f,stamp(ready),{phase:'replacement'})
  const issue=P.options(f).find(x=>x.id==='attach-'+row.id+'-'+id+'-1' && x.priority>0)
  return issue ? {receiver:id,hex:to,ready} : null
}

export function nextPurchase(game,view=JSON.parse(game.view()),base) {
  if(view.scenario!=='campaign-game' || view.to_act!=='axis' || view.support?.phase!=='production')return null
  const {SandProduction:P,SandConvoys:C}=globalThis
  const c=game.ctx({side:'axis'}),a=c.production?.axis,t=c.turn,due=t+2
  if(!a || due>111 || ![2,3,6].includes(a.lane) || a.stage!==1 || (a.menu && a.menu!=='destination'))return null
  const spent=sum(Object.values(a.orders),r=>r[t]??0)
  if(spent!==6 && spent!==7)return null
  const booked=a.incoming.filter(d=>d.due===due)
  // Only extend a normal six-point Tripoli plan. Restore the original
  // destination immediately after the one-point order, even after reload.
  if(sum(booked.filter(x=>x.lane===2 && x.stage===1),x=>x.n)!==6)return null
  if(spent===7){
    if(a.lane===2 || !booked.some(d=>d.lane===a.lane && d.stage===1 && d.n===1))return null
    return {id:a.menu?'port-2-1':'destination',restore:true}
  }
  const estimate=C.forecast(c,due)
  const free=estimate.minimum/2-estimate.truckTons-sum(booked,d=>d.n*P.product(d.id).tons)
  const open=C.ports(c).filter(p=>p.owner==='axis' && p.level>0).map(p=>p.hex)
  const ports=C.lanes(c,due).filter(p=>['Benghazi','Tobruk'].includes(p.port) &&
    open.includes(p.hex) && (a.lane===2 || a.lane===p.lane))
  for(const port of ports){
    const trial=game.fork()
    try{
      const path=a.lane===port.lane?[]:[...(a.menu?[]:['destination']),'port-'+port.lane+'-1']
      if(!path.every(id=>move(trial,id,base)))continue
      const offers=JSON.parse(trial.view()).support?.commands??[]
      for(const item of offers){
        const m=/^buy-((?:de|it)\d+)-1$/.exec(item.id)
        if(!m)continue
        const row=P.product(m[1])
        // Uncrating needs no battalion instructor. The experiment does
        // not assume a teacher can be moved to a future training site.
        if(row.kind!=='gun' || row.train!==1 || row.local || !(free>=row.tons))continue
        const gap=a.need[row.id]-sum(a.incoming.filter(x=>x.id===row.id),x=>x.n)
        if(!(gap>=1))continue
        const plan=receipt(c,view,row,port,due)
        if(!plan)continue
        // Confirm the entire transaction, including the return to lane 2,
        // on a fork before proposing the first ordinary order.
        if(![item.id,'destination','port-2-1'].every(id=>move(trial,id,base)))break
        return {id:path[0]??item.id,buy:item.id,lane:port.lane,port:port.hex,due,
          gap,tons:row.tons,free,...plan}
      }
    }finally{trial.free()}
  }
  return null
}

// Pass the result as the optional staff argument to a local play harness.
// Existing ids, orders and the original policy object are never changed.
export function purchaseStaff(base,{turn}={}) {
  const candidates=(game,view=JSON.parse(game.view()))=>{
    const choices=base.candidates(game,view)
    if(choices[0]?.order?.campaign!=='end' || (turn && view.clock.game_turn!==turn))return choices
    const proposal=nextPurchase(game,view,base)
    if(!proposal)return choices
    const pick=choices.find(o=>o.order?.campaign===proposal.id)
    return pick?[pick,...choices.filter(o=>o!==pick)]:choices
  }
  return {...base,candidates,choose:(game,view)=>candidates(game,view)[0]?.id??null}
}
