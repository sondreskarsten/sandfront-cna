// Offline review of a resolved phase only. Do not call this with the
// active player's view. Opposing pipeline data is private during play.
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
const map=JSON.parse(readFileSync(new URL('../../vendor/cna/data/map/hexes.json',import.meta.url)))
const settlement=new Map(map.hexes.map(h=>[h.id,h.settlement]))
const wet=new Set(['major-city','oasis','village','bir'])

// The engine already walked the eight-CP search when producing these
// events. Immediate returns are in rejoined, never in escapees.
export function reviewCamps(before,events){
  const alerts=[]
  for(const event of events){
    const e=event['prisoners-escaped']
    if(!e?.escapees)continue
    const {side,hex}=e
    const captor=side==='axis'?'cw':'axis'
    if(!settlement.has(hex)||wet.has(settlement.get(hex)))continue
    if(before.sandfront?.logistics?.[side]?.pipe?.[hex])continue
    alerts.push({hex,captor,held:before.prisoners?.[captor]?.[hex],escaping:e.escapees})
  }
  return alerts
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [save,log]=process.argv.slice(2)
  if(!save||!log)throw new Error('Supply the pre-order save and the resolved events JSON file')
  const read=file=>JSON.parse(readFileSync(file,'utf8'))
  const result=read(log)
  console.log(JSON.stringify(reviewCamps(read(save),result.ok??result),null,2))
}
