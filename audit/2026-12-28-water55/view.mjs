// Retain just the acting side's public input to the heuristic for the
// first rescue. Keep the accepted order, all earlier orders and all
// troop changes in a separate native replay against the original save.
export function project(v,first){
  const park=first.campaign?.split('-')[1]
  const commands=v.support.commands.filter(c=>c.id.startsWith('run-'+park+'-')&&
    c.id.endsWith('-water')&&c.priority>=10&&c.priority<20)
  const targets=new Set(commands.map(c=>c.hex))
  const pieces={},units={},pins=[],withdrawals_due={}
  for(const p of Object.values(v.pieces)){
    if(p.side!==v.to_act||!targets.has(p.location?.hex))continue
    const {id,side,location,kind,toe,motorised,garrison_of,guard,reserve,status,engaged,attached_to,unit_type}=p
    pieces[id]={id,side,location,kind,toe,motorised,garrison_of,guard,reserve,status,engaged,attached_to,unit_type}
    if(v.field.units[id])units[id]={dry:v.field.units[id].dry}
    if(v.field.pins.includes(id))pins.push(id)
    if(v.withdrawals_due?.[id])withdrawals_due[id]=v.withdrawals_due[id]
  }
  const {to_act,combined,over,weather}=v
  return {first,view:{combined,to_act,over,weather,support:{phase:v.support.phase,commands},
    pieces,field:{pins,units},withdrawals_due}}
}
