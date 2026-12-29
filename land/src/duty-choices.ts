import { phaseExits } from "./assault-orders";
import { pendingPlacement } from "./local-command";
import type {View,Order} from "./types";
import {sideName} from "./clock";

export type DutyChoice = {label:string;order:Order};

// Use the existing order vocabulary and phase exit rules. Offer a shortcut
// only when the engine confirms it on the same position. Keep spending,
// combat, sealed answers and active drafts in their dedicated controls.
export function dutyChoices(view:View, preview:(order:Order)=>string):DutyChoice[] {
  if(!view.to_act || view.over || view.support || view.pending || view.paused ||
    view.rommel_return_options?.length || pendingPlacement(view)) return [];
  const candidates:DutyChoice[]=[]
  if(view.clock.phase==='initiative-declaration'){
    for(const side of ['axis','cw'] as const)
      candidates.push({label:sideName(side)+' moves first',order:{'declare-initiative':{player_a:side}}})
  }else if(view.clock.phase==='movement-combat'){
    const exits=phaseExits(view)
    if(view.clock.segment==='close-assault' && exits.pass && !view.anti_armour_releases?.length)
      candidates.push({label:exits.label,order:'pass'})
    if(view.clock.segment==='reserve-release' && exits.end && exits.pass &&
        !Object.values(view.pieces).some(p=>p.side===view.to_act && p.reserve)){
      candidates.push({label:'Move again',order:'end-segment'},
        {label:'Finish movement and combat',order:'pass'})
    }
  }
  return candidates.filter(({order})=>{
    const result=JSON.parse(preview(order))
    if(!Array.isArray(result.ok)||result.hidden||result.illegal)return false
    if(view.clock.segment==='close-assault')
      return result.ok.length===1&&result.ok[0]?.['phase-started']?.clock?.segment==='reserve-release'
    return true
  })
}
