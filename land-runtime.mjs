// Same pinned Land Game module as the browser, for local models and scripts.
import {readFile} from 'node:fs/promises'
import init,{Game as Native} from './land/src/pkg/cna_web.js'
import './sim-data.js'
import './air-game.js'
import './logistics-game.js'
import './convoy-game.js'
import './production-game.js'
import './works-game.js'
import './raids-game.js'
import './campaign.js'
import './land-orders.js'
import './land-batch.js'
await init({module_or_path:await readFile(new URL('./land/src/pkg/cna_web_bg.wasm',import.meta.url))})
const mapPart=async name=>JSON.parse(await readFile(new URL('./vendor/cna/data/map/'+name+'.json',import.meta.url),'utf8'))[name]
export const Game=globalThis.SandCampaign.bind(Native,{hexes:await mapPart('hexes'),edges:await mapPart('hexsides'),places:await mapPart('places')})
export const {LandOrders,LandBatch}=globalThis
export function brief(game){
  return {...LandOrders.brief(game),ply:game.logSize()+(game.ply||0)}
}
export function apply(game,batch){
  const orders=LandBatch.validate(game,batch)
  const side=JSON.parse(game.view()).to_act
  const events=[]
  for(const item of orders){
    const r=JSON.parse(game.apply(side,JSON.stringify(item.order)))
    if(!r.ok)throw Error(r.illegal?.reason||'Invalid response from game.')
    events.push(...r.ok)
  }
  return events
}
