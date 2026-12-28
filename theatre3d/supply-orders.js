// Truck deliveries expose a destination and a caption, but no path. Match
// the current order format only. An unfamiliar order stays in the normal
// order list with its own location, never an inferred source or price.
export function delivery(command,valid){
  const id=/^run-(T\d+)-([A-EM]\d{4})-(water|stores|fuel|ammo)$/.exec(command.id)
  if(!id||command.hex!==id[2])return null
  const title=/^([A-EM]\d{4}) → ([A-EM]\d{4}) · ([\d.,]+) (water|stores|fuel|ammo)$/.exec(command.title)
  if(!title||title[2]!==id[2]||title[4]!==id[3]||!valid(title[1])||!valid(title[2]))return null
  return {from:title[1],to:id[2],cargo:title[3]+' '+id[3],kind:id[3],park:id[1]}
}

// Only the inland edge is a selectable map site. Use the dispatch quote,
// without deriving an origin, a route or a price from a caption.
export function roadDelivery(command,valid){
  const r=command.haul
  if(!r||command.section!=='Off-map road'||command.id!=='road-'+r.park+'-'+r.kind||
    !/^T\d+$/.test(r.park)||!['water','fuel','stores','ammo'].includes(r.kind)||
    !['Tripoli','Tunisia','Tunis'].includes(r.from)||r.to!=='A2703'||!valid(r.to)||
    !['light','medium','heavy'].includes(r.class)||
    ![r.stages,r.count].every(n=>Number.isSafeInteger(n)&&n>0)||
    ![r.amount,r.fuel,r.extra].every(n=>Number.isFinite(n)&&n>=0)||r.amount===0||r.extra>r.fuel||
    typeof r.keep!=='boolean'||typeof r.dump!=='boolean')return null
  return r
}

export function roadArrival(road){
  if(road.keep)return 'No depot. This load stays on the trucks unless a depot is ready at arrival.'
  if(!road.dump)return 'No depot. Local troops can draw loose supplies. Build a depot to reload them.'
  return 'Unload at the depot. Reload for the front one stage after arrival if a route is open.'
}

export function supplySites(report,bySite,valid){
  const sites=new Map()
  function at(h){
    if(!sites.has(h))sites.set(h,{hex:h,water:0,stores:0,needs:[],incoming:[],outgoing:[],roads:[]})
    return sites.get(h)
  }
  for(const stock of report.sites)if(valid(stock.hex))at(stock.hex).stock=stock
  for(const need of report.needs)if(valid(need.hex)){
    const site=at(need.hex)
    if(need.water)site.water++
    if(need.stores)site.stores++
    site.needs.push(need.name)
  }
  for(const [hex,items] of bySite){
    const site=at(hex)
    for(const row of items){
      if(row.trip?.to===hex)site.incoming.push(row)
      if(row.trip?.from===hex)site.outgoing.push(row)
      if(row.road?.to===hex)site.roads.push(row)
    }
  }
  return sites
}

export function needs(site){
  return [site.water&&site.water+' dry',site.stores&&site.stores+' short of stores'].filter(Boolean).join(' · ')
}

// Only narrow the published choices. A shipment is not itself an issue to
// a unit. Never infer an amount required, an unseen unit or a missing route.
export function reliefOrders(rows,sites,kind){
  if(kind!=='water'&&kind!=='stores')return rows
  const count=row=>sites.get(row.trip.to)?.[kind]||0
  return rows.filter(r=>r.trip?.kind===kind&&count(r)>0)
    .sort((a,b)=>count(b)-count(a))
}

function inventory(site){
  const s=site.stock
  if(!s)return ''
  const lines=[]
  if(s.dump)lines.push(s.loose?'Loose stock':'Depot',...[ 'fuel','ammo','stores','water' ].map(k=>(s[k]??0)+' '+k))
  if(s.truck)lines.push(s.truck+(s.truck===1?' truck':' trucks'))
  return lines.join(' · ')
}

