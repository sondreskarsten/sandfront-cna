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

export function supplySites(report,bySite,valid){
  const sites=new Map()
  function at(h){
    if(!sites.has(h))sites.set(h,{hex:h,water:0,stores:0,needs:[],incoming:[],outgoing:[]})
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
  if(s.dump)lines.push('Depot',...[ 'fuel','ammo','stores','water' ].map(k=>(s[k]??0)+' '+k))
  if(s.truck)lines.push(s.truck+' trucks')
  return lines.join(' · ')
}

export function describeSite(site,phase){
  const lines=[]
  if(site.needs.length)lines.push(site.needs.length===1?site.needs[0]:site.needs.length+' units report shortages')
  if(site.stock)lines.push(inventory(site))
  if(phase==='convoy'){
    if(!site.incoming.length&&site.needs.length)lines.push('No truck delivery to '+site.hex+' is listed now.')
    if(site.outgoing.length)lines.push(site.outgoing.length+' outgoing delivery options')
  }
  return lines.join('\n')
}

// Group the complete offer list by direction relative to the selected
// site. Repeated captions can refer to different parks, even at one depot.
export function optionLabel(row,site){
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
    const info=needs(s)||(s.stock?.dump?'Depot':s.stock?.truck?'Truck park':'')
    groups[group].append(new Option([place(s.hex),info].filter(Boolean).join(' · '),s.hex))
  }
  select.append(...groups.filter(g=>g.childElementCount))
}

export function showEnds(el,trip,sites,locate){
  el.replaceChildren()
  el.hidden=!trip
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
