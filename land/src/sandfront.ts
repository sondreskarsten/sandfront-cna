import type { Game } from './pkg/cna_web.js'
import type { Order, View, Piece, Phase, Segment, TheatreOrder } from './types'
import { pendingGuide } from './pending'
import { glyphFor } from './counters'
import calendar from '../../vendor/cna/data/tables/calendar.json'

export type Controller = 'human'|'bot'|'model'
export type Seats = {axis:Controller,cw:Controller}
export interface Candidate { id:string; description:string; order:Order }
declare global {
  interface Window {
    landWasm?:string
    FieldArt: {plate:(type:string, id?:string)=>string}
    SimLibrary: {open:(query?:string)=>void}
    LandOrders: {candidates:(game:Game,v?:View)=>Candidate[],brief:(game:Game,v?:View)=>unknown,
      formationChanges:(v:View)=>{i:number,piece:string,to:string|null,next:Order|null,action:string}[],
      rebuildWarning:(v:View,order:TheatreOrder)=>string}
    LandBatch: {deploy:(game:Game)=>{save:string;count:number};validate:(game:Game,batch:unknown)=>Candidate[]}
  }
}
export const manual = (q='')=>window.SimLibrary.open(q)
export function classic(){
  location.hash='classic'
  location.reload()
}
export const plans:Record<string,[string,string,number,number,string,string]>={
  'grazianis-offensive':["Graziani’s Offensive","The Italian advance",1,6,"60.81","Push east from Libya or hold the frontier. Keep the road to your supply bases open as the fighting reaches Sollum and Sidi Barrani."],
  'italian-campaign':["The Italian Campaign","The Western Desert",1,20,"60.82","Lead the Italian advance into Egypt or gather the Commonwealth forces for a counteroffensive."],
  'rommels-arrival':["The Race for Tobruk","Rommel arrives",26,38,"61.8","Rebuild the Axis position in Cyrenaica or defend the approaches to Tobruk."],
  'operation-crusader':["Operation Crusader","Relief of Tobruk",57,65,"62.8","Break through the siege lines or keep the port isolated as the armoured formations converge."],
  'the-last-chance':["The Last Chance","El Alamein",102,102,"63.91","Fight three operations stages along the Alamein line. A compact test of movement, fire and assault."],
  'the-long-retreat':["The Long Retreat","El Alamein",102,110,"63.92","Fight west through the desert or preserve your forces during the withdrawal."],
  'campaign-game':["Full campaign","North Africa",1,111,"64.7","Command the full campaign from the Italian advance through the winter of 1942–43."],
  'short-campaign-game':["Short campaign","North Africa",26,111,"64.7","Begin with the arrival of the German forces and command the theatre into January 1943."],
  'desert-fox-campaign':["Desert Fox campaign","North Africa",26,111,"64.7","Start in March 1941 with the Desert Fox deployment and play to the campaign’s conclusion."]
}
export function period(t:number){
  const c=calendar.rows.find(x=>x.game_turn===t)
  if(!c)return 'Turn '+t
  return new Date(Date.UTC(c.year,c.month-1,1)).toLocaleDateString('en-GB',{month:'short',year:'numeric',timeZone:'UTC'})
}
export function plate(p:Piece){
  const glyph=glyphFor(p.kind,p.unit_type),cw=p.side==='cw'
  const id=glyph==='armour'?(cw?'B1':p.nation==='it'?'X3':'X1'):
    ['artillery','anti-tank','anti-air'].includes(glyph)?(cw?'B7':'X7'):
    ['supply','recce','hq','commander'].includes(glyph)?(cw?'B4':'X4'):(cw?'B5':'X5')
  return window.FieldArt.plate(['X3','X1','B1'].includes(id)?'armor':id.endsWith('7')?'guns':id.endsWith('4')?'motor':'infantry',id)
}
export function guide(v:View):[string,string,string]{
  if(v.support)return [v.support.title,v.support.hint,v.support.rule]
  if(v.pending)return pendingGuide(v.pending,v.clock.segment)
  if(v.combined&&v.clock.phase==='truck-convoy')return ['Transport complete','Review deliveries in the log. Assign guards or march prisoners if needed, then pass.','53.0']
  const c=v.clock
  // The native view omits unavailable offers. An explicit empty array in
  // combined play is the result of pricing the engine's nonempty list
  // against accessible stocks, including shared supplies (16.16).
  if(c.phase==='patrol' && v.to_act && !v.over && Array.isArray(v.patrol_options) && !v.patrol_options.length){
    const review='Select a stack to review other orders before finishing.'
    return v.combined
      ? ['No patrols available','No unit can draw the 2 fuel and 1 ammo needed per patrol point. '+review,'16.16']
      : ['No patrols available',review,'16.0']
  }
  const systems:Record<Phase|Segment,[string,string,string]>={
    'initiative-declaration':['Who moves first?','Decide the order of movement and combat for this stage.','7.11'],
    'weather':['Weather','Check the conditions before planning movement or using supplies.','29.0'],
    'arrival':['Reinforcements','Review arriving units and replacements for this stage.','20.0'],
    'organisation':['Organise forces','Select a stack on the map to reorganise it. Finish when your formations are ready.','19.0'],
    'reserve-designation':['Designate reserves','Select combat units or headquarters to hold for later movement. Finish to continue.','18.0'],
    'movement-combat':['Movement and combat','Review your formations before moving or committing to combat.','8.0'],
    'movement':['Move formations','Choose a stack and tick its units. Click a highlighted destination or Shift-click a route and press Enter.','8.0'],
    'breakdown':['Vehicle breakdowns','Check the log for vehicles that broke down during movement.','21.0'],
    'position-determination':['Gun positions','Review which guns can take forward positions.','12.1'],
    'retreat-before-assault':['Before the assault','Review the stacks that can pull back before combat.','13.2'],
    'force-assignment':['Commit forces','Review the units available for anti-armour fire and close assault.','14.12'],
    'anti-armour':['Anti-armour fire','Review fire against committed armour and check the log for losses.','14.0'],
    'reserve-release':['Continue movement?','Start another movement cycle with eligible units, or end movement and combat for your side.','18.2'],
    'barrage':['Barrage','Assign artillery fire against enemy positions.','12.0'],
    'close-assault':['Close assault',v.assaults_to_resolve?.length
      ? 'Choose a marked hex on the map or a target below to resolve that assault.'
      : v.anti_armour_releases?.length
        ? 'No attacks are pending. You can commit unused fire or finish this phase.'
        : 'All assaults are resolved. Check the field log before finishing.','15.0'],
    'truck-convoy':['Truck convoys','Move unattached transport and supply counters.','32.3'],
    'cw-fleet':['Mediterranean Fleet','Allocate ships to stations for this stage.','30.0'],
    'patrol':['Patrols','Choose a unit and a target, or finish patrols to continue.','16.0'],
    'repair':['Vehicle repair','Review damaged vehicles and towing orders.','22.0'],
    'rail':['Rail movement','Select a stack and its destination on the rail network.','8.7']
  }
  const key=c.segment||c.phase
  return systems[key]
}
