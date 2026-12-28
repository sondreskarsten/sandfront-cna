// Everything here comes from the active commander's reach offer. Never
// simulate a route or infer that the absence of a warning means safe passage.
export const fuelCost=r=>(r.fuel??0)+(r.carrier_fuel??0)

export function caution(r){
  if(r.short)return 'Stops short'
  if(r.ends_in_zoc)return 'Enemy control'
  if(r.dp)return 'Cohesion cost'
  if(r.may_be_interrupted)return 'May stop early'
  return ''
}

export function routeWarnings(r){
  const notes=[]
  if(r.short)notes.push(r.short+' '+(r.short===1?'hex':'hexes')+' short')
  if(r.ends_in_zoc)notes.push('Enemy control')
  if(r.dp)notes.push('Up to '+r.dp+' DP')
  if(r.may_be_interrupted)notes.push('May stop early')
  return notes.join(' · ')||'No listed warning'
}

// Rows are sorted by CP, then steps and coordinates in map-orders. Return
// only routes actually offered, even when a path passes a hex en route.
export function compareRoutes(rows,current,previous,low){
  if(!current)return []
  const picks=[current]
  const add=row=>{
    if(row&&picks.length<3&&!picks.includes(row))picks.push(row)
  }
  add(previous)
  add(low)
  const path=current.route.path
  const follows=(a,b)=>a.every((hex,i)=>b[i]===hex)
  // Prefer an earlier stop on this approach or a single step beyond it.
  // A cheaper route to the same intermediate hex can take a different path.
  if(picks.length<3){
    let prior,next
    for(const row of rows){
      const other=row.route.path
      if(other.length<path.length&&other.length>(prior?.route.path.length??0)&&follows(other,path))prior=row
      if(!next&&other.length===path.length+1&&follows(path,other))next=row
    }
    add(prior)
    add(next)
  }
  if(picks.length<3){
    const differs=r=>r.cp!==current.route.cp||fuelCost(r)!==fuelCost(current.route)||
      routeWarnings(r)!==routeWarnings(current.route)||r.path.length!==path.length
    for(const row of rows){
      if(differs(row.route))add(row)
      if(picks.length===3)break
    }
    for(const row of rows){
      add(row)
      if(picks.length===3)break
    }
  }
  return picks
}
