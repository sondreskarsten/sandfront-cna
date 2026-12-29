// Diagnostic only. The reported relief is an estimate of individual
// combat units. A whole HQ movement can still be blocked by a dry member.
const at=p=>p?.location?.hex

export function rescue(v,cmd){
  const id=/^run-(T\d+)-([A-E]\d{4})-water$/.exec(cmd?.id)
  const text=/^([A-E]\d{4}) → ([A-E]\d{4}) · (\d+) water$/.exec(cmd?.title)
  const details=/^(\d+) \w+ trucks? · ([\d.]+) CP · (\d+) fuel · (\d+) water(?: \(\d+ on board\))? · estimated relief for (\d+) dry combat units? · (\d+) breakdown points$/.exec(cmd?.detail)
  if(!id || !text || !details || cmd.hex!==id[2] || text[2]!==id[2] ||
     !(cmd.priority>=10&&cmd.priority<20))return
  const [,count,cp,fuel,water,relief,bp]=details.map(Number)
  if(![count,cp,fuel,water,relief,bp].every(Number.isFinite))return
  const hex=cmd.hex
  const pieces=Object.values(v.pieces).filter(p=>p.side===v.to_act&&at(p)===hex)
  if(!pieces.length||pieces.some(p=>!['hq','combat'].includes(p.kind)||!p.toe||p.motorised||
    p.garrison_of||p.guard||p.reserve||p.status==='in-training'||p.engaged||v.field.pins?.includes(p.id)||
    v.withdrawals_due?.[p.id]||!(v.field.units[p.id]?.dry>0)))return
  const heads=pieces.filter(p=>!p.attached_to)
  if(heads.length!==1||heads[0].kind!=='hq')return
  const followers=new Set([heads[0].id])
  for(let i=1;i<pieces.length;i++)for(const p of pieces)if(followers.has(p.attached_to))followers.add(p.id)
  if(followers.size!==pieces.length)return
  const troops=pieces.filter(p=>p.kind==='combat')
  if(!troops.length||troops.some(p=>!/^(Tank|Recce|Artillery) /.test(p.unit_type)))return
  const need=pieces.reduce((n,p)=>n+p.toe,0)*(v.weather==='hot'?2:1)
  return {id:cmd.id,park:id[1],from:text[1],to:hex,amount:+text[3],count,cp,fuel,water,bp,relief,need,
    combat:troops.length,head:heads[0].id}
}

// Only consider a change to the first emergency dispatch. The engine
// must continue to offer both orders from the very same truck park.
export function wholeColumn(v,ordinary){
  if(!v.combined||v.over||v.support?.phase!=='convoy'||!v.field?.units)return
  const commands=v.support.commands
  const partial=rescue(v,commands.find(c=>c.id===ordinary?.campaign))
  if(!partial||partial.amount>=partial.need||partial.relief>=partial.combat)return
  for(const cmd of commands){
    if(!cmd.id.startsWith('run-'+partial.park+'-')||!cmd.id.endsWith('-water'))continue
    const q=rescue(v,cmd)
    if(!q||q.from!==partial.from||q.to===partial.to||q.amount<q.need||
      q.amount>=partial.amount||q.count!==partial.count||q.cp>partial.cp||
      q.fuel>partial.fuel||q.water>partial.water||q.bp>partial.bp||
      q.relief!==q.combat)continue
    return {order:{campaign:q.id},partial,whole:q}
  }
}
