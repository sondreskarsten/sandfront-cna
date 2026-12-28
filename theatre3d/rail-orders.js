// Naval rail commands expose endpoints but no path. Keep unexpected formats
// in the generic order list. Never use the private campaign ledger or preview.
export function railOrder(c,valid){
  const to=c.hex
  if(!to||!valid(to)||c.section!=='Railway')return null
  if(c.id==='rolling-stock-'+to)return {to,kind:'Rolling stock',action:'Buy stock'}
  const arrow=' → '+to
  if(c.from&&valid(c.from)&&to!==c.from){
    const unit=c.title.split(' · ')[0]
    const riders=c.riders||[unit]
    if(riders.length&&c.title===unit+' · '+c.from+arrow&&c.id==='train-'+riders.join('+')+'-'+to)
      return {from:c.from,to,kind:'Troops',cargo:unit,count:riders.length,action:'Send troops'}
  }
  const [route,cargo]=c.title.split(' · ')
  const from=route.slice(0,5)
  if(!cargo||from===to||route!==from+arrow||!valid(from))return null
  const freight=/^[\d.,]+ (fuel|ammo|stores)$/.exec(cargo)
  if(freight&&c.id==='rail-'+from+'-'+to+'-'+freight[1])
    return {from,to,kind:'Freight',cargo,action:'Send freight'}
  const park=/^rail-trucks-(T\d+)-/.exec(c.id)?.[1]
  if(park&&c.id==='rail-trucks-'+park+'-'+to&&/^[\d.,]+ \w+ trucks$/.test(cargo))
    return {from,to,kind:'Trucks',cargo:park+' · '+cargo,action:'Send trucks'}
  return null
}

export function railDetail(row){
  const {kind}=row.rail
  if(kind==='Rolling stock')return row.detail+'. Orders refresh after purchase.'
  if(kind==='Freight')return row.detail+'. Only more '+row.rail.cargo.split(' ').at(-1)+' can follow in this direction. Return capacity is separate.'
  const rest=row.rail.truckStage?'Riders miss this stage’s rest. ':'Riders can rest next stage. '
  return '0 CP · 0 fuel. '+(kind==='Trucks'?'Trucks count as moved. ':rest)+
    'Closes this direction for the '+(row.rail.truckStage?'stage.':'turn.')
}

export function railEnds(container,r,locate){
  container.replaceChildren()
  container.hidden=!r?.from
  if(container.hidden)return
  for(const [label,h] of [['From',r.from],['To',r.to]]){
    const button=document.createElement('button')
    button.type='button'
    button.dataset.endpoint=h
    button.textContent=label+' '+h
    button.onclick=()=>locate(h)
    container.append(button)
  }
}

// Project only the endpoint outlines. The map itself inverts the vertical
// axis and pitches text away from the player. No intermediate path is public.
export function railLabels(board,selection){
  let labels=[],frame=0
  function clear(){
    cancelAnimationFrame(frame)
    frame=0
    for(const label of labels)label.remove()
    labels=[]
  }
  function position(){
    frame=0
    const map=board.getBoundingClientRect()
    const end=Array.from(selection.children,shape=>shape.getBoundingClientRect())
    const xs=end.map(rect=>rect.left+rect.width/2-map.left)
    const close=xs.length===2&&Math.abs(xs[0]-xs[1])<112
    labels.forEach((label,i)=>{
      const x=xs[i],y=end[i].top-map.top
      label.hidden=x<0||x>map.width||y<62||y>map.height
      if(label.hidden)return
      const offset=close?(xs[0]<=xs[1]?1:-1)*(i?1:-1)*(112-Math.abs(xs[0]-xs[1]))/2:0
      label.style.left=Math.max(60,Math.min(map.width-60,x+offset))+'px'
      label.style.top=y+'px'
    })
  }
  function schedule(){
    if(labels.length&&!frame)frame=requestAnimationFrame(position)
  }
  function show(row){
    clear()
    const r=row?.rail
    if(!r)return
    const load=r.kind==='Freight'?r.cargo:r.kind==='Trucks'?r.cargo.split(' · ')[1].split(' ')[0]+' trucks':r.count>1?r.count+' units':'1 unit'
    const amounts=r.from?['−'+load,'+'+load]:[row.detail.split(' · ')[0]]
    labels=amounts.map((amount,i)=>{
      const label=document.createElement('span')
      label.className='rail-delta'
      label.dataset.site=row.sites[i]
      label.setAttribute('aria-hidden','true')
      label.textContent=amount
      board.append(label)
      return label
    })
    schedule()
  }
  return {clear,show,schedule}
}
