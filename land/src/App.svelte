<script lang="ts">
  import { sourceLabel, routeFuelText, missingFuelText, supplyFuelDue } from "./supply";
  import { clockLine, phaseReason, sideName } from "./clock";
  import Counters from "./Counters.svelte";
  import Camps from "./Camps.svelte";
  import { label, stacks, unknownName } from "./counters";
  import Curtain from "./Curtain.svelte";
  import { curtainAfter } from "./curtain";
  import EndDialog from "./EndDialog.svelte";
  import { type CampaignReadings, type Engine, LocalEngine, initEngine } from "./engine";
  import { formatEvents } from "./format";
  import GamePanel from "./GamePanel.svelte";
  import { withEvents, withIllegal, type LogEntry } from "./log";
  import LogPanel from "./LogPanel.svelte";
  import Map from "./Map.svelte";
  import SupportPanel from "./SupportPanel.svelte";
  import SupportMarks from "./SupportMarks.svelte";
  import Marks from "./Marks.svelte";
  import MovePanel from "./MovePanel.svelte";
  import { allOffMapCapable, allOnMap, defaultTicked, extendPath, toggle, toggleOffMap } from "./moves";
  import NextFormation from "./NextFormation.svelte";
  import { addStop, stopsOn, type RailStop } from "./rail";
  import OffMap from "./OffMap.svelte";
  import Pending from "./Pending.svelte";
  import { assignmentRisk } from "./sealed";
  import { retreatException } from "./pending";
  import PhaseControls from "./PhaseControls.svelte";
  import CloseAssault from "./CloseAssault.svelte";
  import Placements from "./Placements.svelte";
  import BuiltHexsides from "./BuiltHexsides.svelte";
  import Works from "./Works.svelte";
  import Harbours from "./Harbours.svelte";
  import Reachable from "./Reachable.svelte";
  import { describeSave, saveName } from "./saves";
  import { readAutosave, writeAutosave } from "./autosave";
  import SetupPanel from "./SetupPanel.svelte";
  import StartingStores from "./StartingStores.svelte";
  import Tripoli from "./Tripoli.svelte";
  import StartScreen from "./StartScreen.svelte";
  import { localCommand, rememberCommand, resumeCommand, emptyFieldOrder, pendingPlacement, suggestedLosses } from "./local-command";
  import { emptyRoster, type Roster } from "./local-command";
  import { duties, dutyFor, labels, recordOrder, recordDeployment, type Receipt, type Duty, type Origin } from "./role-journal";
  import RoleRoster from "./RoleRoster.svelte";
  import RoleDesk from "./RoleDesk.svelte";
  import { dutyChoices, type DutyChoice } from "./duty-choices";
  import DutyMark from "./DutyMark.svelte";
  import DutyTools from "./DutyTools.svelte";
  import DutySite from "./DutySite.svelte";
  import StaffLinks from "./StaffLinks.svelte";
  import {dutyActions, type DutyAction} from "./duty-actions";
  import { movementOpening, interruptedMarch, hasMarch, returnDestination, type MarchGoal } from "./mobile-formations";
  import { emptyReaction } from "./empty-reaction";
  import { quietAssaultEnd } from "./completed-assault";
  import Lobby from "./Lobby.svelte";
  import { type Account, SIGN_IN_URL, me } from "./lobby";
  import JoinScreen from "./JoinScreen.svelte";
  import { NetworkEngine } from "./network";
  import { RETURN_KEY, parseRoute } from "./route";
  import MarchPanel, { type March } from "./MarchPanel.svelte";
  import TowPanel, { type Tow, squadrons, towable } from "./TowPanel.svelte";
  import PatrolPanel from "./PatrolPanel.svelte";
  import FleetPanel from "./FleetPanel.svelte";
  import WithdrawalPanel from "./WithdrawalPanel.svelte";
  import FormationChanges from "./FormationChanges.svelte";
  import Ships from "./Ships.svelte";
  import { marchable } from "./prisoners";
  import LaneStrip from "./LaneStrip.svelte";
  import ConvoyMap from "./ConvoyMap.svelte";
  import { cargoMenu } from "./convoy-map";
  import type { TheatreOrder } from "./types";
  import LaneMarks from "./LaneMarks.svelte";
  import LaneReach from "./LaneReach.svelte";
  import StackPanel from "./StackPanel.svelte";
  import Toast from "./Toast.svelte";
  import type {Situation} from "./types"
  import { assignmentBrief } from "./assignment-brief"
  import { patrolLabel } from "./patrol-label"
  import { arrival, assaultNotice, assaultPin, moveCaption, moveNote, stackingNotice } from "./move-note"
  import FieldBook from "./FieldBook.svelte"
  import ReserveBrief from "./ReserveBrief.svelte"
  import TopBar from "./TopBar.svelte";
  import { SIZE, centre } from "./geom";
  import type { WorkItem, PreviewResult, HexId, Illegal, OffMapPlace, Order, Piece, PieceId, Purpose, Reach, FuelShortfall, RouteFuel, SealedOptions, Side, View } from "./types";

  import { manual,guide,plate,plans,type Seats,type Candidate } from "./sandfront";
  import { tick } from 'svelte'
  import sample from '../fixtures/graziani-victory.json'
  import { tour } from './tour'
  let chapter=$state(-1), turning=$state(false), saveWarning=$state('')
  const frames=new globalThis.Map<number,string>()
  async function study(i:number){
    if(i<0||i>=tour.length||turning)return
    turning=true
    try{
      const end=tour[i][0]
      const from=[...frames.keys()].filter(x=>x<end).sort((a,b)=>b-a)[0]||0
      const e=from?LocalEngine.load(frames.get(from)!):LocalEngine.recordedBattle(sample.scenario,sample.seed)
      const events:LogEntry[]=[]
      for(let j=from;j<end;j++){
        const {player,order}=sample.orders[j]
        const result=JSON.parse(e.game.apply(player,JSON.stringify(order)))
        if(!result.ok)throw Error('Walkthrough order '+(j+1)+' was refused.')
        if(j>=end-5)for(const text of formatEvents(result.ok,id=>id.split(':').at(-1)!.replaceAll('-',' '))){
          events.push({kind:'event',text})
        }
      }
      chapter=i
      frames.set(end,e.game.save())
      await start(e)
      log=events
      await tick()
      map?.goTo(tour[i][2])
    }catch(e){loadError=String(e);problem=String(e)}
    finally{turning=false}
  }
  function takeOver(){
    chapter=-1
    autosaveNow()
    message='Live command. New orders will be saved.'
    frames.clear()
  }
  let commandDialog:HTMLDialogElement;
  let ordersPanel=$state<HTMLDivElement>();
  let boardWidth=$state(0);
  let staff=$state({axis:false,cw:false});
  let autoLoss=$state({axis:false,cw:false});
  let findFormation = $state(false);
  let skipEmptyReactions = $state(true);
  let finishAssaults = $state(false);
  let planning = $state(false);
  let opening = false;
  let returnToMarch = false;
  let gestures = 0;
  function cancelOpening() { opening = false; returnToMarch = false; gestures++; }
  let seats:Seats=$state({axis:'human',cw:'human'});
  // This receipt belongs to a fresh solo start, never to the saved game.
  let deployedFor=$state<Side|null>(null);
  let privacy=$state(false), paused=$state(false), deploying=$state(false), busy=$state(false);
  let editing=$state(false), pace=$state(350), problem=$state(''), message=$state(''), input=$state(''), prompt=$state('');
  let version=0;
  const available=$state<{axis:string|null,cw:string|null}>({axis:null,cw:null});
  if(location.protocol.startsWith('http') && !location.hostname.endsWith('.github.io'))fetch('/api/status').then(r=>r.json()).then(x=>{
    available.axis=x.axis;available.cw=x.allies;
  }).catch(()=>{});
  function brief(){
    if(engine instanceof LocalEngine && view && !view.over){
      const game=engine.game as typeof engine.game & {ply?:number}
      const compact={...window.LandOrders.brief(game,view) as object,ply:game.logSize()+(game.ply||0)}
      return 'Command the active side in Sandfront. Choose an exact key from legal. Reply with JSON {"ids":["key"]}.\n'+JSON.stringify(compact)
    }
    return ''
  }
  // The commander ranks options using the current position. Its first
  // recommendation may be a specific shipment or an intentional finish.
  const staffOrder=$derived.by(()=>{
    const phase=view?.support
    if(!phase)return
    if(engine instanceof LocalEngine && view){
      const order=window.LandOrders.candidates(engine.game,view)[0]?.order
      if(order && typeof order==='object' && 'campaign' in order)
        return phase.commands.find(c=>c.id===order.campaign)
    }
    return phase.commands.find(c=>(c.priority??0)>0)
  })
  let pendingPanel:Pending|undefined = $state()
  let editingAssignments=$state(false)
  let advice=$state.raw<Candidate[]|null>(null)
  function orderCaption(position:View,option:Candidate){
    const {order,description}=option
    if(typeof order==="object"){
      const fleet="station" in order?order.station:"transfer" in order?order.transfer:"embark" in order?order.embark:null
      if(fleet){
        const ship=position.pieces[fleet.ship]
        if(ship?.kind==="ship" && ship.side===position.to_act)return description.replace(fleet.ship,label(ship).long)
      }
    }
    return moveCaption(position,order,patrolLabel(position,order,description))
  }
  function suggest(){
    if(advice){advice=null;return}
    if(!(engine instanceof LocalEngine)||!view||view.over||busy||deploying)return
    try{
      const options=window.LandOrders.candidates(engine.game,view)
      // The organisation panel already has a visible Finish button.
      advice=(view.clock.phase==="organisation" && !view.pending && options.some(c=>c.id.startsWith("rejoin-"))
        ? options.filter(c=>c.id!=="pass") : options).slice(0,12)
    }catch(e){fail(e)}
  }
  let roster=$state.raw<Roster>(emptyRoster())
  let journal=$state.raw<Receipt[]>([])
  type Reader="staff"|"field"|"forces"
  let reading=$state<Reader|null>(null)
  let pinned=$state(false)
  let folded=$state(false)
  let readerKey=$state(0)
  function clearReader(){
    reading=null
    pinned=false
    folded=false
    initialDuty=reportDuty=undefined
    reportTab="ground"
  }
  function changeReader(next:Reader){
    if(!canRead||busy)return
    if(next==="staff")openDesk()
    else if(next==="field")fieldReport()
    else reading=next
  }
  function toggleReader(){
    if(folded){folded=false;return}
    if(pinned){clearReader();return}
    if(!canRead||busy)return
    pinned=true
    openDesk()
  }
  function showBoxes(){
    if(!availableDesk||view?.support)return
    const tray=targetOf("off-map")
    if(!tray)return
    const group=tray.closest('details')
    if(group)group.open=true
    tray.tabIndex=-1
    tray.focus({preventScroll:true})
    tray.scrollIntoView({block:'start'})
  }
  let dispatch=$state<{showOption:(id:string)=>Promise<void>}>()
  let reportTab=$state<keyof Situation["pages"]>("ground")
  let initialDuty=$state<Duty>()
  let reportDuty=$state<Duty>()
  let marked=$state.raw<{position:View; hex:string; duty:Duty} | null>(null)
  let routes=$state.raw<Partial<Record<Duty,DutyAction[]>>>({})
  const targetOf=(name:string)=>ordersPanel?.querySelector<HTMLElement>('[data-testid="'+name+'"]')
  // A scenario may omit a panel, or use a specialist control for the current window.
  // Resolve the list after Svelte has mounted the controls for this selection.
  $effect(()=>{
    const position=view, panel=ordersPanel
    if(!position || !panel || !availableDesk || preparing){routes={};return}
    // Sealed choices arrive after the first render, even without a map click.
    const selected=hex, pieces=ticked, bookingStep=cargoStep, options=sealed
    let live=true
    void tick().then(()=>{
      if(!live || selected!==hex || pieces!==ticked || options!==sealed || position!==view || !availableDesk)return
      const result:Partial<Record<Duty,DutyAction[]>>={}
      for(const d of duties){
        const links=dutyActions(position,d).filter(a=>{
          const el=targetOf(a.target)
          return el && !el.closest('[hidden],[inert]') && !(el instanceof HTMLButtonElement && el.disabled)
        })
        if(bookingStep && d===duty && shipping)links.unshift({target:'cargo-guide',label:'Review cargo on map'})
        result[d]=links
      }
      routes=result
    })
    return ()=>{live=false}
  })
  // No snapshots of the acting army. Consult the same position as the order panel.
  const drafting=$derived.by(()=>!!(custom.length||railStops.length||stopping||march||tow||flying||assault||shipPick||workItem||preparing))
  const choices=$derived.by(():DutyChoice[]=>{
    if(reading!=='staff'||!availableDesk||!view?.to_act||!(engine instanceof LocalEngine)||drafting||paused||automatic)return []
    const game=engine.game,side=view.to_act
    return dutyChoices(view,o=>game.preview(side,JSON.stringify(o)))
  })
  function openDesk(role?:Duty,focus?:string){
    if(!canRead||busy)return
    folded=false
    initialDuty=role
    staffHex=focus??(site?.duty===role?site?.hex:undefined)??hex
    readerKey++
    reading="staff"
  }
  function inspectDuty(role:Duty){
    reportTab=role==='air'?'air':role==='logistics'?'supplies':role==='rear'?'works':'ground'
    fieldReport(true,role)
  }
  function readStaff(page:keyof Situation["pages"],role:Duty){
    reportTab=page
    fieldReport(true,role)
  }
  function staffLocation(h:string,other?:Duty){
    // A report may be consulted while a march or target is being prepared.
    // Move the camera without clearing that draft or submitting a map order.
    if(!canRead || !view || busy)return
    try {
      locating=true
      if(map?.goTo(h) && (other||duty)){
        marked={position:view,hex:h,duty:other??duty!}
        if(purpose==="move" && !drafting && !planning)hex=h
      }
    } finally {locating=false}
  }
  async function returnToSelection(){
    const origin=from, member=ticked[0], position=view
    if(!origin || !member || !canRead || busy)return
    staffLocation(origin)
    marked=null
    await tick()
    if(view===position && ticked[0]===member && from===origin && canRead)
      document.dispatchEvent(new CustomEvent("sf3-locate-member",{detail:{hex:origin,id:member}}))
  }
  async function jumpDuty(action:DutyAction,role:Duty){
    const position=view
    await tick()
    if(!position || view!==position || !availableDesk || !routes[role]?.includes(action))return
    if(action.target==='cargo-guide' && shipping && cargoStep){shipping.focusChoice();return}
    if(action.option && dispatch && position.support?.commands.some(c=>c.id===action.option)){
      await dispatch.showOption(action.option)
      return
    }
    let node=targetOf(action.target)
    if(!node || node.closest('[inert],[hidden]')){await reviewDuty(role);return}
    for(let parent=node.parentElement; parent && parent!==ordersPanel;parent=parent.parentElement)
      if(parent instanceof HTMLDetailsElement)parent.open=true
    if(node instanceof HTMLDetailsElement){node.open=true;node=node.querySelector('summary')??node}
    // A navigation shortcut never clicks the control it locates.
    if(!node.matches('button,summary,input,select,textarea,a[href]'))node.tabIndex=-1
    node.focus({preventScroll:true})
    node.scrollIntoView({block:node.offsetHeight>(ordersPanel?.clientHeight??0)?'start':'center'})
  }
  async function reviewDuty(secondary?:Duty){
    const position=view
    await tick()
    if(!availableDesk || !position || position!==view)return
    if(secondary==='chief' && !position.support && position.raids?.length){
      const raids=ordersPanel?.querySelector<HTMLDetailsElement>('[data-testid="raids"]')
      if(raids){
        raids.open=true
        raids.querySelector('summary')?.focus({preventScroll:true})
        raids.scrollIntoView({block:'start'})
        return
      }
    }
    if(secondary && position.support){
      const option=position.support.commands.find(o=>o.id!=='back' && dutyFor(position,{campaign:o.id})===secondary)
      if(option && dispatch){
        await dispatch.showOption(option.id)
        return
      }
    }
    if(cargoStep && shipping){shipping.focusChoice();return}
    const target=position.support?'support':position.pending?'set-up' in position.pending?'setup':'pending':
      position.clock.segment==='close-assault'&&position.assaults_to_resolve?.length?'assault-panel':'phase-controls'
    const node=ordersPanel?.querySelector<HTMLElement>('[data-testid="'+target+'"]') ??
      ordersPanel?.querySelector<HTMLElement>('.sf-guide')
    if(node){node.tabIndex=-1;node.focus({preventScroll:true});node.scrollIntoView({block:'nearest'})}
  }
  async function assignRoles(){
    commanders()
    await tick()
    const entry=commandDialog?.querySelector<HTMLDetailsElement>('[data-testid="role-roster"]')
    if(entry){entry.open=true;entry.scrollIntoView({block:'nearest'});entry.querySelector('input')?.focus()}
  }
  function fieldReport(fromDesk: boolean|Event=false,role?:Duty){
    if(!staffReport||busy)return
    reportDuty=role
    folded=false
    if(fromDesk!==true)reportTab="ground"
    readerKey++
    reading="field"
  }
  function fieldLocation(h:string){
    if(pinned || reportDuty || drafting || planning || (canRead && ticked.length)){staffLocation(h,reportDuty);return}
    if(view?.support)hex=h;else select(h)
    map?.goTo(h)
  }
  function commanders(){
    if(curtain||planning)return
    if(chapter>=0)return
    clearReader()
    marked=null
    paused=true;editing=true;version++;busy=false;input='';prompt='';problem='';advice=null;
    commandDialog.showModal();
  }
  function resume(){
    editing=false;paused=false;problem='';commandDialog.close()
    autosaveNow()
  }
  function takeSeat(){
    if(!watching || !paused || busy || !view?.to_act)return
    const side=view.to_act
    version++
    seats[side]='human'
    deployedFor=null
    staff[side]=false
    autoLoss[side]=false
    paused=false
    message='';problem='';advice=null;hex=null
    autosaveNow()
  }
  function fail(cause:unknown){
    problem=cause instanceof Error?cause.message:String(cause)
    paused=true;busy=false
  }
  async function runIDs(batch:unknown){
    if(!(engine instanceof LocalEngine))return
    const list=window.LandBatch.validate(engine.game,batch);
    for(const candidate of list)if(!(await send(candidate.order,undefined,"Pasted")))throw Error('Order rejected. Read the field log.')
    input='';prompt='';problem='';commandDialog.close()
  }
  async function issueCampaign(id:string, current?:()=>boolean){
    const done=await send({campaign:id},current)
    if(done && id.startsWith('sector.') && view?.support?.target){map?.goTo(view.support.target);hex=null}
    return done
  }
  async function step(){
    if(busy||!(engine instanceof LocalEngine)||!view?.to_act||view.over||deploying)return
    const current=engine.game; const who=view.to_act;const seat=seats[who];
    const token=++version;
    busy=true;problem=''
    try{
      let pick:Candidate|undefined
      if(assaultEnd){
        const session=engine, position=view
        const live=()=>token===version && engine===session && session.game===current && view===position &&
          finishAssaults && !curtain && !editing && !deploying && !planning && chapter<0 && !paused && !privacy
        const valid=()=>live() && quietAssaultEnd(session,position,{seats,staff,paused,privacy,finishAssaults},live)==="pass"
        if(!await queueOrder("pass",valid,sideName(who)+" staff closed completed assaults.") && live())
          throw Error("Review the assault orders before continuing.")
        return
      }
      if(reactionAnswer){
        const session=engine, position=view
        const live=()=>token===version && engine===session && session.game===current && view===position &&
          skipEmptyReactions && !curtain && !editing && !deploying && chapter<0 &&
          seats[who]==="human" && seats[who==="axis"?"cw":"axis"]==="bot"
        if(!await queueOrder("pass",()=>live() && emptyReaction(session,position,seats,live)==="pass",
          sideName(who)+" had no legal reaction move.")){
          if(live())throw Error("Review the reaction before continuing.")
        }
        return
      }
      if(lossAnswer){
        const position=view;
        const checked=await engine.preview(who, {"take-losses":{losses:lossAnswer}})
        if(token!==version||position!==view)return
        if("illegal" in checked)throw Error("Review these losses. The suggested allocation needs a decision.")
        // The same answer as the manual default, including held combat dice.
        if(!await queueOrder("pass",()=>token===version && position===view,
          sideName(who)+" staff assigned combat losses."))throw Error("Review the loss allocation.")
        return
      }
      if(emptyAnswer)pick={id:"empty",order:emptyAnswer,description:"No eligible units"}
      else if(seat==='model'&&!delegated){
        const r=await fetch('/api/land',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({save:current.save()})})
        const reply=await r.json()
        if(token!==version||current!==(engine as LocalEngine).game)return
        if(!r.ok)throw Error(reply.error||'Model unavailable.')
        const approved=window.LandBatch.validate(current,reply)
        if(approved.length>1&&!paused){
          for(const order of approved){
            if(token!==version||current!==(engine as LocalEngine).game)return
            if(!await queueOrder(order.order,()=>token===version,undefined,"LLM"))throw Error('Batch interrupted. Review the field log.')
          }
          if(who===view?.to_act)message=approved.length+' orders carried out.'
          return
        }
        pick=approved[0]
      }else pick=window.LandOrders.candidates(current,view)[0]
      if(!pick)throw Error('No automatic choice found. Check your commander settings.')
      if(!await queueOrder(pick.order,()=>token===version,undefined,emptyAnswer||delegated?"Staff":seat==="bot"?"Computer":"LLM"))throw Error('Automatic order declined. Review the field log.')
      if(who===view?.to_act&&automatic)message=pick.description
    }catch(e){if(token===version)fail(e)}
    finally{if(token===version)busy=false}
  }
  $effect(()=>{
    if(!view || !automatic||busy||paused||deploying||editing||curtain||view.over)return;
    const timeout=setTimeout(()=>step(),pace)
    return ()=>clearTimeout(timeout)
  })
  async function deploy(){
    if(!(engine instanceof LocalEngine)||!view?.pending||!('set-up' in view.pending)||deploying)return
    await deployFrom(engine, false)
  }
  async function deployFrom(source:LocalEngine, fresh:boolean){
    deploying=true;problem='';curtain=null
    try{
      await new Promise<void>(resolve=>setTimeout(resolve,60))
      const result=window.LandBatch.deploy(source.game)
      const loaded=LocalEngine.load(result.save)
      await start(loaded,false,true)
      // start disposes the running game. A fresh source never ran.
      if(fresh) source.game.free()
      message='Deployed '+result.count+' set-up orders. Both forces ready.'
      return true
    }catch(e){
      // A refused placement must still be reviewable on the original board.
      if(fresh) await start(source)
      fail(e)
    }
    finally{deploying=false}
  }
  function configure(config: ReturnType<typeof localCommand>) {
    roster=config.roster??emptyRoster()
    journal=config.journal??[]
    seats=config.seats
    staff=config.staff
    autoLoss=config.autoLoss
    findFormation=config.findFormation
    skipEmptyReactions=config.skipEmptyReactions
    finishAssaults=config.finishAssaults
    paused=config.paused
    privacy=config.privacy
    pace=config.pace
  }
  async function begin(scenario:string,seed:number,auto:boolean,combined:boolean,navalRail:boolean,side?:Side,readings?:CampaignReadings,attachedTrucks=false){
    if(deploying)return
    try{
      const e=LocalEngine.newGame(scenario,seed,combined,navalRail,readings,!auto && attachedTrucks)
      configure(localCommand(side,combined))
      // Do not mount, render and autosave a manual setup tray behind the
      // deployment screen. The first visible board is the deployed game.
      if(!auto)await start(e)
      else if(await deployFrom(e,true) && side) deployedFor=side
    }catch(e){loadError=String(e)}
  }
  let engine: Engine | undefined = $state();
  // Engine views are whole snapshots. An accepted order replaces this
  // reference, never individual pieces in the previous snapshot.
  let view: View | undefined = $state.raw();
  // Count the actual map width, excluding the orders column.
  const visibleLanes=$derived(view?.lanes?.length && (view.support?.key==='convoys' ||
    view.lanes.some(r=>r.sailing?.length||r.planned?.length||r.searched||r.cover||r.attacked))
    ? view.lanes : undefined);
  let hex: string | null = $state(null);
  // A cross-role referral can override the location until the next map selection.
  let staffHex = $derived<HexId | null>(hex);
  /** The convoy lane whose air distances are shown (56.18). */
  let lane: number | null = $state(null);
  const distances = $derived(view?.support?.key === "convoys" && view.to_act && engine instanceof LocalEngine ? engine.game.reaches?.(view.to_act) ?? [] : []);
  const laneShown = $derived(distances.find(r => r.lane === lane));
  let error: string | null = $state(null);
  /** The wasm is in; without a game yet the start screen shows. */
  let loaded = $state(false);
  /** The signed-in account for "Play online", or null when signed out or there is no lobby server. */
  let account: Account | null = $state(null);
  /** The lobby shows in place of the start screen. */
  let inLobby = $state(location.pathname.startsWith("/lobby"));
  /** The page asked for: a game online, an invite, or the start screen. */
  const route = parseRoute(location.pathname, location.search);
  /** Whether `me()` has answered, so the invite page knows if a sign-in is needed. */
  let known = $state(false);
  if(location.pathname.startsWith('/game/'))me().then(
    (a) => {
      account = a;
      known = true;
      // Back from a sign-in an invite or a game page asked for: go back to it.
      let back: string | null = null;
      try {
        back = sessionStorage.getItem(RETURN_KEY);
        sessionStorage.removeItem(RETURN_KEY);
      } catch {
        back = null;
      }
      if (a && back && route.page === "start" && /^\/(join|game)\//.test(back)) location.replace(back);
    },
    () => {
      account = null;
      known = true;
    },
  );
  /** Sign-in lands on `/`: this page is where it should come back to. */
  function rememberPage() {
    try {
      sessionStorage.setItem(RETURN_KEY, location.pathname + location.search);
    } catch {
      // Without storage the player comes back to the start screen.
    }
  }
  /** The online game on the page, if it is one: no curtain, no autosave, the log from its stream. */
  const online = $derived(engine instanceof NetworkEngine ? engine : null);
  /** Whether this screen may send orders now: always at hot-seat, on its own move online. */
  const myTurn = $derived(!online || (!!view && view.to_act === online.side));
  /** The online game's "Your move" / "Waiting for …" line. */
  let turnText: string | null = $state(null);
  /** Why the online game could not be opened. */
  let onlineError: string | null = $state(null);
  /** The autosave's clock line on the start screen, or null when there is none. */
  let autosave: string | null = $state(null);
  let savePending = $state(false);
  let saveSequence = 0;
  /** The engine's refusal of the last file given to Load, until the next Load. */
  let loadError: string | null = $state(null);
  /** The tray piece picked to place; UI-only state (spec, *State sync*). */
  let picked: PieceId | null = $state(null);
  /** Pieces placed in this sitting of the set-up, which may be taken back (59.2). */
  let placedNow: PieceId[] = $state([]);
  /** The engine's last refusal, until the toast goes or the next order. */
  let illegal: string | null = $state(null);
  /** Counts refusals so a repeat of the same text is still a new toast. */
  let refusals = $state(0);
  /** The log panel: event lines under clock headers, refusals in red. */
  let log: LogEntry[] = $state.raw([]);
  /** The side the curtain is down for, until they click it away. */
  let curtain: Side | null = $state(null);
  /** The pieces an order moves: the stack panel's ticks (spec, *Moving*). UI-only state. */
  let ticked: PieceId[] = $state([]);
  let arrived = $state.raw<{group: PieceId[]; to: HexId} | null>(null);
  const emptyAnswer = $derived.by(() => {
    if (!(engine instanceof LocalEngine) || !view?.pending ||
        !view.to_act || seats[view.to_act] !== "human" || chapter >= 0 || view.support ||
        !(staff[view.to_act] || seats[view.to_act === "cw" ? "axis" : "cw"] === "bot")) return null;
    return emptyFieldOrder(view, sealed?.ok ?? null);
  });
  // Starting a tow or moving a workshop changes its destination.
  // These legal map orders may be absent from the staff shortlist.
  const maintenance = $derived(view?.clock.phase === "repair" && !view.pending && !view.support &&
    !pendingPlacement(view) && !view.tripoli_tows?.some(t => t.stage === 0) && !squadrons(view).length && !towable(view).length);
  const delegated = $derived(!!view?.to_act && seats[view.to_act] !== "bot" && staff[view.to_act] && (!!view.support || maintenance));
  const defaultLosses = $derived(engine instanceof LocalEngine && !!view?.to_act && chapter < 0 &&
    seats[view.to_act] === "human" && autoLoss[view.to_act]);
  const lossAnswer = $derived(defaultLosses && view ? suggestedLosses(view) : null);
  let marchGoal = $state.raw<MarchGoal | null>(null);
  $effect(() => { if (privacy) marchGoal = null; });
  let interrupted = $state.raw<ReturnType<typeof interruptedMarch>>(null);
  $effect(() => {
    const e = engine, v = view;
    interrupted = null;
    if (!(e instanceof LocalEngine) || !v?.to_act || !v.paused || chapter >= 0 || curtain ||
        seats[v.to_act] !== 'human') return;
    const stop = interruptedMarch(v);
    if (!stop) return;
    let active = true;
    const current = () => active && view === v && engine === e;
    void hasMarch(e, v, stop, current).then(legal => {
      if (!legal || !current()) return;
      interrupted = stop;
      if (!returnToMarch || privacy || paused || editing || planning || curtain ||
          !findFormation || pendingPlacement(v) || document.querySelector("dialog[open]")) return;
      cancelOpening();
      void locateFormation(stop.hex, stop.leads[0], stop.leads);
    }).catch(() => { /* Keep ordinary selection available if route validation failed. */ });
    return () => { active = false; };
  });
  const reactionAnswer = $derived(skipEmptyReactions && engine instanceof LocalEngine && view?.pending &&
    "reaction" in view.pending && !curtain && chapter < 0 ? emptyReaction(engine,view,seats) : null);
  // Select a lone responder once. The map can show its priced destinations
  // even when moving would require a hidden roll. Never send a move here.
  const shownReactions = new WeakSet<View>();
  $effect(() => {
    const v = view, e = engine, side = v?.to_act;
    if (!(e instanceof LocalEngine) || !v || !side || !v.pending || !("reaction" in v.pending) ||
        v.support || v.over || chapter >= 0 || !findFormation || privacy || reactionAnswer ||
        busy || curtain || editing || paused || planning || deploying || pendingPlacement(v) ||
        seats[side] !== "human" || seats[side === "axis" ? "cw" : "axis"] !== "bot" ||
        shownReactions.has(v)) return;
    shownReactions.add(v);
    const {eligible,side:owner} = v.pending.reaction;
    if (owner !== side || eligible.length !== 1 || ticked.length) return;
    const id = eligible[0], p = v.pieces[id], l = p?.location;
    if (!p || p.side !== side || p.hidden || !l || typeof l !== "object" || !("hex" in l)) return;
    let active = true;
    const gesture = gestures;
    void e.reachable(side,[id],"react").then(r => {
      if (!active || gesture !== gestures || v !== view || e !== engine || ticked.length ||
          document.querySelector("dialog[open]") || !("ok" in r) ||
          !r.ok.some(route=>route.hex!==l.hex && route.path.length)) return;
      void locateFormation(l.hex,id);
    }).catch(()=>{ /* The player can still choose the unit in the panel. */ });
    return () => { active = false; };
  });
  // A paused handover can be resumed even though it cannot send a pass.
  // Check again with the live pause flag at dispatch.
  const canFinishAssaults=$derived(finishAssaults && engine instanceof LocalEngine && view?.clock.segment==="close-assault" &&
    !curtain && !editing && !deploying && !planning && chapter<0 &&
    quietAssaultEnd(engine,view,{seats,staff,paused:false,privacy,finishAssaults}));
  const assaultEnd=$derived(!paused && canFinishAssaults);
  const automatic=$derived(!!view?.to_act&&(seats[view.to_act]!=='human'||delegated||!!emptyAnswer||!!lossAnswer||!!reactionAnswer||!!assaultEnd));
  // The port strip can act only on this exact offer. A location click
  // changes the camera without filtering the currently available orders.
  let shipping: ConvoyMap | undefined = $state();
  const booking = $derived.by(() => {
    const v = view, session = engine;
    if (!(session instanceof LocalEngine) || !v?.support || v.to_act !== "axis" ||
        !visibleLanes || boardWidth < 820 || !window.sandfrontOrders || watching ||
        planning || curtain || deploying || busy || (automatic&&!paused) || chapter >= 0) return;
    const menu = cargoMenu(v.support, visibleLanes);
    if (!menu) return;
    const current = () => view === v && session === engine && !watching && !curtain &&
      !planning && !deploying && !busy && (!automatic||paused) && chapter < 0;
    function locate(h: string) {
      if (!current()) return;
      locating = true;
      try { map?.goTo(h); } finally { locating = false; }
    }
    async function execute(order: TheatreOrder) {
      if (!current() || !v?.support?.commands.includes(order)) return;
      const returnTo = menu?.kind !== "split" ? menu?.turn : undefined;
      if (order.id.startsWith("lane-") && order.hex) locate(order.hex);
      if (!await issueCampaign(order.id, current)) return;
      await tick();
      if (engine === session && view?.to_act === v?.to_act && !editing && !curtain) {
        shipping?.focusChoice(returnTo, order.id.startsWith("load-") ? order.title : undefined);
      }
    }
    return {menu, execute, locate};
  });
  const cargoStep = $derived(booking && booking.menu.kind !== "split" ? booking.menu.kind : null);
  // Pausing a computer seat is for watching. A human may still intervene
  // in their own delegated support while paused.
  const watching=$derived(!online && chapter<0 && !view?.over && !!view?.to_act && seats[view.to_act]!=='human');
  const spectator=$derived(seats.axis!=='human' && seats.cw!=='human');
  const gunPlan=$derived(view?.support?.key==='air' && view.support.commands.some(c=>c.id==='aa.done'||c.id==='aa.missions'||c.id.startsWith('aa.site.')))
  const duty=$derived(view?.to_act?dutyFor(view):null)
  const canReport=$derived(!!view?.to_act && !online && !curtain && chapter<0 &&
    !editing && !deploying && !view.over && (!automatic||paused))
  const canRead=$derived(canReport && !!view?.to_act && seats[view.to_act]==="human" && engine instanceof LocalEngine)
  const availableDesk=$derived(canRead && !planning && !busy)
  const site=$derived(canRead && marked?.position===view ? marked:null)
  const staffReport=$derived.by(()=>{
    if(!canReport || !view?.field || !(engine instanceof LocalEngine))return null
    return engine.situation(view)
  })
  let preparing = $state(false);
  const initiativeHere=$derived(availableDesk && !preparing && !view?.support && !view?.pending &&
    view?.clock.phase==="initiative-declaration")
  const stageGuide=$derived(view ? guide(view) : null);
  // Keep shipping under Under way and the setup trays visible during deployment.
  const fieldOpening=$derived(!online && chapter<0 && !automatic && !!view?.to_act &&
    seats[view.to_act]==="human" && seats[view.to_act==="axis"?"cw":"axis"]==="bot" &&
    !view.pending && !view.support && !view.over &&
    (view.clock.phase==="initiative-declaration" || view.clock.phase==="organisation"));
  function reviewDecision() {
    const panel = ordersPanel?.querySelector<HTMLElement>('[data-testid="pending"],[data-testid="setup"]');
    if (!panel || panel.closest("[inert]")) return;
    panel.tabIndex = -1;
    panel.focus({ preventScroll: true });
    panel.scrollIntoView({ block: "start" });
  }
  const displayPiece=$derived(view && (picked||ticked[0]) ? view.pieces[picked||ticked[0]] : undefined);

  /** A supply unit armed to fly in phase C: the next hex clicked is where (32.37). */
  let flying: PieceId | null = $state(null);
  /** Prisoners armed to march (28.13): map clicks extend the path until it is sent. */
  let march: March | null = $state(null);
  // An armed march lapses when its hex can no longer march: phase H
  // ended, the other side is to act, or its points have gone.
  $effect(() => {
    if (march && (!view || !marchable(view).some((g) => g.hex === march!.from))) march = null;
  });
  /** Broken-down vehicles armed to tow (21.6x): map clicks extend the path until it is sent. */
  let tow: Tow | null = $state(null);
  // An armed tow lapses once its points can no longer be towed.
  $effect(() => {
    if (!tow) return;
    const there = tow.points === 0 || (view && towable(view).some((g) => g.hex === tow!.hex && g.weapon === tow!.weapon && g.destroyed === !!tow!.destroyed));
    const crew = !tow.squadron || (view && squadrons(view).some((q) => q.id === tow!.squadron && q.hex === tow!.hex));
    if (!view || !there || !crew) tow = null;
  });
  /** The assault toggle for the next move. */
  let assault = $state(false);
  /** The custom path shift-clicks build; Enter sends it. */
  let custom: HexId[] = $state([]);
  /** Phase J: the stops the ticked stack's rail run makes on its way (8.77, R-005), and whether the next click adds one. */
  let railStops: RailStop[] = $state([]);
  let stopping = $state(false);
  /** The hex under the pointer, for the path preview. */
  let hover: HexId | null = $state(null);
  /** The end-of-game dialog, closed to look at the map and reopened from a button. */
  let reportOpen = $state(true);

  // Re-read from the engine whenever the view is replaced: the engine is
  // not reactive, the view standing in for its version.
  // The engine's answers are async: each query below reruns when its
  // inputs change and keeps only the answer to its latest run, cleared
  // meanwhile, so no answer outlives the view or the ticks it was for.
  let placements: HexId[] = $state([]);
  $effect(() => {
    const e = engine, p = picked;
    placements = [];
    if (!view || !p || !e) return;
    const v = view;
    return answer(e.placements(p), async (sites) => {
      placements = sites;
      if (!sites.length) return;
      await tick();
      if (picked !== p || view !== v || curtain || deploying || (automatic && !paused)) return;
      const location = v.pieces[p]?.location;
      if (location && typeof location === "object" && "pending" in location) {
        const anchor = location.pending.within?.of;
        map?.revealPlacement(anchor && sites.includes(anchor) ? anchor : sites[Math.floor(sites.length / 2)]);
      }
    });
  });
  const pickedPiece = $derived(view && picked ? (view.pieces[picked] ?? null) : null);
  /** The set-up work armed in the set-up panel (59.12): a click places one. */
  let workItem: WorkItem | null = $state(null);
  const workHexes: HexId[] = $derived(!picked && workItem ? (view?.work_options?.[workItem] ?? []) : []);
  /** Unattached motorisation armed in the set-up panel (61.72): a click places `motorPoints` of them, or as many as the hex may take. */
  let motorArmed = $state(false);
  let storesPanel: StartingStores | undefined = $state();
  let motorPoints = $state(30);
  const motorQuotas = $derived(view?.pending && "set-up" in view.pending ? (view.motorisation_to_place?.[view.pending["set-up"].side] ?? []) : []);
  const motorHexes: HexId[] = $derived(!picked && motorArmed ? [...new Set(motorQuotas.flatMap((q) => q.hexes))] : []);

  /** Hands `q`'s answer to `take` unless the effect that asked has rerun or gone first (its cleanup, returned). */
  function answer<T>(q: Promise<T>, take: (r: T) => void): () => void {
    let live = true;
    q.then((r) => {
      if (live) take(r);
    }).catch((e: unknown) => {
      if (live) error = e instanceof Error ? e.message : String(e);
    });
    return () => {
      live = false;
    };
  }

  /** What a click on a reachable hex would send: a move in a movement segment or the truck convoy phase, a reaction while one is offered, a retreat while one is asked. */
  const purpose: Purpose | null = $derived.by(() => {
    if(view?.support)return null;
    if (!view || !view.to_act || !myTurn) return null;
    if (view.pending) {
      if ("reaction" in view.pending) return "react";
      if ("retreat-before-assault" in view.pending) return "retreat-before-assault";
      if ("forced-retreat" in view.pending) return "forced-retreat";
      return null;
    }
    // Phase H (abstract supply): supply units move alone, by the same order.
    if (view.clock.phase === "truck-convoy") return "move";
    // Phase J (abstract supply): Commonwealth supply units ride the railway.
    if (view.clock.phase === "rail") return "rail";
    return view.clock.phase === "movement-combat" && view.clock.segment === "movement" ? "move" : null;
  });
  /** The engine's options for the pending sealed step, for the side to act (spec, *Sealed options*). */
  let sealed: { ok: SealedOptions } | { ok: null; illegal: Illegal } | null = $state(null);
  $effect(() => {
    const e = engine;
    sealed = null;
    if (!e || !view || !view.to_act || !myTurn || !view.pending || !("sealed" in view.pending)) return;
    return answer(e.sealedOptions(view.to_act), (r) => (sealed = "ok" in r ? r : { ok: null, illegal: r.illegal }));
  });
  /** The engine's preview of Pass while a forced retreat is pending: what standing still costs (spec, *Interrupts*). */
  let passPreview: PreviewResult | null = $state(null);
  $effect(() => {
    const e = engine;
    passPreview = null;
    if (!e || !view || !view.to_act || !myTurn) return;
    // A retreat's standing cost belongs to the position. Opening the route
    // planner changes desk availability and must not revoke that same offer.
    const retreat = view.pending && "forced-retreat" in view.pending;
    if (!retreat && (view.pending || view.support || view.clock.segment !== "movement" || !availableDesk)) return;
    return answer(e.preview(view.to_act, "pass"), (r) => (passPreview = r));
  });
  /** The hexes the phasing player still has to assault: a click on one resolves it (spec, *Combat*). */
  const toAssault: HexId[] = $derived(view?.assaults_to_resolve ?? []);
  /** Phase L: the ticked patrol sources with their points, and the target clicked (16.x). */
  let patrolChosen: Record<PieceId, number> = $state({});
  let patrolPick: HexId | null = $state(null);
  /** The hexes every ticked source may patrol, as the engine offers them; marked, and a click picks one. */
  const patrolTargets: HexId[] = $derived.by(() => {
    const opts = (view?.patrol_options ?? []).filter((o) => o.piece in patrolChosen);
    if (opts.length === 0) return [];
    return opts[0].targets.filter((h) => opts.every((o) => o.targets.includes(h)));
  });
  const patrolTarget = $derived(patrolPick !== null && patrolTargets.includes(patrolPick) ? patrolPick : null);
  // Sources the engine no longer offers (sent, or phase L over) drop out.
  $effect(() => {
    const offered = new Set((view?.patrol_options ?? []).map((o) => o.piece));
    const kept = Object.fromEntries(Object.entries(patrolChosen).filter(([id]) => offered.has(id)));
    if (Object.keys(kept).length !== Object.keys(patrolChosen).length) patrolChosen = kept;
  });
  /** Phase E: the ship picked to station, and the hexes open to it, as the engine offers them (30.1x). */
  let shipPick: PieceId | null = $state(null);
  const stationHexes: HexId[] = $derived(shipPick !== null && view?.station_options?.ships.includes(shipPick) ? view.station_options.hexes : []);
  // A ship the engine no longer offers (phase E over) drops out.
  $effect(() => {
    if (shipPick !== null && !view?.station_options?.ships.includes(shipPick)) shipPick = null;
  });
  const wrecked: HexId[] = $derived(Object.keys(view?.broken_down ?? {}));
  let map: Map | undefined = $state();
  // A forced retreat is the ordered stack's, nobody else's: it stands
  // ticked and the map comes to it. The player may untick part of it, which
  // then waits for a path of its own (9.35).
  let ordered = "";
  $effect(() => {
    if (!view?.pending || !("forced-retreat" in view.pending)) { ordered = ""; return; }
    const pieces = view.pending["forced-retreat"].pieces.filter((id) => {
      const l = view!.pieces[id]?.location;
      return typeof l === "object" && "hex" in l;
    });
    if (ordered !== pieces.join(",") || ticked.length === 0 || ticked.some((id) => !pieces.includes(id))) {
      ordered = pieces.join(",");
      ticked = pieces;
      const l = pieces.length > 0 ? view.pieces[pieces[0]].location : null;
      if (l && typeof l === "object" && "hex" in l) map?.goTo(l.hex);
    }
  });
  /** Whether the ticked stack stands on a hex (the overlay applies) or could go off-map (8.8x). */
  const onMap = $derived(view ? allOnMap(view, ticked) : false);
  const offMap = $derived(view ? allOffMapCapable(view, ticked) : false);
  /** The engine's answer for the ticked stack: the hexes, or why it cannot move. */
  let reach: { ok: Reach[]; illegal: null; fuel_shortfall?: FuelShortfall } | { ok: []; illegal: Illegal } = $state({ ok: [], illegal: null });
  let lookingForRoutes=$state(false)
  $effect(() => {
    const e = engine, p = purpose, t = ticked;
    lookingForRoutes=false
    reach = { ok: [], illegal: null };
    if (!e || !view || !view.to_act || !p || !onMap) return;
    lookingForRoutes=true
    return answer(e.reachable(view.to_act, t, p), (r) => {
      lookingForRoutes=false
      reach = "ok" in r ? { ok: r.ok, illegal: null, fuel_shortfall: r.fuel_shortfall } : { ok: [], illegal: r.illegal }
    });
  });
  const reaches = $derived(reach.ok);
  const lastDestination = $derived(interrupted && view && marchGoal && !privacy && !curtain &&
    !drafting && !watching && !editing && !planning && !busy && window.sandfrontOrders &&
    engine instanceof LocalEngine && purpose === "move"
      ? returnDestination(view,marchGoal,ticked,reaches) : null);
  const retreatDetour = $derived.by(() => {
    if (!view?.pending || !("forced-retreat" in view.pending) || watching || automatic) return;
    const order = view.pending["forced-retreat"];
    if (order.overrun || order.reason !== "assault-result" || order.pieces.length < 2 ||
        ticked.length !== order.pieces.length || !reaches.length) return;
    const full = reaches.filter(r=>!r.short);
    if (!full.length) return;
    const shortest = Math.min(...full.map(r=>r.path.length));
    if (shortest > order.hexes) return shortest;
  });
  const fuelGap = $derived(!reach.illegal && reach.fuel_shortfall ? missingFuelText(reach.fuel_shortfall) : undefined);
  /** Who could pay the ticked stack's fuel (32.17), and the player's pick; none picked lets the engine take the nearest. */
  let fuelSources: PieceId[] = $state([]);
  $effect(() => {
    const e = engine, t = ticked;
    // A payer belongs to the current move. Another supply unit at the
    // same hex may have the same donors but should start on automatic.
    fuelPick = null;
    fuelSources = [];
    if (!e || !view?.to_act || purpose !== "move" || !onMap || reaches.length === 0) return;
    return answer(e.fuelSources(view.to_act, t), (r) => (fuelSources = r));
  });
  /** A lone ticked raider that may raid Rommel now: the engine's preview of the raid does not refuse it (27.6x). */
  let raid: PieceId | null = $state(null);
  $effect(() => {
    const e = engine, t = ticked;
    raid = null;
    if (!e || !view?.to_act || purpose !== "move" || t.length !== 1 || view.pieces[t[0]]?.kind !== "raider") return;
    const piece = t[0];
    return answer(e.preview(view.to_act, { "raid-rommel": { piece } }), (r) => (raid = "illegal" in r ? null : piece));
  });
  /** Enemy supply units a lone ticked raider may raid as dumps now: the engine's preview does not refuse them (27.55, R-149). */
  let dumps: { target: PieceId; hex: HexId }[] = $state([]);
  $effect(() => {
    const e = engine, t = ticked, v = view;
    dumps = [];
    if (!e || !v?.to_act || purpose !== "move" || t.length !== 1 || v.pieces[t[0]]?.kind !== "raider") return;
    const piece = t[0], side = v.to_act;
    const hexOf = (p: Piece | undefined) => (p && typeof p.location === "object" && "hex" in p.location ? p.location.hex : null);
    const at = hexOf(v.pieces[piece]);
    if (!at) return;
    const [ax, ay] = centre(at);
    const near = Object.values(v.pieces).flatMap((p) => {
      const h = hexOf(p);
      if (!h || p.side === side || (p.kind !== "supply-unit" && p.kind !== "dummy-supply-unit")) return [];
      const [x, y] = centre(h);
      return Math.hypot(x - ax, y - ay) < 2 * SIZE ? [{ target: p.id, hex: h }] : [];
    });
    if (near.length === 0) return;
    return answer(
      Promise.all(near.map((d) => e.preview(side, { "raid-dump": { piece, target: d.target } }))),
      (rs) => (dumps = near.filter((_, i) => !("illegal" in rs[i]))),
    );
  });
  let fuelPick: PieceId | null = $state(null);
  const fuelFrom = $derived(fuelPick && fuelSources.includes(fuelPick) ? fuelPick : null);
  const occupied = $derived(new Set(view ? stacks(view).keys() : []));
  /** The hexes the ZOC declaration asks about, outlined on the map. */
  const asked: HexId[] = $derived(view?.pending && "declare-zoc" in view.pending ? view.pending["declare-zoc"].hexes : []);
  /** Where the ticked stack stands, for drawing paths from it. */
  const from: HexId | null = $derived.by(() => {
    const p = view && ticked.length > 0 ? view.pieces[ticked[0]] : null;
    return p && typeof p.location === "object" && "hex" in p.location ? p.location.hex : null;
  });

  /**
   * Every order goes to the engine as the side it is waiting on; the UI
   * never picks one. On `ok` the events go to the log and the view is
   * replaced whole; on `illegal` nothing changes but the toast and a red
   * log line. Orders go one at a time. A pending click belongs to the
   * game and commander that issued it, even with the board uncovered.
   */
  async function send(order: Order, current?: () => boolean, origin:Origin="Human"): Promise<boolean> {
    const session = engine;
    const accepted = await queueOrder(order, () => !watching && (current ? current() : !planning),undefined,origin);
    // Staff and computer orders use the queue directly. Leave the receipt
    // in place until the human has given a successful order.
    if (accepted && session === engine) {
      deployedFor = null;
      const receipt=arrived;
      if (receipt) {
        await tick()
        if (receipt===arrived && ticked===receipt.group && !curtain && !watching && !editing && from===receipt.to) {
          if (ordersPanel) ordersPanel.scrollTop=0
          document.dispatchEvent(new CustomEvent("sf3-locate-member", {detail:{hex:from,id:ticked[0]}}))
        }
      }
    }
    return accepted;
  }
  function queueOrder(order: Order, current: () => boolean, staffNote?: string, origin:Origin="Staff"): Promise<boolean> {
    // Recheck at dispatch. A previous click may hand over the keyboard
    // before this queued command runs. Only a live map confirmation has
    // a current-offer check while a draft is open.
    const session = engine, actor = view?.to_act;
    if (curtain || !current()) return Promise.resolve(false);
    const run = orders.then(() => {
      if (curtain || session !== engine || actor !== view?.to_act) return false;
      if (!current()) return false;
      return sendNow(order, origin, staffNote);
    });
    orders = run.catch(() => false);
    return run;
  }
  let orders: Promise<unknown> = Promise.resolve();

  async function sendNow(order: Order, origin:Origin, staffNote?: string): Promise<boolean> {
    const e = engine;
    if (chapter>=0 || !e || !view || !view.to_act) return false;
    // Online, orders go as this seat; the server would refuse the other side's.
    if (e instanceof NetworkEngine && view.to_act !== e.side) {
      illegal = "Not your move: the other side is to act.";
      refusals++;
      return false;
    }
    arrived = null;
    const r = await e.apply(view.to_act, order);
    // Another game was opened while the order was out: it is not this one's.
    if (engine !== e) return false;
    if ("illegal" in r) {
      const reason = phaseReason(r.illegal.reason, view.combined);
      if (r.illegal.case === "62.41" && typeof order === "object" && "unplace" in order) {
        const pieces = view.pieces;
        illegal = reason.replace(/unit:[\w:-]+/g, id => pieces[id] ? label(pieces[id]).long : id) + " (§62.41)";
      } else {
        illegal = assaultNotice(order, r.illegal) || `Illegal (${r.illegal.case}): ${reason}`;
      }
      // A refused sealed answer stays out of the log: the engine's reason
      // repeats the answer, and the log is the other side's to read next.
      if (!("sealed" in (view.pending ?? {}))) log = withIllegal(log, illegal);
      refusals++;
      return false;
    }
    illegal = null;
    advice=null; message='';problem='';
    flying = null;
    const before = view;
    const next = await e.view();
    preparing = false;
    if (before.pending && "declare-zoc" in before.pending && !before.pending["declare-zoc"].at_start &&
        next.to_act !== before.to_act && !next.pending && !next.support && !next.paused && next.clock.segment === "movement") {
      message = "Control declared. Select the stopped stack to continue or change its route.";
    }
    if(before.support||next.support){
      ticked=[];hex=null
      if(ordersPanel)ordersPanel.scrollTop=0
    }
    // A piece the order brought into play (a formed raider) is named from the view after it.
    const name = (id: PieceId) => {
      const p = before.pieces[id] ?? next.pieces[id];
      return p ? label(p).long : unknownName(id);
    };
    if (engine !== e) return false;
    // The inspected route belongs to one commander's convoy window.
    if (next.to_act !== before.to_act || next.support?.key !== 'convoys') lane = null;
    opening = e instanceof LocalEngine && findFormation && next.to_act !== null &&
      seats[next.to_act] === "human" && !paused && !editing && !privacy &&
      !pendingPlacement(next) && movementOpening(before, next);
    returnToMarch = !!next.paused && before.to_act !== next.to_act;
    // Keep a human destination across the answering player's reaction.
    // No persistence, prices or orders are carried across the handover.
    const answering = next.pending && ("declare-zoc" in next.pending || "reaction" in next.pending);
    if (privacy || !(e instanceof LocalEngine) || next.over || (!next.paused && !answering)) {
      marchGoal = null;
    } else if (typeof order === "object" && "move" in order) {
      const destination = order.move.path.at(-1);
      marchGoal = destination && before.to_act && origin === "Human" && seats[before.to_act] === "human"
        ? {side:before.to_act, pieces:[...order.move.pieces], destination} : null;
    }
    if(!pinned || before.to_act!==next.to_act || next.over)clearReader()
    marked=null
    if(e instanceof LocalEngine)journal=recordOrder(journal,before,order,origin)
    view = next;
    // After contact the player may have been deep in a tray or inspecting
    // another side. Bring the new decision back into view before another tap.
    if (next.to_act!==before.to_act || (next.pending && !before.pending) || (next.paused && !before.paused)) {
      if (ordersPanel) ordersPanel.scrollTop=0;
    }
    // Online, the stream logs every order, this seat's own included.
    if (!(e instanceof NetworkEngine)) {
      log = withEvents(
        log,
        clockLine(before),
        [...(staffNote ? [staffNote] : []), ...formatEvents(r.ok, name, before.combined, before, next)],
      );
      curtain = curtainAfter(before.to_act, view.to_act);
    }
    custom = [];
    railStops = [];
    stopping = false;
    autosaveNow();
    if (curtain) {
      if(!privacy||seats[before.to_act!]=='bot'||seats[before.to_act!]=='model'||(view.to_act&&seats[view.to_act]!=='human'))curtain=null;
      picked = null;
      if (curtain) {
        clearReader();
        if (commandDialog.open) commandDialog.close();
      }
      // An armed set-up tool is the last side's, not the next one's.
      workItem = null;
      motorArmed = false;
      motorPoints = 30;
      ticked = [];
    } else {
      // The ticked pieces stay ticked where they now stand, so a stack
      // can be walked on click by click; pieces gone from the map drop out.
      ticked = ticked.filter((id) => {
        const l = view!.pieces[id]?.location;
        return typeof l === "object" && ("hex" in l || "box" in l || "transit" in l);
      });
      if (ticked.length > 0) {
        const l = view.pieces[ticked[0]].location;
        if (typeof l === "object" && "hex" in l) hex = l.hex;
      }
    }
    if (before.to_act === next.to_act && typeof order === "object" && "move" in order &&
        ticked.length === order.move.pieces.length && ticked.every(id=>order.move.pieces.includes(id))) {
      const to = arrival(order, r.ok, next);
      if (to) arrived = {group:ticked, to};
    }
    return true;
  }

  /** The ticked stack along `path`, as the order the moment calls for. */
  function pathOrder(path: HexId[]): Order {
    return purpose === "react"
        ? { react: { pieces: ticked, path } }
        : purpose === "retreat-before-assault"
          ? { "retreat-before-assault": { pieces: ticked, path } }
          : purpose === "forced-retreat"
            ? { retreat: { path, ...(ticked.join(",") !== ordered ? { pieces: ticked } : {}) } }
            : purpose === "rail"
              ? { rail: { pieces: ticked, path, ...(stopsOn(railStops, path).length > 0 ? { stops: stopsOn(railStops, path) } : {}) } }
              : { move: { pieces: ticked, path, assault, ...(fuelFrom ? { fuel_from: fuelFrom } : {}) } };
  }

  async function sendPath(path: HexId[], current?: () => boolean): Promise<boolean> {
    if (!purpose || ticked.length === 0) return false;
    const ok = await send(pathOrder(path), current);
    if (ok) assault = false;
    return ok;
  }

  // Offer only the active local player's current choices. Discard a draft
  // whenever the view, checked units, payer or other path settings change.
  let pickTarget: ((hex: HexId, preview?: boolean) => boolean) | undefined;
  let previewHex: HexId | null = $state(null);
  const previewOrder = $derived(myTurn && !curtain && !view?.support && chapter < 0
    ? engine?.preview.bind(engine) : undefined);
  // Inspect a base while drafting a support order. Keep the selection
  // that opened the map intact so cancellation restores both panels.
  const panelHex = $derived(view?.support && previewHex ? previewHex : hex);
  let locating = false;
  // Index only the current commander's own on-map shortages. A zero load
  // alone does not imply a shortage. Reuse this projection across clicks.
  const supplyReport = $derived.by(() => {
    const v = view;
    if (!window.sandfrontOrders || v?.support?.key !== "logistics" || !v.field || !v.to_act || curtain) return;
    const needs = Object.entries(v.field.units).flatMap(([id, status]) => {
      const p = v.pieces[id];
      if (!p || p.side !== v.to_act || typeof p.location !== "object" || !("hex" in p.location)) return [];
      const water = (status.dry ?? 0) > 0, stores = (status.short ?? 0) > 0;
      return water || stores ? [{ hex: p.location.hex, name: label(p).short, water, stores }] : [];
    });
    return { sites: v.field.markers.filter(m => m.dump || m.truck), needs };
  });
  $effect(() => {
    const publish = window.sandfrontOrders;
    if (!publish) return;
    const e = engine, v = view, actor = v?.to_act;
    if (!(e instanceof LocalEngine) || !v || !actor || v.over || curtain || deploying ||
        busy || watching || (automatic && !paused) || chapter >= 0 || custom.length || stopping || flying || march || tow) return;
    // A forced retreat can offer a real alternative to moving. Only report
    // damage that the engine explicitly says this side would have to absorb.
    const retreat = v.pending && "forced-retreat" in v.pending ? v.pending["forced-retreat"] : null;
    const due = retreat && passPreview && "ok" in passPreview
      ? passPreview.ok.find(event => typeof event === "object" && "losses-due" in event)
      : null;
    const stand = due && typeof due === "object" && "losses-due" in due && due["losses-due"].side === actor
      ? due["losses-due"].points : undefined;
    const move = purpose && from && onMap && ticked.length ? {
      purpose, from, resumed: purpose==="move" && !!v.paused, pieces: ticked.map(id => label(v.pieces[id]).long),
      assault: purpose === "move" && assault, stops: railStops.length,
      fuel: v.combined ? "stack and local stocks" : fuelFrom
        ? sourceLabel(v, fuelFrom, id => label(v.pieces[id]).short)
        : "nearest supply in range",
      autoSupplyFuel: fuelFrom ? undefined : supplyFuelDue(v, purpose, ticked) || undefined,
      retreat: retreat ? { distance: retreat.hexes, stand, note: retreatException(retreat)?.note } : undefined,
      fuelShort: !reach.illegal ? reach.fuel_shortfall?.short : undefined,
      fuelNote: (source: RouteFuel) => routeFuelText(source, id =>
        v.pieces[id]?.side === actor ? label(v.pieces[id]).long : "first-line trucks"),
      targets: reaches, refusal: reach.illegal ? phaseReason(reach.illegal.reason, v.combined) : fuelGap,
    } : null;
    if (!move && !v.support) return;
    let live = true;
    const current = () => live && v === view && engine === e;
    const campaign = (id: string) => v.support?.commands.some(c => c.id === id);
    const route = (id: string) => move?.targets.find(r => r.hex === id);
    const support = v.support?.phase === 'replacement'
      ? {...v.support, commands:v.support.commands.map(c=>({...c, warning:window.LandOrders.rebuildWarning(v,c)}))}
      : v.support;
    pickTarget = publish({
      side: sideName(actor), hex, support, move, supply: supplyReport,
      locate(h, offset) {
        if (!current()) return;
        locating = true;
        try { map?.goTo(h, offset); } finally { locating = false; }
        if (offset) return () => map?.closeFrame();
      },
      planning(open) { if (current()) planning = open; },
      pin(h) { if (current()) previewHex = h; },
      async check(id) {
        const target = route(id);
        if (!current() || (!target && !campaign(id))) return "This order is no longer offered.";
        const order = target ? pathOrder(target.path) : {campaign: id};
        const result = await e.preview(actor, order);
        if (!current()) return "This order is no longer offered.";
        // Expose only refusals, public movement advice and an own-unit pin.
        // Never export events or a sealed answer.
        if ("illegal" in result) {
          const hint = assaultNotice(order, result.illegal);
          return hint ? hint + " To try a normal move, cancel and untick Assault." : phaseReason(result.illegal.reason, v.combined);
        }
        if (!target || v.pending || v.support || v.clock.segment!=="movement") return null;
        const detail = moveNote(()=>e.game.fork(), actor, order, result);
        const pin = assaultPin(v, order, result);
        return pin ? {extra: detail?.extra ?? 0, note: detail?.note ?? "", pin} : detail;
      },
      async issue(id) {
        if (!current()) return false;
        const target = route(id);
        if (target) return sendPath(target.path, current);
        return campaign(id) ? issueCampaign(id, current) : false;
      },
    });
    return () => {
      live = false;
      pickTarget = undefined;
      planning = false;
      previewHex = null;
      publish(null);
    };
  });

  /** The next piece of the same tray, so a run of placements is one click each. */
  function nextToPlace(v: View, side: string): PieceId | null {
    const p = Object.values(v.pieces).find((p) => p.side === side && typeof p.location === "object" && "pending" in p.location);
    return p?.id ?? null;
  }

  // A floating stack is an inspection, even if it covers a legal one-click
  // destination. Leave armed orders and their chosen pieces intact.
  function onstack(h: HexId, side: Side) {
    if (!view || curtain || busy || deploying || planning || drafting || picked || motorArmed) return;
    if (myTurn && !watching && !automatic && chapter < 0 && !view.over && !view.pending &&
        !view.support && side === view.to_act && ownStackAt(h)) select(h);
    else mapLocation(h);
  }

  async function onhex(h: HexId, shift = false) {
    marked=null
    if (pickTarget?.(h)) return;
    if(chapter>=0||busy||watching||(automatic&&!paused)||view?.support){hex=h;return}
    if (!view) return;
    if (preparing) {
      if (!storesPanel?.selectAt(h)) hex = h;
      return;
    }
    if (!picked && workItem && view.work_options && workHexes.includes(h)) {
      hex = h;
      if (await send({ "place-work": { item: workItem, hex: h } }) && !(view?.work_options?.[workItem] ?? []).length) workItem = null;
      return;
    }
    if (!picked && motorArmed && motorHexes.includes(h)) {
      hex = h;
      const most = Math.max(...motorQuotas.filter((q) => q.hexes.includes(h)).map((q) => q.points));
      const points = Math.max(1, Math.min(Math.floor(motorPoints) || 1, most));
      if (await send({ "place-motorisation": { hex: h, points } }) && !motorQuotas.length) motorArmed = false;
      return;
    }
    if (picked && view.pending && "set-up" in view.pending) {
      hex = h;
      const side = view.to_act;
      const piece = picked;
      if (await send({ place: { piece, hex: h } })) {
        placedNow = view!.pending && "set-up" in view!.pending && view!.to_act === side ? [...placedNow, piece] : [];
        picked = view!.to_act === side && side ? nextToPlace(view!, side) : null;
      }
      return;
    }
    // An armed air lift: the click is its destination, legal or not,
    // while its supply unit is still ticked in phase C.
    if (flying && (view.clock.phase !== "organisation" || !ticked.includes(flying))) flying = null;
    if (flying) {
      const piece = flying;
      flying = null;
      send({ "air-lift": { piece, to: { hex: h } } });
      return;
    }
    // An armed prisoner march: each click is the path's next hex.
    if (march) {
      march = { ...march, path: [...march.path, h] };
      return;
    }
    // An armed tow: each click is the path's next hex.
    if (tow) {
      tow = { ...tow, path: [...tow.path, h] };
      return;
    }
    // Phase E: with a ship picked, the click is its station; the engine judges it.
    if (!view.pending && shipPick !== null && view.station_options) {
      const ship = shipPick;
      hex = h;
      if (await send({ station: { ship, hex: h } })) shipPick = null;
      return;
    }
    // Phase L: a click on a marked hex is the patrol's target.
    if (!view.pending && patrolTargets.includes(h)) {
      patrolPick = h;
      hex = h;
      return;
    }
    // The close assault step: a click on a hex still to assault resolves it.
    if (!view.pending && toAssault.includes(h)) {
      send({ assault: { target: h } });
      return;
    }
    // Phase J: an armed stop takes the clicked hex of the line.
    if (purpose === "rail" && stopping && ticked.length > 0) {
      if (reaches.some((r) => r.hex === h)) railStops = addStop(railStops, h);
      stopping = false;
      return;
    }
    // A shift-click extends the custom path; the engine judges it on Enter.
    if (shift && purpose && ticked.length > 0) {
      custom = extendPath(custom, h);
      return;
    }
    // A click on a reachable hex is the move, unless the hex holds the
    // player's own pieces, which it selects instead (moving onto them
    // is a shift-click path): a stack must never move by a click meant
    // to look at another.
    const r = purpose && custom.length === 0 ? reaches.find((r) => r.hex === h) : undefined;
    if (r && !ownStackAt(h)) {
      // The camera can have moved while another player answered contact.
      // Require confirmation of the new destination before spending CP.
      if (view.paused && purpose === "move" && engine instanceof LocalEngine && window.sandfrontOrders) {
        if (!pickTarget?.(h,true)) problem="Choose Preview move to review the new route."
        return;
      }
      sendPath(r.path);
      return;
    }
    select(h);
  }

  function ownStackAt(h: HexId): boolean {
    return !!view && defaultTicked(view, h, view.to_act).length > 0;
  }

  // The locator may inspect a different stack while the order stays
  // with the original group. Only an explicit selection changes that group.
  function mapLocation(h: HexId) {
    if (locating) return;
    marked = canRead && view && duty && purpose === "move" && from && from !== h
      ? {position:view,hex:h,duty} : null;
    if (!(marked && (planning || drafting))) hex = h;
  }

  // A stack's most depleted counter is not necessarily the one named in
  // the order. Follow explicit selection once, then leave browsing alone.
  async function showSelectedMember() {
    if (purpose!=="move" || !from || !ticked.length || !canRead || planning) return
    const position=view, group=ticked, origin=from
    await tick()
    if (view===position && group===ticked && hex===origin && canRead && !planning)
      document.dispatchEvent(new CustomEvent("sf3-locate-member", {detail:{hex:origin,id:group[0]}}))
  }

  /** Selects a hex: its own pieces start ticked for the side to act. */
  function select(h: HexId) {
    marked = null;
    hex = h;
    custom = [];
    railStops = [];
    ticked = view ? defaultTicked(view, h, view.to_act) : [];
    void showSelectedMember()
  }

  function showOpening(h: HexId, id: PieceId) {
    if (!opening) return;
    cancelOpening();
    if (curtain || editing || paused || planning || busy || watching || ticked.length ||
        document.querySelector("dialog[open],.sf3-planning")) return;
    void locateFormation(h, id);
  }

  async function locateFormation(h: HexId, id: PieceId, group = [id]) {
    const unit = view?.pieces[id];
    if (!unit || unit.side !== view?.to_act || typeof unit.location !== "object" ||
        !("hex" in unit.location) || unit.location.hex !== h || curtain) return;
    select(h);
    picked = null;
    ticked = [...group];
    map?.goTo(h);
    await tick();
    if (view?.pieces[id] === unit && hex === h && !curtain)
      document.dispatchEvent(new CustomEvent("sf3-locate-member", {detail: {hex: h, id}}));
  }

  // Helpers for a large stack. No attachments or unit state are changed.
  const stackPicker=$derived.by(()=>{
    if(!view || !hex || !view.to_act || !canRead || busy || planning || drafting || purpose!=="move" ||
       view.clock.phase!=="movement-combat" || view.pending || view.support || view.paused ||
       automatic || editing || (ticked.length && from!==hex))return
    const group=defaultTicked(view,hex,view.to_act)
    if(group.length<2)return
    const position=view, origin=hex
    return {
      all:group.every(id=>ticked.includes(id)) && ticked.length===group.length,
      change(whole:boolean){
        if(position!==view || origin!==hex || planning || drafting || busy || !canRead)return
        marked=null
        ticked=whole?group:[]
        void showSelectedMember()
      }
    }
  })
  function ontoggle(id: PieceId) {
    const location = view?.pieces[id]?.location;
    // §8.1x. A normal move starts at a single hex. Ticking a unit
    // elsewhere replaces the old stack, including a selection in a box.
    if (purpose === "move" && location && typeof location === "object" && "hex" in location) {
      if (from !== location.hex) ticked = [];
      hex = location.hex;
      marked = null;
    }
    ticked = toggle(ticked, id);
    void showSelectedMember()
    custom = [];
    railStops = [];
  }

  /** A click on a piece in a box or in transit: ticks it with the others of its place. */
  function ontick(id: PieceId) {
    if (!view) return;
    ticked = toggleOffMap(view, ticked, id);
    custom = [];
  }

  function onoffmap(to: OffMapPlace) {
    send({ "move-off-map": { pieces: ticked, to } });
  }

  function onpick(id: PieceId) {
    preparing = false;
    picked = picked === id ? null : id;
  }

  function onkey(e: KeyboardEvent) {
    if(editing||document.querySelector('dialog[open]')||curtain||deploying)return;
    if(pinned && e.target instanceof Element && e.target.closest('.reader')){
      if(e.key==='Escape' && !(e.target instanceof HTMLInputElement && e.target.value)){
        e.preventDefault()
        clearReader()
      }
      return
    }
    if(planning)return;
    if(e.key==='?'){manual();return}
    if(watching)return
    if(e.key==='Escape'&&preparing){preparing=false;return}
    if ((e.target as HTMLElement | null)?.tagName === "INPUT") return;
    if (e.key==="Enter" && e.target instanceof Element &&
        e.target.closest("button,a[href],summary,select,textarea,[contenteditable=true]")) return;
    if (e.key === "Enter" && custom.length > 0) {
      e.preventDefault();
      sendPath(custom);
    } else if (e.key === "Escape") {
      if (custom.length > 0) custom = [];
      else {
        ticked = [];
        hex = null;
      }
    }
  }

  /**
   * Puts a game on the screen with the UI-only state cleared: a new game, a
   * loaded save, the autosave. `curtained` drops the curtain for the side
   * to act, for a game whoever opened it may not be entitled to see.
   */
  async function start(e: Engine, curtained = false, deployed=false) {
    const first = await e.view();
    if(engine instanceof LocalEngine && e!==engine)engine.game.free()
    version++;busy=false;problem='';message='';advice=null;arrived=null;
    engine = e;
    marchGoal = null;
    clearReader()
    marked=null
    if(chapter>=0||e instanceof NetworkEngine){roster=emptyRoster();journal=[]}
    if(deployed)journal=recordDeployment(journal,first)
    view = first;
    deployedFor = null;
    cancelOpening();
    preparing = false;
    lane = null;
    hex = null;
    picked = null;
    workItem = null;
    motorArmed = false;
    motorPoints = 30;
    ticked = [];
    flying = null;
    custom = [];
    log = [];
    placedNow=[];railStops=[];march=null;tow=null;stopping=false;
    curtain = curtained && privacy && view.to_act && seats[view.to_act] === "human" ? curtainAfter(null, view.to_act) : null;
    reportOpen = true;
    illegal = null;
    autosaveNow();
  }

  /** Persist every accepted local order. A storage failure never stops play. */
  async function autosaveNow() {
    if (chapter>=0 || !engine || engine instanceof NetworkEngine) return;
    const sequence = ++saveSequence;
    try {
      const json = await engine.save();
      if (sequence !== saveSequence) return;
      await writeAutosave(json, () => { if (sequence === saveSequence) savePending = true; });
      if (sequence === saveSequence) {
        saveWarning = "";
        void rememberCommand(json, {roster,journal,seats: {...seats}, staff: {...staff}, autoLoss: {...autoLoss}, paused, privacy, pace, findFormation, skipEmptyReactions, finishAssaults}, () => sequence === saveSequence);
      }
    } catch {
      if (sequence === saveSequence) saveWarning = "Autosave unavailable. Use Save to export your position.";
    } finally {
      if (sequence === saveSequence) savePending = false;
    }
  }

  /**
   * Hands a save's text to the engine; on its refusal the current game, if
   * any, is kept and the reason shown. A player's load opens behind the
   * curtain (`curtained`): whoever loads may be the side not to act.
   */
  async function loadJson(json: string, curtained = true, controls = {...localCommand(), privacy}): Promise<boolean> {
    try {
      const loaded = LocalEngine.load(json);
      configure(controls);
      await start(loaded, curtained);
      loadError = null;
      return true;
    } catch (e) {
      loadError = `This file was not loaded: ${e instanceof Error ? e.message : String(e)}`;
      return false;
    }
  }

  function loadFile(file: File) {
    file
      .text()
      .then((json) => loadJson(json))
      .catch((e: unknown) => {
        loadError = `This file could not be read: ${e instanceof Error ? e.message : String(e)}`;
      });
  }

  /** Downloads the state JSON as `saveName`'s file. */
  async function saveFile() {
    if (!engine || !view) return;
    const name = saveName(view);
    const blob = new Blob([await engine.save()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function continueAutosave() {
    const sequence = saveSequence;
    try {
      const json = await readAutosave();
      if (sequence !== saveSequence || engine) return;
      if (json === null) loadError = "The saved position is no longer available.";
      if (json === null) { autosave = null; return; }
      const controls = await resumeCommand(json);
      if (sequence !== saveSequence || engine) return;
      if (!(await loadJson(json, true, controls))) autosave = null;
    } catch {
      loadError = "Could not read the autosave. Load a saved JSON file to continue.";
    }
  }

  /**
   * Opens the online game `id` (spec, *Web client*): the seat's view,
   * replaced whenever the stream brings an order, either side's; the
   * stream's events go to the log under the clock they happened at.
   */
  async function openOnline(id: string) {
    let e: NetworkEngine;
    try {
      e = await NetworkEngine.open(id);
    } catch (err) {
      onlineError = err instanceof Error ? err.message : String(err);
      return;
    }
    await start(e);
    turnText = e.turnText;
    let logged = e.log.length;
    e.onChange(async () => {
      if (engine !== e) return;
      const before = view;
      const next = await e.view();
      if (engine !== e) return;
      const fresh = e.log.slice(logged);
      logged = e.log.length;
      if (before && fresh.length > 0) {
        const name = (id: PieceId) => {
          const p = before.pieces[id] ?? next.pieces[id];
          return p ? label(p).long : unknownName(id);
        };
        log = withEvents(log, clockLine(before), formatEvents(fresh, name, before.combined, before, next));
      }
      view = next;
      turnText = e.turnText;
    });
  }

  initEngine()
    .then(() => {
      loaded = true;
      if (route.page === "game") openOnline(route.id);
      readAutosave().then(stored => {
        if (!engine) autosave = stored === null ? null : describeSave(stored, id=>plans[id]?.[0]);
      }).catch(() => {
        if (!engine) loadError = "Storage unavailable. Export saves manually.";
      });
      if (import.meta.env.MODE === "test") {
        // Test builds only: lets Playwright compare the DOM with the engine
        // and start from a fixture state (what `save()` wrote). Hot-seat
        // only: it reads the wasm game synchronously.
        const game = () => (engine as LocalEngine).game;
        (window as unknown as { __cna: unknown }).__cna = {
          view: () => JSON.parse(game().view()) as View,
          save: () => game().save(),
          /** How many orders the engine has accepted: the e2e driver's sync point after each click. */
          orders: () => (JSON.parse(game().save()) as { log: unknown[] }).log.length,
          sealedOptions: () => JSON.parse(game().sealedOptions((JSON.parse(game().view()) as View).to_act!)) as unknown,
          /** A fixture state, opened without the curtain. */
          load: async (json: string) => {
            if (!(await loadJson(json, false))) throw new Error(loadError ?? "not loaded");
          },
        };
      }
    })
    .catch((e: unknown) => {
      error = e instanceof Error ? e.message : String(e);
    });
</script>

<svelte:window onkeydown={onkey} onkeydowncapture={cancelOpening} onpointerdowncapture={cancelOpening} onwheelcapture={cancelOpening} />

{#if curtain}
  <Curtain side={curtain} ondismiss={() => (curtain = null)} />
{/if}
<div class="app" inert={!!curtain}>
  {#if deploying}<div class="sf-loading" role="status"><b>Deploying both armies…</b><p>Checking placements against the scenario.</p></div>{/if}
  <dialog class="sf-commanders" bind:this={commandDialog} onclose={()=>{editing=false;autosaveNow()}}>
    <div class="sf-cap"><h2>Commanders</h2><button aria-label="Close" onclick={()=>commandDialog.close()}>×</button></div>
    <div class="sf-config">
      <p>Choose a controller for each side. Automatic play stops at a human decision.</p>
      {#if !online}<RoleRoster {roster} onchange={r=>roster=r}/>{/if}
      {#each ['axis','cw'] as const as seat}
        <label class="sf-seat"><strong>{sideName(seat)}</strong>
          <select bind:value={seats[seat]} onchange={()=>deployedFor=null} data-testid={'seat-'+seat}>
            <option value="human">Human</option><option value="bot">Computer</option>
            <option value="model" disabled={!available[seat]}>LLM · {available[seat]||'server required'}</option>
          </select>
        </label>
        {#if view?.combined&&seats[seat]!=='bot'}
          <label class="sf-staff"><input type="checkbox" data-testid={'staff-'+seat} bind:checked={staff[seat]}/> Delegate all {sideName(seat)} support orders and routine repairs</label>
        {/if}
        {#if seats[seat]==='human'}
          <label class="sf-staff"><input type="checkbox" data-testid={'losses-'+seat} bind:checked={autoLoss[seat]}/> Apply default {sideName(seat)} combat losses automatically</label>
        {/if}
      {/each}
      <label class="sf-seat">Time between orders<select data-testid="pace" bind:value={pace}><option value={1000}>1 second</option><option value={350}>Fast</option><option value={80}>Brisk</option><option value={10}>Maximum speed</option></select></label>
      {#if (seats.axis==="human" && seats.cw==="bot") || (seats.axis==="bot" && seats.cw==="human")}
        <label class="sf-staff"><input type="checkbox" data-testid="skip-reactions" bind:checked={skipEmptyReactions}/> Skip reactions when the only unit cannot move</label>
        {#if view && (!view.combined || staff[seats.axis==="human"?"axis":"cw"])}
          <label class="sf-staff"><input type="checkbox" data-testid="finish-assaults" bind:checked={finishAssaults}/> Finish assaults when no combat choices remain</label>
        {/if}
      {/if}
      <label class="sf-staff"><input type="checkbox" data-testid="find-formation" bind:checked={findFormation} disabled={privacy}/> {privacy ? "Automatic camera off during private handovers" : "Find mobile units, interrupted marches and lone responders"}</label>
      <label class="sf-staff"><input type="checkbox" bind:checked={privacy}/> Hide the board for hot-seat handover</label>
      <p class="sf-explain">Play locally with open information. The handover screen keeps replies out of sight. Saves contain the complete position.</p>
      {#if !available.axis && !available.cw}<p class="sf-explain">For connected models, start the included Node server and configure one or both commanders. You can also copy orders to a model here.</p>{/if}
      {#if !view?.over && !watching}
        <details><summary>Agent brief &amp; orders</summary>
          <button class="sf-secondary" onclick={()=>{prompt=brief()}}>Generate brief</button>
          {#if prompt}<textarea readonly value={prompt} aria-label="Agent brief" onclick={e=>e.currentTarget.select()}></textarea>{/if}
          <textarea placeholder="Paste JSON orders here" aria-label="Agent orders" bind:value={input}></textarea>
          <button class="sf-secondary" disabled={!input.trim()} onclick={()=>{try{runIDs(JSON.parse(input)).catch(fail)}catch(e){fail(e)}}}>Validate and play</button>
        </details>
      {/if}
      {#if problem}<p role="alert">{problem}</p>{/if}
      <button class="sf-ochre" data-testid="run" onclick={resume}>Return to map →</button>
    </div>
  </dialog>

  {#if illegal}
    {#key refusals}
      <Toast text={illegal} ondone={() => (illegal = null)} />
    {/key}
  {/if}
  {#if view && engine}
    {#if view.over && reportOpen}
      <EndDialog {view} title={LocalEngine.scenarioName(view.scenario)} onclose={() => (reportOpen = false)} />
    {/if}
    <TopBar {planning} studying={chapter>=0} {view} hex={hover||hex} title={LocalEngine.scenarioName(view.scenario)}
      oncommand={commanders} reports={canRead?toggleReader:undefined} reading={pinned&&!folded} {folded}/>
    <div class="body">
      {#if reading && (canRead || (reading==="field" && !pinned && canReport))}
        <div class="reader" class:pinned={pinned&&!folded} class:folded data-testid={pinned?'reader':undefined} inert={busy||folded}>
          {#if pinned}
            <nav aria-label="Pinned reports">
              <button class="fold" title="Hide report and keep your place" aria-label="Hide report" data-testid="fold-report"
                onclick={()=>{folded=true;document.querySelector<HTMLButtonElement>('[data-testid=reports]')?.focus()}}>«</button>
              <button aria-pressed={reading==="staff"} onclick={()=>changeReader("staff")}>Staff</button>
              <button aria-pressed={reading==="field"} disabled={!staffReport} onclick={()=>changeReader("field")}>Field report</button>
              <button aria-pressed={reading==="forces"} onclick={()=>changeReader("forces")}>Forces</button>
              {#if reading==="forces"}<button aria-label="Close reports" onclick={clearReader}>×</button>{/if}
            </nav>
            {#if site}
              <div class="bearing" data-testid="reading-location">
                <button onclick={()=>staffLocation(site!.hex,site!.duty)}>Viewing {site.hex} ↗</button>
                {#if from}<button title="Return to the selected formation" onclick={returnToSelection}>Selected at {from} ↗</button>
                {:else if !drafting && !planning && purpose==='move' && !view.pending && !view.support && !ticked.length && ownStackAt(site.hex)}
                  <button onclick={()=>{if(availableDesk && site && !drafting)select(site.hex)}}>Select stack</button>
                {/if}
                <button aria-label="Dismiss location" onclick={()=>marked=null}>×</button>
              </div>
            {/if}
          {/if}
          {#key readerKey}
            {#if reading==="field" && staffReport}
              <FieldBook report={staffReport} initial={reportTab} close={clearReader} {pinned}
                pin={canRead?()=>pinned=!pinned:undefined} locate={fieldLocation}/>
            {:else if reading==="staff" && view.to_act && stageGuide}
              <RoleDesk {view} side={view.to_act} {roster} {journal} situation={staffReport}
                guide={stageGuide} delegated={automatic} {choices} {pinned} {planning} pin={()=>pinned=!pinned}
                issue={(order,position)=>{if(availableDesk && view===position)void send(order,()=>availableDesk&&view===position)}}
                close={clearReader} review={reviewDuty} initial={initialDuty} hex={staffHex} {routes} jump={jumpDuty}
                read={readStaff} locate={staffLocation} inspect={inspectDuty} configure={assignRoles}/>
            {:else if reading==="forces"}
              <ReserveBrief {view} report={staffReport} {planning} locate={staffLocation} review={()=>reviewDuty()} boxes={showBoxes}/>
            {/if}
          {/key}
        </div>
      {/if}
      <main class="board" data-watching={watching || undefined}
        data-field-order={fieldOpening || (purpose==="move" && view.clock.phase==="movement-combat" && onMap && ticked.length>0) ||
          view.clock.segment === "close-assault" || view.clock.segment === "reserve-release" ||
          (view.pending && ("losses" in view.pending || "reaction" in view.pending)) || undefined}
        bind:clientWidth={boardWidth} inert={deploying || busy || (automatic&&!paused)}>
        <Map game={view} onfront={()=>{if(view?.support)hex=null}}
          onempty={()=>{if(preparing&&!storesPanel?.selectAt(null))hex=null}}
          scenario={view.scenario} bind:this={map} {onhex} {onstack} onhover={(h) => (hover = h)} ongoto={mapLocation}>
          {#snippet overlays(scale)}
            <BuiltHexsides built={view?.built_hexsides} />
            <Works forts={view?.fortifications} mines={view?.minefields} />
            <Placements hexes={preparing && hex ? [hex] : picked ? placements : workItem ? workHexes : motorHexes} />
            <Marks hexes={asked} kind="zoc" />
            <Marks hexes={toAssault} kind="assault" />
            <Marks hexes={patrolTargets} kind="patrol" />
            <Marks hexes={stationHexes} kind="station" />
            <Marks hexes={wrecked} kind="wreck" />
            <Reachable {reaches} {from} part="fill" />
            <Counters view={view!} selected={hex} {scale} />
            <Harbours harbours={view?.harbours} />
            {#if laneShown}<LaneMarks lane={laneShown} />{/if}
            <Ships view={view!} />
            {#if view?.field}
              <SupportMarks field={view.field} phase={view.support} {scale} selected={hex}/>
            {/if}
            <Camps view={view!} {scale} />
            {#if site}<DutySite hex={site.hex} duty={site.duty}/>{/if}
            <Reachable {reaches} {from} hovered={custom.length ? null : previewHex ?? hover} {custom} {occupied} part="labels" />
          {/snippet}
        </Map>
        {#if !watching && visibleLanes && boardWidth>=820}
          {#if booking}
            {#key booking}
              <ConvoyMap bind:this={shipping} lanes={visibleLanes} inspected={laneShown?.lane} {...booking}/>
            {/key}
          {:else}
            <LaneStrip lanes={visibleLanes} inspected={laneShown?.lane}/>
          {/if}
        {/if}
      </main>
      <aside class="side" inert={planning} class:combined={!!view.combined}>
        <div class="panels" bind:this={ordersPanel}>
          {#if chapter>=0}
            <section class="sf-guide sf-tour">
              <div class="sf-guide-title"><small>Walkthrough · {chapter+1} / {tour.length}</small><button onclick={()=>location.reload()}>Exit</button></div>
              <h2>{tour[chapter][1]}</h2><p>{tour[chapter][3]}</p>
              <select aria-label="Walkthrough chapter" value={chapter} onchange={e=>study(+e.currentTarget.value)}>
                {#each tour as part,i}<option value={i}>{part[0]} · {part[1]}</option>{/each}
              </select>
              <div class="sf-inline">
                <button disabled={!chapter||turning} onclick={()=>study(chapter-1)}>Previous</button>
                <button data-testid="next-chapter" disabled={chapter>=tour.length-1||turning} onclick={()=>study(chapter+1)}>Next →</button>
              </div>
              {#if !view.over}<button class="sf-ochre" onclick={takeOver}>Take command &amp; replace autosave</button>
              {:else}<button class="sf-ochre" onclick={()=>reportOpen=true}>Victory report</button>{/if}
              <p class="sf-result">Scripted game · Seed 7 · Your live save is unchanged.</p>
            </section>
          {:else if online}
            <section class="panel online" data-testid="online">
              <h2>Game {online.gameId} · you play {sideName(online.side)}</h2>
              <p><strong data-testid="turn">{turnText ?? "Nobody is to act"}</strong>{online.opponent && turnText === "Your move" ? ` · against ${online.opponent}` : ""}{online.open ? " · open information" : ""}</p>
              <p><a href="/lobby">Lobby</a></p>
            </section>
          {:else}
            <GamePanel error={loadError} onsave={saveFile} onload={loadFile} autosaving={!saveWarning && !savePending} />
          {/if}
          {#if saveWarning}<p role="alert" data-testid="autosave-warning">{saveWarning}</p>
          {:else if savePending}<p role="status" data-testid="autosave-pending">Saving campaign…</p>{/if}
          {#if chapter<0 && !online && view.to_act && stageGuide && !preparing}
            <section class="sf-guide" class:cw={view.to_act==='cw'} data-command={availableDesk?duty:undefined}>
              <div class="sf-guide-title">
                <small>{sideName(view.to_act)} · {delegated?'Staff':seats[view.to_act]==='model'?'LLM':seats[view.to_act]==='bot'?'Computer':automatic?'Staff':'Human'}</small>
                {#if duty && availableDesk}
                  <a class="duty-button" href="#command-staff" data-testid="role-open" data-duty={duty} aria-haspopup="dialog"
                     aria-label={"Command staff · "+labels[duty]+(roster[view.to_act][duty]?" · "+roster[view.to_act][duty]:"")}
                     title="Command staff · responsibilities and recent orders" onclick={event=>{event.preventDefault();openDesk()}}>
                    <DutyMark {duty} size={23}/>
                    <span>{duty==="chief"?"Chief":labels[duty]}{roster[view.to_act][duty]?" · "+roster[view.to_act][duty]:""}</span> ▾
                  </a>
                {/if}
                <button onclick={()=>manual(stageGuide![2])}>§ {stageGuide[2]} ↗</button></div>
              {#if watching}
                <h2 data-testid="watch-phase">{view.pending ? 'Resolving orders' : view.support?.title ?? stageGuide[0]}</h2>
                <p>{paused ? 'Step plays one order at a time.' :
                  spectator ? 'Both commanders are playing automatically.' : 'The game stops at your next decision.'}</p>
              {:else if assaultEnd}
                <h2>Assaults complete</h2>
                <p>Staff will advance to your reserve decision.</p>
              {:else if reactionAnswer && !paused}
                <h2>No reaction move</h2>
                <p>The only eligible unit is immobilised. Staff will continue play.</p>
              {:else if view.pending && "reaction" in view.pending && ticked.length === 1 && from}
                <h2>React from {from}</h2>
                <p>{label(view.pieces[ticked[0]]).long} is selected. Choose a highlighted destination or stay in place.</p>
              {:else if lossAnswer && !paused}
                <h2>Assigning combat losses</h2>
                <p>Staff will use the default allocation. Pause to choose casualties yourself.</p>
              {:else if view.pending && "losses" in view.pending && autoLoss[view.to_act] && pendingPlacement(view)}
                <h2>Review combat losses</h2>
                <p data-testid="loss-placement">Staff paused because of fresh captures. Assign these losses yourself before combat continues.</p>
              {:else if interrupted}
                {@const stop = interrupted}
                <h2>March interrupted · {stop.hex}</h2>
                <p>{window.sandfrontOrders?"Click a destination to preview, then confirm.":"Check the remaining route."} A different order ends this march and can trigger breakdowns.</p>
                {#if lastDestination}
                  {@const target = lastDestination}
                  <button type="button" class="sf-ochre" data-testid="resume-quote"
                    onclick={()=>{if(lastDestination===target) pickTarget?.(target,true)}}>
                    Preview again to {target} ↗
                  </button>
                {/if}
                <button type="button" class="sf-ochre" class:staff-secondary={!!lastDestination} data-testid="interrupted-march" disabled={busy||planning}
                  onclick={()=>locateFormation(stop.hex, stop.leads[0], stop.leads)}>Show stopped formation ↗</button>
              {:else if view.paused && !view.pending && !view.support && view.clock.segment === "movement"}
                <h2>Movement after contact</h2>
                <p>Only a verified route can resume this move. Select another stack on the map or end movement to stop here and check for breakdowns.</p>
              {:else if retreatDetour}
                <h2>Retreat in groups</h2>
                <p data-testid="retreat-detour">Staying together takes at least {retreatDetour} steps for a full retreat.
                  {#if !advice}Choose Suggest orders to check shorter routes for separate groups.{:else}Each group moves on its own order.{/if}
                </p>
              {:else if gunPlan}
                <h2>Anti-aircraft fire</h2>
                <p>Guns fire automatically. Set priorities for this position before raids are revealed.</p>
              {:else}
                {#key stageGuide[0]}<h2>{stageGuide[0]}</h2>{/key}
                {#if !view.pending && !view.support && purpose==="move" && passPreview && "illegal" in passPreview && stackingNotice(passPreview.illegal)}
                  <p class="stack-limit" data-testid="stack-limit">{stackingNotice(passPreview.illegal)}</p>
                {/if}
                {#if !view.pending && !view.support && purpose === "move" && from && ticked.length && !custom.length && !assault && !planning}
                  {@const moved=arrived?.group===ticked && arrived.to===from}
                  <p data-testid="movement-status">
                    {#if moved}<strong data-testid="arrival">Arrived at {from}.</strong>{:else}Selected at {from}.{/if}
                    {label(view.pieces[ticked[0]]).long}{ticked.length>1?" +"+(ticked.length-1):""} ·
                    {#if reaches.length}
                      {reaches.length} {reaches.length===1?"destination":"destinations"}. Click to move{window.sandfrontOrders ? " or preview first" : ""}.
                    {:else if busy || lookingForRoutes}
                      Checking destinations…
                    {:else}
                      {moved?"No further move for this group.":"No route for this selection."}
                      {fuelGap??(ticked.length>1?"Try a smaller selection.":"Choose another formation.")}
                    {/if}
                  </p>
                {:else}
                  <p>{stageGuide[1]}</p>
                {/if}
              {/if}
              {#if !watching && view.pending && 'set-up' in view.pending}
                <button class="sf-ochre" disabled={busy||deploying||(automatic&&!paused)} onclick={deploy}>Auto-deploy remaining forces</button>
              {/if}
              {#if automatic || (paused && canFinishAssaults)}
                <div class="sf-inline">
                  <button class:sf-resume-play={paused} onclick={()=>{paused=!paused;if(paused){version++;busy=false}autosaveNow()}} data-testid="pause-auto">{paused?'Resume':'Pause'}</button>
                  {#if paused && automatic}<button data-testid="step-auto" onclick={step} disabled={busy}>Step</button>{/if}
                  <span>{busy?'Thinking…':paused?'Paused':'Running'}</span>
                </div>
              {/if}
              {#if watching}
                {#if paused}
                  <button class="sf-take-seat" data-testid="take-seat" onclick={takeSeat} disabled={busy}>Take command of the {sideName(view.to_act)}</button>
                {/if}
              {:else}
              {#if initiativeHere}
                <div class="sf-manual priority-choice" data-testid="role-initiative">
          <PhaseControls {view} {ticked} {hex} {flying}
            preview={engine instanceof LocalEngine && (!automatic || paused) && !deploying && !planning ? previewOrder : undefined}
            locate={locateFormation} onfly={(p) => (flying = p)} onorder={(o) => send(o)} />
                </div>
              {/if}
              {#if purpose==="move" && view.clock.phase==="movement-combat" && !view.paused && !view.pending && !view.support &&
                engine instanceof LocalEngine && !automatic && !curtain && !deploying && !busy && !planning && !editing &&
                !custom.length && !stopping && !march && !tow && !flying && !assault}
                <NextFormation {view} {engine} staffSupport={!!view.to_act && staff[view.to_act]} selected={ticked} refusal={reach.illegal} routesAvailable={reaches.length>0} locate={locateFormation} onready={showOpening} />
              {/if}
              {#if duty && availableDesk}
                {@const lead=duty}
                {#key view}
                  {#if !initiativeHere}
                    <DutyTools duty={lead} actions={(routes[lead]??[]).filter(a=>!interrupted || a.target!=="interrupted-march")} jump={a=>jumpDuty(a,lead)} open={()=>openDesk(lead)}/>
                  {/if}
                  <StaffLinks {view} duty={lead} report={staffReport} {roster} {journal} {hex}
                    compact consult={openDesk} locate={staffLocation} read={readStaff}/>
                {/key}
                {#if site}
                  <div class="site-note" data-testid="site-note">
                    {#if from && from!==site.hex && purpose==="move"}
                      <button onclick={()=>staffLocation(site!.hex,site!.duty)}>Viewing {site.hex} ↗</button>
                      <button onclick={returnToSelection}>Return to {from}</button>
                    {:else}
                      <button onclick={()=>staffLocation(site!.hex,site!.duty)}>{labels[site.duty]} · {site.hex} ↗</button>
                    {/if}
                    <button aria-label="Clear map highlight" onclick={()=>marked=null}>×</button>
                  </div>
                {/if}
              {/if}
              <div class="sf-advice-bar">
                {#if (!automatic||paused)&&!deploying&&!view.support}
                  <button aria-expanded={advice!==null} disabled={busy} data-testid="suggest" onclick={suggest}>{advice?'Hide orders ↑':'Suggest orders ↓'}</button>
                {/if}
                {#if view.support&&!gunPlan&&(!automatic||paused)&&(hex||staffOrder||cargoStep)}
                  <button disabled={busy||deploying} data-testid="support-end" onclick={()=>send({campaign:'end'})}>Finish phase →</button>
                {/if}
                {#if view.field&&(!automatic||paused)}
                  <button data-testid="field-report" disabled={busy} onclick={fieldReport}>Field report ↗</button>
                {/if}
                <button onclick={()=>manual(plans[view!.scenario][4])} data-testid="objectives">Objectives ↗</button>
              </div>
              {#if view.pending&&!view.support&&!window.sandfrontOrders&&(!automatic||paused)}
                <button class="sf-ochre" disabled={busy||deploying} data-testid="review-decision" onclick={reviewDecision}>
                  {'set-up' in view.pending ? 'Review deployment' : 'Review choices'} ↓
                </button>
              {/if}
              {#if editingAssignments}
                <button class="sf-ochre" data-testid="resume-assignments" onclick={()=>pendingPanel?.focusAssignments()}>Return to your draft ↓</button>
              {/if}
              {#if advice&&(!automatic||paused)}
                <div class="sf-advice">
                  {#if purpose==="move" && !view.pending && !view.support && advice.length}
                    <p>Suggested orders only. Select a formation to see all its destinations.</p>
                  {/if}
                  {#each advice as option (option.id)}
                    {@const brief=assignmentBrief(view,option.order)}
                    {@const risk=editingAssignments ? null : assignmentRisk(view,option.order)}
                    {@const warningId=risk ? "assignment-risk-"+option.id : undefined}
                    {#if brief || risk}
                      <div class="commitment" data-testid={brief ? "assignment-scope" : undefined}>
                        {#if brief}
                          <strong>{brief.scope}</strong>
                          <p>{brief.note}</p>
                        {/if}
                        <div class="proposal">
                          <button disabled={busy||deploying||editingAssignments} data-suggestion={option.id} aria-describedby={warningId} onclick={()=>send(option.order)}>{orderCaption(view,option)} →</button>
                          {#if brief && sealed?.ok && 'assign-forces' in sealed.ok}
                            <button disabled={busy||deploying||editingAssignments} data-edit-assignments={option.id} onclick={()=>pendingPanel?.editAssignments(option.order)}>Edit assignments</button>
                          {/if}
                        </div>
                        {#if risk}<p id={warningId} class="stack-limit" data-testid="assignment-risk">{risk}</p>{/if}
                        {#if brief}
                          <div class="places">
                            {#each brief.sites as place}
                              <button title="Locate without committing" aria-label={'Locate '+place.hex+' · '+place.count+' assigned'}
                                onclick={()=>staffLocation(place.hex)}>{place.hex} ×{place.count} ↗</button>
                            {/each}
                          </div>
                        {/if}
                      </div>
                    {:else}
                      <button disabled={busy||deploying||editingAssignments} data-suggestion={option.id} onclick={()=>send(option.order)}>{orderCaption(view,option)} →</button>
                    {/if}
                  {:else}
                    <p>Use the phase controls below to choose an order.</p>
                  {/each}
                </div>
              {/if}
              {#if cargoStep}
                <button class="sf-ochre" data-testid="cargo-guide" onclick={()=>shipping?.focusChoice()}>
                  {cargoStep === "lane" ? "Choose port" : cargoStep === "stage" ? "Choose stage" : "Choose cargo"} on map ←
                </button>
              {:else if view.support&&!gunPlan&&(!automatic||paused)&&!hex}
                {@const best=staffOrder}
                <button class="sf-ochre" class:staff-secondary={!!duty&&!!routes[duty]?.length} disabled={busy||deploying} data-testid="staff-pick"
                  onclick={()=>issueCampaign(best?.id??'end')}>{best?best.title:'End '+view.support.title.toLowerCase()} →</button>
              {/if}
              {#if deployedFor===view.to_act && !automatic && !privacy && !curtain && !online && !editing}
                <p class="sf-result" data-deployed>Both armies deployed{staff[view.to_act]?' · Support delegated':''}</p>
              {:else if message&&!advice}<p class="sf-result">{message}</p>{/if}
              {/if}
              {#if problem}<p role="alert">{problem}</p>{/if}
            </section>
          {/if}
          {#if !watching}
          {#if view.clock.phase === "repair" && view.to_act === "axis" && previewOrder &&
              (view.tripoli || view.tripoli_tows?.length || view.tripoli_repairs?.length) && (!automatic || paused)}
            <Tripoli {view} preview={previewOrder} {send} {busy} />
          {/if}
          {#if view.clock.segment === "close-assault" && previewOrder && (!automatic || paused) && !planning && !deploying}
            <CloseAssault {view} preview={previewOrder} {send} {busy} />
          {/if}
          {#if view.parent_shifts?.length && previewOrder && (!automatic || paused)}
            <FormationChanges {view} preview={previewOrder} {send} {busy} locate={locateFormation} />
          {/if}
          {#if visibleLanes && boardWidth<820}
            <LaneStrip lanes={visibleLanes} inspected={laneShown?.lane} docked/>
          {/if}
          {#if view.support}
            <div inert={deploying||busy||(automatic&&!paused)}>
              {#key view.support.phase+view.to_act}
                <SupportPanel bind:this={dispatch} phase={view.support} hex={panelHex} preview={!!previewHex} field={view.field} hungerByHex={view.ruleset?.F122===2}
                  warning={item=>view ? window.LandOrders.rebuildWarning(view,item) : ''}
                  execute={issueCampaign} locate={h=>{hex=h;if(h)map?.goTo(h)}}/>
              {/key}
            </div>
          {/if}
          {#if distances.length}
            <LaneReach lanes={distances} hex={panelHex} bind:lane/>
          {/if}
          {#if view.raids?.length&&(!automatic||paused)}
            {@const here = view.raids.filter(raid=>raid.hex===panelHex)}
            <details class="sf-dispatch sf-raids" data-testid="raids" open={!displayPiece && view.clock.segment!=="movement" && view.clock.segment!=="close-assault" && view.clock.segment!=="reserve-release"}>
              <summary>Raids and fuel · {here.length?here.length+' here · ':''}{view.raids.length} total</summary>
              <button class="sf-link" onclick={()=>manual('27.5')}>Field reference §27.5 ↗</button>
              {#each [...here,...view.raids.filter(raid=>raid.hex!==panelHex)] as raid (raid.id)}
                <div class="sf-command-row">
                  <button class="sf-issue" disabled={busy} data-raid={raid.id} onclick={()=>send({raid:raid.id})}>
                    <strong>{raid.title}</strong><span>{raid.detail}</span>
                  </button>
                  {#if raid.hex}<button class="sf-locate" onclick={()=>map?.goTo(raid.hex!)}>{raid.hex} ↗</button>{/if}
                </div>
              {/each}
            </details>
          {/if}
          {#if displayPiece}
            <div class="sf-piece">
              <div title="Representative equipment illustration">{@html plate(displayPiece)}</div>
              <span><small>{sideName(displayPiece.side)} · {displayPiece.equivalent||displayPiece.kind}</small>
                <strong>{label(displayPiece).long}</strong>
                {#if displayPiece.cpa}<span>CP {displayPiece.cp_spent||0} / {displayPiece.cpa} &nbsp; Cohesion {displayPiece.cohesion?.level||0}</span>{/if}
              </span>
            </div>
          {/if}
          {#if displayPiece&&displayPiece.side===view.to_act&&view.field?.units[displayPiece.id]}
            {@const cargo=view.field.units[displayPiece.id]}
            <div class="sf-resources" data-testid="field-stocks">
              <b>Carried</b>
              <span>{cargo.fuel} fuel</span><span>{cargo.ammo} ammo</span>
              <span>{cargo.water} water</span><span>{cargo.stores} stores</span>
              {#if displayPiece.kind==="combat" || displayPiece.kind==="hq"}
                <span class="sf-water" data-testid="water-status">
                  {#if cargo.dry===0}
                    <b>No water shortage.</b> Units can draw from shared stocks.
                  {:else if (cargo.dry??0)>0}
                    <strong>Water shortage.</strong> Delivery and issue are separate.
                  {:else}
                    Water status unknown.
                  {/if}
                </span>
              {/if}
              {#if view.field.pins.includes(displayPiece.id)}<strong>Pinned</strong>{/if}
            </div>
          {/if}
          {#if chapter<0 && !view.support}
          {#if view.over}
            <section class="panel over" data-testid="over">
              <h2>Game over</h2>
              <p>The engine takes no more orders (60.22). <button type="button" data-testid="show-report" onclick={() => (reportOpen = true)}>Show the victory report</button></p>
            </section>
          {/if}
          {#if myTurn}
          <div class="sf-manual" inert={deploying||busy||(automatic&&!paused)}>
          {#if !initiativeHere}
          <PhaseControls {view} {ticked} {hex} {flying}
            preview={engine instanceof LocalEngine && (!automatic || paused) && !deploying && !planning ? previewOrder : undefined}
            locate={locateFormation} onfly={(p) => (flying = p)} onorder={(o) => send(o)} />
          {/if}
          <MarchPanel preview={previewOrder}
            {view}
            {march}
            onarm={(m) => (march = m)}
            onsend={async () => {
              if (march && (await send({ "march-prisoners": { from: march.from, path: march.path, points: march.points } }))) march = null;
            }}
            oncancel={() => (march = null)}
          />
          <TowPanel
            {view}
            {tow}
            onarm={(t) => (tow = t)}
            onsend={async () => {
              if (!tow) return;
              const { hex, weapon, points, path, destroyed, squadron, reserve } = tow;
              const load = { weapon, points, ...(destroyed ? { destroyed } : {}) };
              const order = squadron
                ? { "move-workshop": { piece: squadron, path, ...(points > 0 ? { tow: [load] } : {}), ...(reserve ? { reserve } : {}) } }
                : { tow: { hex, path, ...load } };
              if (await send(order)) tow = null;
            }}
            oncancel={() => (tow = null)}
          />
          <PatrolPanel
            {view}
            bind:chosen={patrolChosen}
            target={patrolTarget}
            onsend={async (o) => {
              if (await send(o)) {
                patrolChosen = {};
                patrolPick = null;
              }
            }}
          />
          <FleetPanel {view} bind:picked={shipPick} transfer={(ship, to) => send({ transfer: { ship, to } })} embark={(piece, ship) => send({ embark: { piece, ship } })} />
          <WithdrawalPanel {view} onsend={send} />
          {#if view.pending && "set-up" in view.pending && (view.starting_options?.length || view.starting_supply_options?.some(d => d.capacity && d.example) || view.starting_truck_options?.length)}
            <StartingStores bind:this={storesPanel} {view} {hex} bind:active={preparing} {send}
              locate={h => {
                picked=null; workItem=null; motorArmed=false; hex=h;
                if (ordersPanel) ordersPanel.scrollTop=0;
                map?.goTo(h);
              }}
              check={async order => {
                if (!engine || !view?.to_act) return "No active commander.";
                const result = await engine.preview(view.to_act, order);
                return "illegal" in result ? phaseReason(result.illegal.reason, view?.combined) : null;
              }}
            />
          {/if}
          {#if !preparing}
          <SetupPanel
            {view}
            picked={pickedPiece}
            hexes={placements}
            {workItem}
            onupgrade={(piece) => send({ "upgrade-at-start": { piece } })}
            onberth={(ship, to) => send({ transfer: { ship, to } })}
            onwork={(item) => {
              picked = null;
              motorArmed = false;
              workItem = item;
            }}
            {motorQuotas}
            {motorArmed}
            bind:motorPoints
            onmotor={() => {
              picked = null;
              workItem = null;
              motorArmed = true;
            }}
            onpass={() => {
              workItem = null;
              send("pass");
            }}
          />
          {/if}
          {#if view.pending && !preparing}
            <Pending bind:this={pendingPanel} bind:editingAssignments {defaultLosses} locate={staffLocation} {view} {ticked} {ontoggle} onorder={(o) => send(o)} {sealed} {reaches} pass={passPreview} />
          {/if}
          </div>
          {/if}
          {#if purpose}
            <MovePanel checkTransfer={engine instanceof LocalEngine ? previewOrder : undefined} {view} {purpose} {ticked} {reaches} {fuelGap} {fuelSources} bind:fuelPick hovered={hover} refusal={reach.illegal} bind:assault {custom} {onMap} {offMap} {raid} {dumps} onsend={() => sendPath(custom)} onundo={() => (custom = custom.slice(0,-1))} onclear={() => (custom = [])} {onoffmap} onorder={(o) => send(o)} bind:railStops bind:stopping />
          {/if}
          {/if}
          <div inert={chapter>=0||busy||(automatic&&!paused)||!!view.support}>
          {#if from && hex && from!==hex && purpose==="move" && ownStackAt(hex)}
            <p class="selection-note">Ticking a unit here replaces your selection at {from}.</p>
          {/if}
          <StackPanel {stackPicker} preview={previewOrder} {view} hex={panelHex} {ticked} {ontoggle} takeBack={view.setup_placed ?? placedNow} onorder={async (o) => {
            if ((await send(o)) && typeof o === "object" && "unplace" in o) {
              placedNow = placedNow.filter((id) => id !== o.unplace.piece);
              picked = o.unplace.piece;
            }
          }} />
          {#if chapter<0&&!view.support}
            {#if fieldOpening || ((view.clock.segment==="close-assault" || view.clock.segment==="reserve-release") && !view.pending)}
              <details class="sf-dispatch" data-testid={fieldOpening?"opening-transit":"assault-transit"}>
                <summary>In transit and off-map</summary>
                <OffMap {view} {picked} {onpick} {ticked} {ontick} />
              </details>
            {:else}
              <OffMap {view} {picked} {onpick} {ticked} {ontick} />
            {/if}
          {/if}
          </div>
          <div class="more" aria-hidden="true"><span>More below ▾</span></div>
          {/if}
        </div>
        <LogPanel entries={log} />
      </aside>
    </div>
  {:else if error}
    <p class="status error">The engine failed to load: {error}</p>
  {:else if route.page === "game" && onlineError}
    <p class="status error" role="alert">Game {route.id} could not be opened: {onlineError}.
      {#if known && !account}<a href={SIGN_IN_URL} onclick={rememberPage}>Sign in with Discord</a> ·{/if}
      <a href="/">Start screen</a></p>
  {:else if route.page === "game"}
    <p class="status">Opening game {route.id}…</p>
  {:else if route.page === "join" && known}
    <JoinScreen {account} id={route.id} invite={route.invite} />
  {:else if loaded && inLobby && account}
    <Lobby {account} onback={() => { inLobby = false; me().then((a) => (account = a), () => (account = null)); }} />
  {:else if loaded && !deploying}
    <StartScreen study={()=>study(0)} {autosave} error={loadError} oncontinue={continueAutosave} scenarios={LocalEngine.scenarios()} onnew={begin} onload={loadFile} />
  {:else if !deploying}
    <p class="status">Loading the engine…</p>
  {/if}
</div>

<style>
  .sf-commanders .sf-cap{background:linear-gradient(135deg,#22465a,#112c3d);color:#fff2d5;border-bottom:2px solid #a48147}
  .sf-commanders [data-testid="run"]{position:sticky;bottom:0;z-index:1;box-shadow:0 0 0 6px var(--paper)}
  :global(#app) .sf-guide[data-command] .priority-choice{margin:9px 0 4px}
  :global(#app) .priority-choice :global([data-order="declare-initiative"]){
    min-height:39px;flex:1;font:600 15px var(--body);background:linear-gradient(#ffdb92,#e6b457);color:#172c3a;border:1px solid #f7d187}
  :global(#app) .priority-choice :global([data-testid="initiative-choice"]){font:15px/1.24 var(--body);padding-bottom:4px}
  :global(#app) .sf-guide[data-command] :global([data-testid="next-formation"]){
    background:linear-gradient(#ffd59e,var(--role-ink));color:#132e40;border:1px solid #ffd8a3;font-weight:600;min-height:38px}
  :global(#app) .sf-guide[data-command] :global([data-testid="next-formation"] span:first-child){color:#122e40}
  :global(#app) .sf-guide[data-command] :global([data-testid="next-formation"]:hover),
  :global(#app) .priority-choice :global([data-order="declare-initiative"]:hover){background:#fff0c9}
  :global(#app) .sf-guide[data-command]:has(:global([data-testid="next-formation"])) :global([data-testid="role-actions"]){display:none}
  :global(#app) .sf-guide[data-command] button.staff-secondary{
    color:#f0dfbe;background:#142f43;border:1px solid #b9a67491;padding:7px;margin-top:6px;box-shadow:none}
  :global(#app) .sf-guide[data-command] button.staff-secondary:hover{color:white;border-color:#ffe0a6}
  [data-command="chief"]{--role-ink:#edc578}
  [data-command="logistics"]{--role-ink:#8cd6be}
  [data-command="rear"]{--role-ink:#d9c58c}
  [data-command="air"]{--role-ink:#91d1f8}
  [data-command="front"]{--role-ink:#f6b775}
  :global(#app) .sf-guide[data-command] .duty-button{color:var(--role-ink);font-weight:650}
  .selection-note{padding:7px 10px;background:#fff1c7;color:#382610;border-left:3px solid #ad762a;font:600 14px var(--body)}
  .site-note{display:flex;align-items:center;justify-content:space-between;
    font:600 15px var(--body);color:#ffda83;border-bottom:1px solid #ffda8340}
  .site-note button{padding:4px}
  .site-note button:last-child{font-size:20px}
  .site-note button:hover{text-decoration:underline}
  :global(#app) .panels :global([data-testid][tabindex="-1"]:focus),
  :global(#app) .panels :global(summary:focus){outline:2px solid #ffca68;outline-offset:-2px}
  .sf-guide-title:has(.duty-button) small{white-space:nowrap;letter-spacing:.05em!important}
  .sf-guide-title:has(.duty-button) button{white-space:nowrap}
  .duty-button{display:inline-flex;align-items:center;gap:5px;min-width:0;color:#ffda8e;
    font-size:14px;font-weight:600;text-align:left;text-decoration:none;cursor:pointer}
  .duty-button:focus-visible{outline:2px solid #ffda8e;outline-offset:2px}
  .duty-button span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .duty-button:hover span{text-decoration:underline;text-underline-offset:3px}

  .app {
    display: flex;
    flex-direction: column;
    height: 100vh;
  }
  .body {
    flex: 1;
    min-height: 0;
    display: flex;
  }
  .reader{display:contents}
  .reader.pinned{
    display:flex;flex:0 0 clamp(300px,24vw,390px);min-width:0;min-height:0;flex-direction:column;
    border-right:2px solid #aa905e;background:#112c3d;color:#fff2d6;box-shadow:3px 0 10px #0a18274a;z-index:2
  }
  .reader nav,.bearing{display:flex;align-items:center;gap:5px;padding:5px 7px;background:#0c2332;border-bottom:1px solid #bfa26280}
  .reader nav button{flex:1 0 auto;padding:8px 5px;border-bottom:2px solid transparent;color:#e1e9eb;font:600 15px var(--body)}
  .reader.folded{display:none}
  .reader nav button.fold{flex:0 0 24px;padding-inline:2px;color:#ffdb8e}
  .reader nav button[aria-pressed=true]{color:#ffdb8e;border-color:#f2c46a;background:#1e4052}
  .reader nav button:hover,.bearing button:hover{background:#345361}
  .bearing{font-size:14px;justify-content:space-between;background:#234758}
  .bearing button{padding:4px;color:#ffdc91}
  .commitment{padding:9px;background:#102c40;color:#ffdd99}
  .commitment p{font-size:14px}
  .proposal{display:flex;flex-wrap:wrap;gap:6px;margin:7px 0}
  .proposal button{flex:auto}
  :global(#app) .sf-advice .proposal [data-edit-assignments]{border-color:#f3c672;color:#ffdb97}
  .places{display:flex;flex-wrap:wrap;gap:3px;max-height:100px;overflow:auto;overscroll-behavior:contain;margin-top:5px}
  :global(#app) .sf-advice .places button{padding:5px 7px;font-size:14px;color:#ffdd99}
  .stack-limit{color:#ffdb97;border-left:3px solid #e19449;padding-left:8px}
  @media(max-width:1330px){
    :global(#app) .side .sf-guide .sf-guide-title{gap:5px}
    :global(#app) .side .sf-guide .sf-guide-title:has(.duty-button) small{letter-spacing:0!important;gap:4px;font-size:12px}
    .side .sf-guide-title .duty-button{min-width:76px}
    .duty-button{gap:3px}
  }
  .reader :global(button:focus-visible){outline:2px solid #ee9d22;outline-offset:-2px}
  .board {
    flex: 1;
    min-width: 0;
    min-height: 0;
    position: relative;
  }
  .side {
    width: 340px;
    flex: none;
    display: flex;
    flex-direction: column;
    min-height: 0;
    padding: 0.6rem 0.8rem;
    box-sizing: border-box;
    background: #f4f0e6;
    border-left: 1px solid #d8d1c0;
  }
  /* The panels scroll above the log, which keeps its own strip at the foot. */
  .panels {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }
  /* While the panels run on under the log, a shadowed strip at their foot
     says "More below": a grid cut by the scroll edge is not clipped. The
     strip shows only while there is more to scroll to (a scroll-state
     query; without one, the browser's own scrollbar is the cue). */
  .panels {
    container-type: scroll-state;
    scrollbar-gutter: stable;
  }
  .more {
    display: none;
    position: sticky;
    bottom: 0;
    pointer-events: none;
  }
  @container scroll-state(scrollable: bottom) {
    .more {
      display: block;
      height: 26px;
      margin-top: -26px;
      background: linear-gradient(rgba(244, 240, 230, 0), #f4f0e6 70%);
      box-shadow: 0 -1px 0 rgba(31, 42, 51, 0.25) inset;
      text-align: center;
    }
    .more span {
      position: relative;
      top: 6px;
      padding: 1px 8px;
      border-radius: 9px;
      background: #1f2a33;
      color: #f2efe6;
      font: 600 11px system-ui, sans-serif;
    }
  }
  .side :global(.log) {
    flex: none;
    height: 28%;
    min-height: 120px;
    margin-top: 0.6rem;
  }
  /* Narrow screens: the panel goes under the map and the page scrolls. */
  @media (max-width: 760px) {
    .app {
      height: auto;
      min-height: 100vh;
    }
    .body {
      flex-direction: column;
    }
    .board {
      height: 60vh;
      flex: none;
    }
    .side {
      width: auto;
      display: block;
      border-left: none;
      border-top: 1px solid #d8d1c0;
    }
    .panels {
      overflow: visible;
    }
    .side :global(.log) {
      height: 40vh;
    }
  }
  .status {
    padding: 1rem;
    font: 15px system-ui, sans-serif;
  }
  .panel {
    font: 14px/1.35 system-ui, sans-serif;
    color: #1b1b1b;
    padding: 0.5rem 0.6rem;
    margin-bottom: 0.6rem;
    border-radius: 4px;
  }
  .panel h2 {
    margin: 0 0 0.3rem;
    font-size: 15px;
  }
  .panel p {
    margin: 0;
  }
  .panel.online {
    background: #e9e4d8;
    border: 1px solid #b9b2a2;
  }
  .panel.online p + p {
    margin-top: 0.3rem;
  }
  .panel.over {
    background: #e9e4d8;
    border: 1px solid #b9b2a2;
  }
  .panel button {
    font: inherit;
    padding: 0.2rem 0.5rem;
    background: #1f2a33;
    color: #f2efe6;
    border: 1px solid #0f161c;
    border-radius: 4px;
    cursor: pointer;
  }
  .error {
    color: #a4161a;
  }
</style>