export function describeSite(site,phase){
  const lines=[]
  if(site.needs.length)lines.push(site.needs.length===1?site.needs[0]:site.needs.length+' units report shortages')
  if(site.stock)lines.push(inventory(site))
  if(phase==='convoy'){
    if(site.stock?.received){
      const cargo=Object.entries(site.stock.received).map(([kind,n])=>n+' '+kind).join(' · ')
      lines.push('Just arrived · '+cargo+'. '+(site.stock.loose?'Build a depot to reload.':'Reload next stage.'))
    }
    if(site.roads?.length)lines.push(site.roads.length+' off-map loads available · travel starts next stage')
    else if(!site.incoming.length&&site.needs.length)lines.push('No truck delivery to '+site.hex+' is listed now.')
    if(site.outgoing.length)lines.push(site.outgoing.length+' outgoing delivery options')
  }
  return lines.join('\n')
}

// Group the complete offer list by direction relative to the selected
// site. Repeated captions can refer to different parks, even at one depot.
export function optionLabel(row,site){
  if(row.road){
    const r=row.road
    return r.amount+' '+r.kind+' from '+r.from+' · '+r.park+' · '+r.stages+' stages'
  }
  // Many first-line offers share a truck count and class. Identify both
  // the park and the recipient before the player commits to a preview.
  const park=/^attach-(T\d+)(?:-unit:.+)?$/.exec(row.id)?.[1]
  if(park&&row.section==='First line'){
    const name=/^Assign to (.+) · (T\d+)$/.exec(row.detail)
    if(name&&name[2]===park)
      return [site===row.hex?'':row.hex,park+' → '+name[1]].filter(Boolean).join(' · ')
  }
  const t=row.trip
  if(!t)return null
  const price=row.detail?.match(/[\d.]+ CP\b/)?.[0]
  const route=t.from===site?'to '+t.to:t.to===site?'from '+t.from:t.from+' → '+t.to
  return [t.cargo+' '+route,t.park,price].filter(Boolean).join(' · ')
}

export function fillSites(select,sites,place){
  select.replaceChildren(new Option('All locations · '+sites.size,''))
  const groups=['Reported shortages','Depots and trucks','Other orders'].map(label=>{
    const g=document.createElement('optgroup')
    g.label=label
    return g
  })
  const ordered=[...sites.values()].sort((a,b)=>b.water-a.water||b.stores-a.stores||a.hex.localeCompare(b.hex))
  for(const s of ordered){
    const group=s.needs.length?0:s.stock?1:2
    const info=needs(s)||(s.stock?.loose?'Loose stock':s.stock?.dump?'Depot':s.stock?.truck?'Truck park':'')
    groups[group].append(new Option([place(s.hex),info].filter(Boolean).join(' · '),s.hex))
  }
  select.append(...groups.filter(g=>g.childElementCount))
}

export function showEnds(el,trip,sites,locate,road){
  el.replaceChildren()
  el.hidden=!trip&&!road
  el.classList.toggle('road',!!road)
  if(road){
    const start=document.createElement('span'),journey=document.createElement('span'),end=document.createElement('button')
    start.textContent=road.from
    const origin=document.createElement('small')
    origin.textContent='Load now'
    start.append(origin)
    journey.className='travel'
    journey.textContent=road.stages+' stages'
    const line=document.createElement('span')
    line.setAttribute('aria-hidden','true')
    for(let i=0;i<Math.min(road.stages,12);i++)line.append(document.createElement('i'))
    journey.append(line)
    end.type='button'
    end.dataset.endpoint=road.to
    end.textContent='Nofilia ↗'
    const dest=document.createElement('span')
    dest.textContent=road.to+' · '+(road.dump?'Depot':'No depot')
    end.append(dest)
    end.onclick=()=>locate(road.to)
    el.append(start,journey,end)
    return
  }
  if(!trip)return
  for(const [hex,label] of [[trip.from,'From'],[trip.to,'To']]){
    const site=sites.get(hex),btn=document.createElement('button')
    btn.type='button'
    btn.dataset.endpoint=hex
    btn.textContent=label+' '+hex+' ↗'
    const caption=hex===trip.from&&site.stock?.dump
      ?(site.stock[trip.kind]??0)+' '+trip.kind+' at depot':needs(site)
    if(caption){
      const extra=document.createElement('span')
      extra.textContent=caption
      btn.append(extra)
    }
    btn.onclick=()=>locate(hex)
    el.append(btn)
  }
}
