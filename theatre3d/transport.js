// Legible Land transport from the acting side's current view only. Never
// combine these parked convoys with the general pool or Combined truck parks.
export function landTransport(view){
  const byHex=new Map(),side=view?.to_act
  if(!side||view.over||view.combined)return byHex
  function at(hex){
    if(!byHex.has(hex))byHex.set(hex,{parked:[],loads:[],light:0,medium:0,heavy:0})
    return byHex.get(hex)
  }
  const rows=view.supply_convoys?.[side]||[]
  for(const [i,row] of rows.entries()){
    if(!row.hex||row.eliminated)continue
    const site=at(row.hex)
    const {light,medium,heavy}=row.trucks
    site.light+=light;site.medium+=medium;site.heavy+=heavy
    site.parked.push({number:i+1,light,medium,heavy})
  }
  // A mobile supply can leave the convoy hex. Its points travel with it.
  for(const p of Object.values(view.pieces||{})){
    const hex=p.location?.hex
    if(!hex||p.side!==side||!['supply-unit','dummy-supply-unit'].includes(p.kind))continue
    if(!p.motorised&&!byHex.get(hex)?.parked.length)continue
    const short=p.kind==='dummy-supply-unit'
    const number=p.id.split(':').at(-1).replace(/^dummy-/,'')
    at(hex).loads.push({name:(short?'Dummy ':'Supply ')+number,held:p.motorised||0,need:short?6:30})
  }
  return byHex
}

// The 3D bridge is local. Do not reuse its previous report on a remote
// board, when screens are handed over or while a computer seat is acting.
export function visibleTransport(board,byHex){
  if(!byHex?.size||board.closest('[data-watching],.app[inert]')||
    board.closest('.body')?.querySelector('[data-testid=online]'))return null
  return byHex
}

export function transportText(site){
  if(!site)return ''
  const parts=[]
  for(const {number,light,medium,heavy} of site.parked){
    const cargo=[medium&&medium+' medium',heavy&&heavy+' heavy',light&&light+' light (no lift)'].filter(Boolean)
    parts.push('Convoy '+number+' · '+(cargo.length?cargo.join(', ')+' parked':'Empty · return point'))
  }
  for(const {name,held,need} of site.loads)parts.push(name+' · '+held+'/'+need+' transport')
  return parts.join('   /   ')
}
