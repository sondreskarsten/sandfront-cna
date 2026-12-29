// The native command clock suspends land play, sequences support windows,
// records orders and draws the v1 dice. Modules still resolve their effects here.
(() => {
'use strict'
const {parse, stringify:json}=JSON
const phases={
 training:['training','Commonwealth training','17.3','Assign instructors at training centres. Keep trainees stationary for six stages to raise morale.'],
 works:['works','Field engineering','24.0','Assign builders and stores. Workers must remain in place without spending CP for a full stage.'],
 production:['production','Production planning','20.0','Allocate replacement points and plan shipping to the front.'],
 replacement:['production','Unit replacements','20.4','Assign trained replacements to formations below strength.'],
 drafts:['production','Replacement transport','20.46','Move trained replacements to their receiving units.'],
 'air-plan':['air','Strategic air assignment','41.0','Set squadrons aside for Malta and the convoy lanes. They fly no land support this game turn.'],
 'strategic-air':['air','Strategic air planning','33.0','Assign strategic missions before the convoys sail.'],
 convoys:['convoys','Naval convoys','56.0','Plan the supply run and search the shipping lanes.'],
 'axis-rail':['logistics','Captured railway','54.43','Run trains on held track during naval convoys. This window opens once per game turn.'],
 lanes:['convoys','Convoy lanes','41.65','Assign aircraft to the lanes with a located convoy. The missions resolve after both sides finish.'],
 stores:['logistics','Stores and rations','51.0','Check supply levels for the new turn. Rationing affects movement.'],
 logistics:['logistics','Supply distribution','54.0','Check water, ammunition and fuel. Select a depot or a formation on the map to narrow the list.'],
 harbour:['convoys','Harbour works','55.0','Inspect the ports and assign engineers before unloading.'],
 coastal:['convoys','Coastal shipping','55.0','Arrange local cargo runs along the coast, or carry Commonwealth troops from port to port.'],
 arrivals:['convoys','Ports and arrivals','55.0','Unload incoming cargo and arrange coastal shipping.'],
 air:['air','Land support air','39.0','Select a target and assign aircraft. The missions resolve after both sides finish.'],
 scramble:['air','Scramble','40.3','The counters are down. Send each squadron that waits for a scramble at one enemy hex in reach, or keep it on the ground. Once they are up, say how the planes over each hex fight.'],
 'truck-repair':['logistics','Truck repairs','22.23','Allocate available maintenance crews to damaged vehicles.'],
 convoy:['logistics','Truck transport','53.0','Dispatch cargo to the front and manage transport.'],
 maintenance:['air','Aircraft maintenance','38.0','Check returns and prepare your air groups for the next turn.']
}
const sides=['axis','cw']
const organises=phase=>['replacement','training','logistics','works','harbour'].includes(phase)
const postpones=id=>id==='later'||id==='after-reorganisation'
const at=p=>p?.location?.hex
const bad=(reason,rule='48.0')=>json({illegal:{case:rule,reason}})
const check=(x,msg)=>{if(!x)throw Error(msg)}
const training={
   options:c=>globalThis.SandProduction.trainingOptions?.(c)||[],
   act:(c,id)=>globalThis.SandProduction.trainingAct(c,id),
   summary:c=>globalThis.SandProduction.trainingSummary(c)
}
const mod=name=>({training,works:globalThis.SandWorks,air:globalThis.SandAir,logistics:globalThis.SandLogistics,production:globalThis.SandProduction,convoys:globalThis.SandConvoys})[name]
function units(view,ids) {
 const all=new Set(ids), children=Object.values(view.pieces).filter(p=>p.attached_to)
 let n
 do{
   n=all.size
   for(const p of children)if(all.has(p.attached_to)&&at(p)===at(view.pieces[p.attached_to]))all.add(p.id)
 }while(n!==all.size)
 return [...all]
}
function readingChoices(naval,readings){
  check(typeof naval==='boolean','Choose the Axis rail timing before deployment.')
  check(readings && Object.getPrototypeOf(readings)===Object.prototype &&
    Object.values(readings).every(value=>typeof value==='boolean'),'Choose true or false for each campaign reading.')
  return JSON.stringify(readings)
}
function bind(Native,map){
 globalThis.SandLogistics.bind(Native)
 return class CampaignGame {
  constructor(raw,state){this.raw=raw;this.restore(state);this.refreshCommand();this._view=null;this.report=[];this.effects=[]}
  // Historical orders and samples replay through newGame. Fresh Land
  // campaigns opt into the supply movement charge before deployment.
  static newGame(...args){return Native.newGame(...args)}
  static landWithMonthlyTransport(scenario,seed,attached=false){return Native.landWithMonthlyTransport(scenario,seed,attached)}
  static landWithSupplyFuel(scenario,seed){return Native.landWithSupplyFuel(scenario,seed)}
  static landWithAttachedTrucks(scenario,seed){return Native.landWithAttachedTrucks(scenario,seed)}
  static combinedGame(scenario,seed){
    const raw=Native.combinedGame(scenario,seed)
    return new this(raw,{scenario,pins:[],ready:false})
  }
  static combinedWithReadings(scenario,seed,naval,readings={}){
    const raw=Native.combinedWithReadings(scenario,seed,naval,readingChoices(naval,readings))
    return new this(raw,{scenario,pins:[],ready:false})
  }
  // §60.37 for new starts. Keep existing readings-aware replays on their
  // original command clock, including recordings still in deployment.
  static combinedWithOpening(scenario,seed,naval,readings={}){
    const raw=Native.combinedWithOpening(scenario,seed,naval,readingChoices(naval,readings))
    return new this(raw,{scenario,pins:[],ready:false})
  }
  static combinedCampaign(scenario,seed,naval=true,readings={}){
    const raw=Native.combinedCampaign(scenario,seed,naval,readingChoices(naval,readings))
    return new this(raw,{scenario,pins:[],ready:false})
  }
  static combinedWithRail(scenario,seed,naval){
    check(typeof naval==='boolean','Choose the Axis rail timing before deployment.')
    const raw=Native.combinedWithRail(scenario,seed,naval)
    return new this(raw,{scenario,pins:[],ready:false})
  }
  static scenarios(){return Native.scenarios()}
  static turnSequence(logistics,air){return Native.turnSequence(logistics,air)}
  static rulesCommit(){return Native.rulesCommit()}
  static load(snapshot){
    const head=parse(snapshot),data=head.sandfront
    if(!data && !head.combined)return Native.load(snapshot)
    const fresh=[]
    check(head.combined===true && data?.version===1 && Array.isArray(data.pins),'Invalid campaign state.')
    if(data.ready&&data.convoys)data.convoys.escorts??={}
    if(data.ready)for(const key of ['air','logistics','convoys'])check(mod(key).validate(data[key])!==false,'Invalid '+key+' record.')
    if(data.ready){
      for(const [k,none] of [['works',[]],['training',{}],['raids',{}]])if(!data[k]){data[k]=none;fresh.push(k)}
      if(data.queue?.some(w=>w.phase==='axis-rail')){
        const marks=Object.entries(data.logistics.axis.applied)
        check(!marks.some(([key,value])=>key.startsWith('axis-rail/'+head.clock.game_turn+'.')&&value==='done'),
          'Axis railway already closed this game turn.')
      }
      mod('works').validate(data.works)
      check(globalThis.SandRaids?.validate(data.raids)!==false,'Invalid raid record.')
      mod('production').validateTraining?.(data.training)
    }
    const raw=Native.load(snapshot)
    try{
      const {version,group,queue,actions,rng,...modules}=data
      const game=new this(raw,modules)
      for(const k of fresh)game.state[k]=data[k]
      if(data.ready){
        check(game.production===!!data.production,'Invalid production record.')
        if(game.production)check(mod('production').validate(data.production)!==false,'Invalid production record.')
        game.sync()
        if(game.trainWindow)game.refreshCommand()
        game.presentation()
      }
      return game
    }catch(e){raw.free();throw e}
  }
  refreshCommand(){
    const {queue,group,production,reorganised,navalRail,hungerByHex,trains,trainWindow}=parse(this.raw.campaignStatus())
    this.trainWindow=trainWindow??(queue[0]?.phase==='axis-rail'&&queue[0].started)
    this.navalRail=!!navalRail
    this.hungerByHex=!!hungerByHex
    this.trains=trains||[]
    this.reorganised=!!reorganised
    // Passing a support window can change whose secrets are visible
    // without moving a counter or emitting a board event (§3.61).
    if(this.state.queue?.[0]?.side!==queue[0]?.side)this._view=null
    this.state.group=group;this.state.queue=queue;this.production=production
  }
  free(){this.raw.free();this._view=null}
  logSize(){return this.raw.logSize()}
  // Native snapshots preserve u64 seeds without parsing the entire campaign
  // log for each trial. Both append-only histories are immutable here.
  fork(){
    const g=new this.constructor(this.raw.fork(),this.snapshot())
    g.pinned=this.pinned
    return g
  }
  // These records belong to the native game, whose fork copies them.
  snapshot(){return Object.fromEntries(Object.entries(this.state).map(([k,v])=>[k,mod('logistics').records.includes(k)?null:structuredClone(v)]))}
  restore(state){
    this.state=state;this.records={}
    for(const name of mod('logistics').records)if(name in state)this.adopt(name)
  }
  adopt(name){
    const record=name==='works'?null:mod('logistics').live(this,name)
    Object.defineProperty(this.state,name,{enumerable:true,configurable:true,get:()=>record||mod('logistics').live(this,name),
      set:value=>{this.raw.supplyLoad(name,json(value));this.records={}}})
  }
  get current(){return this.state.queue[0]}
  get board(){
    if(!this._view){
      const text=this.raw.view()
      this._view=parse(text)
      mod('logistics').board(this._view,text)
    }
    return this._view
  }
  get ply(){return this.raw.campaignCount()}
  save(){
    const {group,queue,scenario,...modules}=this.state
    for(const name of mod('logistics').records)if(name in modules)modules[name]=null
    return this.raw.campaignSave(json(modules))
  }
  ctx(custom={}){
    const self=this, s=this.state, view=this.board,c=view.clock
    const ctx={navalRail:this.navalRail,hungerByHex:this.hungerByHex,shippingWindows:true,crews:true,scenario:s.scenario,group:s.group,view,map,
      turn:c.game_turn,stage:c.stage,phase:c.phase,side:view.to_act,
      raids:s.raids,training:s.training,works:s.works,air:s.air,logistics:s.logistics,convoys:s.convoys,production:s.production,...this.current,...custom,
      airLandable(id,h,drop){return self.raw.airLandable(id,h,!!drop)},
      raidAllowed(id,cp){return self.raw.raidAllowed(id,cp)},
      raiderWay(id,h){return self.raw.raiderWay(id,h)},
      raiderWatched(id,h){return self.raw.raiderWatched(id,h)},
      patrols(side){return self.raw.patrols(side)},
      raidGuard(h,side){return self.raw.raidGuard(h,side)},
      seaLandable(id,h){return self.raw.seaLandable(id,h)},
      commandoLanding(id,h){return self.raw.commandoLanding(id,h)},
      worksAllowed(h,side=ctx.side){return self.raw.worksAllowed(h,side)},
      roll(max=6){return self.raw.campaignRoll(max)},
      emit(text){self.report.push({campaign:String(text)})},
      effect(effect){
        const {piece,kind,amount=1}=effect
        const terrain=['fortification','bombed','dummy','road','railroad','road-repair','rail-repair','road-build','rail-build','stop-work'].includes(kind)
        const unseen=['ground-support','dismiss-ground-support','drive-ground-support','lose-raider','intercept','raider-back'].includes(kind)
        check((terrain?!!effect.hex:unseen||view.pieces[piece]||ctx.view.pieces[piece]) && Number.isInteger(amount)&&amount>=0,'Invalid campaign effect')
        if(kind==='pin'){if(!s.pins.includes(piece))s.pins.push(piece)}
        else if(kind==='ammo'||kind==='fuel'){
          const p=view.pieces[piece]
          mod('logistics').deposit({...ctx,side:p.side},at(p),{[kind]:amount})
        }else if(amount||['motorise','rebuild','refit','marsh'].includes(kind)){
          // Zero dismounts riders, places an HQ cadre, starts a refit or
          // asks the engine to check for capture in a marsh.
          self.effects.push({piece,kind,amount,weapon:effect.weapon,hex:effect.hex,side:effect.side,cpa:effect.cpa})
        }
      }
    }
    return ctx
  }
  // A native loss chooses the counter's next actual weapon and cleans up
  // attachments. Never change a piece's TOE by editing its display record.
  flush(){
    if(!this.effects.length)return
    this.report.push(...parse(this.raw.resolveSupport(json(this.effects))))
    const network=this.effects.some(e=>/^(road|rail)/.test(e.kind))
    this.effects=[];this._view=null
    if(network)mod('logistics').refresh?.(this.ctx())
  }
  sync(){
    if(!this.state.ready)return
    const s=this.state,c=this.board.clock
    const {changed,pinned}=mod('logistics').risk(this.ctx({phase:c.phase,turn:c.game_turn,stage:c.stage}),s.pins,s.committed||[])
    this.pinned=pinned
    if(changed)this._view=null
  }
  setup(){
    const s=this.state
    for(const k of ['air','logistics','convoys']){
      const record=mod(k).create(this.ctx({side:'axis',phase:'setup'}))
      this.adopt(k);s[k]=record
    }
    if(this.production){
      const record=mod('production').create(this.ctx({side:'axis',phase:'setup'}))
      this.adopt('production');s.production=record
    }
    for(const [k,none] of [['works',[]],['training',{}],['raids',{}]]){
      this.adopt(k);s[k]=none
    }
    s.ready=true
    this.flush();this.sync()
  }
  transitions(before){
    if(this.board.over){this.sync();return}
    const a=before?.clock,c=this.board.clock,s=this.state
    const first=!s.ready
    if(first)this.setup()
    if(!['force-assignment','anti-armour','close-assault'].includes(c.segment))delete s.committed
    if(first||a.game_turn!==c.game_turn||a.stage!==c.stage){
      if(!first){
        for(const side of sides)mod('convoys').closeStage?.(this.ctx({side,turn:a.game_turn,stage:a.stage,phase:'close',view:before}))
        mod('production').closeStage?.(this.ctx({side:'cw',turn:a.game_turn,stage:a.stage,phase:'training',view:before}))
        this.construction(before,false)
        this.flush()
      }
      s.pins=[]
    }
    // Work that is done serves from the next construction segment (24.11).
    if(!first&&a.phase!==c.phase&&c.phase==='organisation'){
      this.construction(before,true)
      this.flush()
    }
    this.advance()
  }
  construction(before,finish){
    const s=this.state
    if(s.works.length)mod('works').complete(this.ctx(),before,s.pins,finish)
    for(const side of sides)mod('logistics').completeWorks?.(this.ctx({side}),before,s.pins,finish)
    for(const side of sides)mod('air').completeWorks?.(this.ctx({side}),before,s.pins,finish)
  }
  beforeArrivals(){
    if(this.reorganised&&this.state.queue.length===1)
      return this.ctx({phase:'organisation',side:this.board.to_act})
  }
  note(events,before){
    const list=parse(events)
    if(!list.length)return
    this.report.push(...list);this._view=null
    // A counter replaced in phase D carries its supply record with it,
    // even when that phase follows an order in a deferred segment.
    if(before)mod('logistics').landEvents(before,list,this.board)
  }
  choices(){
    if(!this.current)return []
    const ctx=this.ctx(), m=mod(phases[ctx.phase][0])
    const opts=m.options(ctx)||[]
    if(this.trainWindow && (ctx.phase==='axis-rail' || (!ctx.logistics.axis.plot &&
       ctx.logistics.axis.applied?.['convoy/'+ctx.turn+'.'+ctx.stage]!=='done'))){
      // Land checks stacking and the path. The ledger also knows which
      // direction freight and trucks took in this same naval window.
      for(const from of new Set(this.trains.map(x=>x.from))){
        const runs=this.trains.filter(x=>x.from===from)
        const open=m.call(ctx,'land.railStops',[from,runs.map(x=>x.hex)])
        for(const [i,run] of runs.entries()){
          if(!open[i])continue
          if(!run.riders){opts.push(run);continue}
          const units=run.riders.map(id=>ctx.view.pieces[id]?.name||id).join(' + ')
          opts.push({...run,title:units+' · '+from+' → '+run.hex})
        }
      }
    }
    // Work may be stopped at any time (24.16), in a window that opens anyway.
    if(opts.length&&ctx.phase!=='works')opts.push(...mod('works').stops(ctx))
    // The segments of the organisation phase go in any order (48.0).
    if(opts.length&&organises(ctx.phase)){
      const {queue}=this.state,side=this.current.side,after=queue.slice(1).findIndex(w=>!organises(w.phase))
      if(queue.slice(1,after<0?undefined:after+1).some(w=>w.side===side))
        opts.push({id:'later',title:'Do this segment later',detail:'After your other segments of this phase · §48.0',priority:-20,section:'Order of play'})
      if(this.board.clock.phase==='organisation'&&!this.reorganised)
        opts.push({id:'after-reorganisation',title:'Do this after the reorganisation',detail:'Attach and detach units first · §48.0',priority:-21,section:'Order of play'})
    }
    const ids=new Set()
    for(const item of opts){
      check(item && typeof item.id==='string'&&item.id!=='end'&&!ids.has(item.id),'Duplicate '+ctx.phase+' order '+item?.id)
      ids.add(item.id)
    }
    return opts.slice().sort((a,b)=>(b.priority||0)-(a.priority||0))
  }
  advance(){
    this.refreshCommand()
    // Skipped phases still receive their mandatory bookkeeping.
    while(this.current){
      const item=this.current,m=mod(phases[item.phase][0])
      if(!item.started){
        if(item.phase==='arrivals'&&(this.state.production||mod('production').trainingOptions))mod('production').arrivals(this.ctx())
        if(item.phase==='logistics')mod('air').deliver?.(this.ctx())
        m.begin?.(this.ctx());this.raw.campaignWindow(true);this.refreshCommand();this.flush()
      }
      // A purchase can enable troop trains immediately.
      if(this.trainWindow){this.sync();this.refreshCommand()}
      if(this.choices().length)break
      m.finish?.(this.ctx());this.flush()
      const before=this.beforeArrivals()
      this.note(this.raw.campaignWindow(false),before);this.refreshCommand()
    }
    this.sync()
  }
  raids(){
    const v=this.board
    if(this.current||v.over||v.clock.phase!=='movement-combat')return []
    if(v.pending&&v.clock.segment!=='retreat-before-assault')return []
    return globalThis.SandRaids?.options(this.ctx())||[]
  }
  presentation(){
    const v=this.board
    const result={...v,combined:true}
    if(!this.state.ready)return result
    const item=this.current
    if(item){
      const [key,title,rule,hint]=phases[item.phase], ctx=this.ctx()
      const commands=this.choices()
      result.to_act=item.side
      result.support={phase:item.phase,turn:item.turn,stage:item.stage,key,title,rule,hint,
        lines:mod(key).summary(ctx),commands}
      if(item.phase==='convoys'&&item.side==='axis'&&item.lastSide){
        result.support.rule='60.37'
        result.support.hint='Book cargo for turns 1 and 2 before assigning aircraft. Finishing locks the turn 1 cargo.'
      }
      if(key==='air'){
        const a=ctx.air[ctx.side]
        result.support.target=a.target
        result.support.routes=a.orders.flatMap(o=>{
          const base=a.squadrons.find(q=>q.id===o.id)?.base
          const stops=[base,...(o.via||'').split(' '),o.h].filter(Boolean)
          return stops.slice(1).flatMap((to,i)=>to===stops[i]?[]:[{from:stops[i],to,mission:o.mission}])
        })
      }
    }
    if(!item&&v.clock.phase==='movement-combat')result.raids=this.raids()
    if(!item&&(v.patrol_options||v.dummy_tank_options)){
      const [patrols,dummies]=mod('logistics').call(this.ctx({side:v.to_act}),'land.field',[v.patrol_options||[],v.dummy_tank_options||[]])
      if(v.patrol_options)result.patrol_options=patrols
      if(v.dummy_tank_options)result.dummy_tank_options=dummies
    }
    const side=result.to_act
    if(side){
      result.lanes=this.lanes(side)
      result.harbours=(this.state.convoys?.ports||[]).filter(p=>p.owner===side&&p.damage+p.blocked+p.mines>0)
        .map(({name,hex,max,damage,blocked,mines})=>({name,hex,level:Math.max(0,max-damage-blocked-mines),max,mined:mines>0,blocked:blocked>0}))
      const s=this.state,log=s.logistics[side]
      result.field={markers:[],units:{},pins:s.pins,damage:mod('works').markers(this.ctx({side}))}
      const markers=new Map()
      function marker(hex,key,n){
        if(!/^[A-EM]\d{4}$/.test(hex)||!n)return
        if(!markers.has(hex))markers.set(hex,{hex})
        const item=markers.get(hex);item[key]=(item[key]||0)+n
      }
      for(const [hex,d] of Object.entries(log.dumps)){
        marker(hex,'dump',(d.ammo||0)+(d.water||0)+(d.fuel||0)+(d.stores||0))
        for(const k of ['ammo','water','fuel','stores'])marker(hex,k,d[k])
        // Amber stock is part of the displayed total. The convoy reserve
        // excludes fresh arrivals until the next logistics phase.
        const site=markers.get(hex)
        if(site&&result.support?.phase==='convoy'){
          if(log.loose?.[hex])site.loose=true
          for(const k of ['ammo','water','fuel','stores']){
            const n=Math.min(d[k]||0,log.received?.[hex]?.[k]||0)
            if(n>0)(site.received??={})[k]=n
          }
        }
      }
      for(const t of log.trucks||[])marker(t.hex,'truck',t.count)
      const ctx=this.ctx({side})
      const ready=mod('air').readiness(ctx)
      s.air[side].squadrons.forEach((f,i)=>marker(f.base,'air',ready[i]))
      result.field.markers=[...markers.values()]
      for(const [id,unit] of Object.entries(log.units||{})){
        if(v.pieces[id]?.side!==side)continue
        const {ammo,fuel,water,stores,dry,short}=unit
        result.field.units[id]={ammo,fuel,water,stores,dry:dry||Number(!!unit.engineDry),short}
      }
    }
    return result
  }
  // Deliberately generated only on request. A model can query a small page
  // of a single roster without receiving the opponent's stock or orders.
  coastal(){
    // Only the acting Axis commander can request this projection. Never
    // expose either side's orders or allow the renderer to mutate a port.
    const side=this.current?.side||this.board.to_act
    if(side!=='axis'||this.board.over||!this.state.ready)return null
    const {ships,ports}=this.state.convoys
    return structuredClone({
      ships:ships.map(({id,hex,kind,cp,amount,to,remaining,travelled})=>({id,hex,kind,cp,amount,to,remaining,travelled})),
      ports:ports.map(({name,hex,hexes,owner,max,damage,blocked,mines,tons,used})=>({name,hex,hexes,owner,max,damage,blocked,mines,tons,used}))
    })
  }
  // What the acting side has under way from one place to another over more
  // than one stage: where from, where to, and how far along. Nothing here
  // places a ship or a column between the two; no rule does.
  journeys(){
    const v=this.board,side=this.current?.side||v.to_act,s=this.state
    if(!side||v.over||!s.ready)return null
    const c=this.ctx({side}),turn=v.clock.game_turn,list=[]
    const {ships,ports,sailing,scheduled}=s.convoys
    const port=h=>ports.find(p=>p.hex===h||p.hexes?.includes(h))
    if(side==='axis'){
      for(const x of ships)if(x.to&&x.remaining>0)list.push({kind:'ship',id:x.id,from:x.hex,to:x.to,
        origin:port(x.hex)?.name||x.hex,port:port(x.to)?.name||x.to,done:x.travelled||0,total:(x.travelled||0)+x.remaining,unit:'CP',cargo:x.amount?x.kind:null})
      const lanes=at=>new Map(mod('convoys').lanes(c,at).map(l=>[l.lane,l]))
      const now=lanes(turn)
      for(const x of sailing||[]){
        const l=now.get(x.lane)
        if(l)list.push({kind:'convoy',id:'lane '+x.lane,from:null,to:l.hex,origin:l.origin,port:l.port,stage:x.stage,turn})
      }
      for(const plan of Object.values(scheduled||{})){
        // The September sailing can be booked for this turn before it
        // actually sails. Sailing removes that plan from the schedule.
        if(plan.turn<turn)continue
        const then=lanes(plan.turn)
        for(const x of plan.orders||[]){
          const l=then.get(x.lane)
          if(l)list.push({kind:'convoy',planned:true,id:'lane '+x.lane,from:null,to:l.hex,origin:l.origin,port:l.port,stage:x.stage,turn:plan.turn})
        }
      }
    }
    for(const t of s.logistics[side].trucks){
      const q=t.transit
      if(!q||t.count<=0)continue
      list.push({kind:'trucks',id:t.id,from:t.hex,to:q.to,origin:t.hex,done:q.elapsed||0,total:q.length||0,unit:'stages',
        left:q.left,held:!!q.hold,returning:!!q.returning,count:t.count})
    }
    for(const x of s.production?.[side]?.incoming||[]){
      const l=x.lane?mod('convoys').lanes(c,x.due).find(r=>r.lane===x.lane):null
      const to=x.hex||l?.hex
      if(to)list.push({kind:'arrival',id:x.id,from:null,to,origin:l?.origin||null,port:l?.port||null,stage:x.stage,turn:x.due,count:x.n})
    }
    const step=(turn-1)*3+v.clock.stage
    for(const x of s.production?.[side]?.stocks||[]){
      if(!x.transit||!(x.ready>step)||!x.hex)continue
      list.push({kind:'arrival',id:x.id,from:null,to:x.hex,origin:null,port:null,stage:(x.ready-1)%3+1,turn:Math.floor((x.ready-1)/3)+1,count:x.n})
    }
    for(const x of s.production?.[side]?.returning||[])
      list.push({kind:'arrival',id:x.id,from:null,to:null,origin:null,port:null,stage:x.stage,turn:x.due,count:x.n})
    for(const w of s.logistics[side].wrecks||[]){
      if(!w.towRoad||!(w.count>0))continue
      list.push({kind:'tow',id:w.type,from:null,to:null,origin:null,port:'Tripoli',left:w.towRoad.left+1,count:w.count})
    }
    for(const p of Object.values(v.pieces||{})){
      const q=p.side===side?p.location?.transit:null
      if(q)list.push({kind:'unit',id:p.name||p.id,from:null,to:null,origin:q.from,port:q.to,done:q.done,unit:'stages'})
    }
    for(const [points,left] of v.prisoners_off_map?.[side]||[])
      list.push({kind:'prisoners',id:'prisoners',from:null,to:null,origin:null,port:null,left,count:points})
    // Keep the replacement ID for grouping. Only send its public catalogue name.
    const products=new Map()
    for(const j of list)if(j.kind==='arrival'){
      if(!products.has(j.id)){
        const row=mod('production').product(j.id)
        const nation=row?.nation==='it'?'Italian ':row?.nation==='de'?'German ':''
        products.set(j.id,row?.name?nation+row.name:null)
      }
      if(products.get(j.id))j.product=products.get(j.id)
    }
    return structuredClone({side,list,pipe:Object.keys(s.logistics[side].pipe||{}).filter(h=>s.logistics[side].pipe[h])})
  }
  // The convoy lanes as the acting side may know them (56.1, 41.6, 42.5).
  // A lane has no hex: it is a number, two ports and what is planned or known
  // on it. The Axis sees its own plan and cover and a search it had to answer
  // (42.53); the Commonwealth sees its own searches and assignments, never cargo.
  lanes(side){
    const v=this.board,s=this.state
    if(!side||v.over||!s.ready||!s.convoys)return []
    const c=this.ctx({side}),turn=v.clock.game_turn,sea=s.convoys,axis=side==='axis'
    const sum=list=>(list||[]).reduce((n,f)=>n+(f.count||0),0)
    const sized=r=>['small','medium','large'].includes(r)
    return mod('convoys').lanes(c,turn).map(l=>{
      const row={lane:l.lane,origin:l.origin,port:l.port,hex:l.hex||null}
      const report=sea.reports?.[l.lane]
      if(axis){
        row.planned=Object.values(sea.scheduled||{}).filter(p=>p.turn>=turn)
          .flatMap(p=>(p.orders||[]).filter(o=>o.lane===l.lane).map(o=>({turn:p.turn,stage:o.stage})))
        row.sailing=(sea.sailing||[]).filter(o=>o.lane===l.lane).map(o=>o.stage)
        row.cover=sum(sea.patrols?.[l.lane])
        row.searched=sized(report)?'located':report==='empty'?'searched':null
      }else{
        row.searched=report||null
        row.cover=sum(sea.escorts?.[l.lane])
      }
      row.attacked=!!sea.raids?.[l.lane]
      return row
    })
  }
  // How far this side's aircraft fly to each lane, by the chart of 56.18, and
  // for the Axis the guns of its own convoys (56.16). Asked for by the order
  // panel and not part of the view.
  reaches(side){
    const lanes=this.lanes(side)
    if(!lanes.length)return []
    const found=new Map(mod('convoys').laneReach(this.ctx({side}),this.board.clock.game_turn).map(r=>[r.lane,r]))
    return lanes.map(({lane,origin,port})=>({origin,port,...found.get(lane)}))
  }
  situation(){
    const v=this.board,side=this.current?.side||v.to_act,s=this.state
    check(side&&s.ready&&!v.over,'Field reports require an active combined game after deployment.')
    const l=s.logistics[side],a=s.air[side],c=this.ctx({side}),air=mod('air')
    const pages={ground:[],supplies:[],transport:[],air:[],works:[]}
    const place=new Map()
    for(const p of map.places)for(const h of [p.hex,...(p.hexes||[])])place.set(h,p.name)
    const add=(tab,hex,title,detail,label,alert=false,id=undefined)=>{
      pages[tab].push({hex,place:place.get(hex),title,detail,label,alert:!!alert,id})
    }
    const cargo=r=>['stores','ammo','fuel','water'].map(k=>(r?.[k]||0)+' '+k).join(' · ')
    const total=r=>['stores','ammo','fuel','water'].reduce((n,k)=>n+(r?.[k]||0),0)
    const stocks={fuel:0,ammo:0,stores:0,water:0}
    let aircraft=0,ready=0,trucks=0
    for(const p of Object.values(v.pieces)){
      const h=at(p)
      if(!h||p.side!==side||!['combat','hq'].includes(p.kind))continue
      const r=l.units[p.id]||{},flags=mod('logistics').restrictions(c,[p.id])
      const problems=[s.pins.includes(p.id)&&'Pinned',flags.noMove&&'No move',flags.noAmmo&&'No ammo',
        flags.noAssault&&!flags.noAmmo&&!flags.noMove&&'No assault',r.half&&'Half rations',p.status==='in-training'&&'In training'].filter(Boolean)
      const grade=p.morale!=null?' · morale '+p.morale+(p.max_morale!=null&&p.max_morale>p.morale?'/'+p.max_morale:''):''
      add('ground',h,p.name||p.abbreviation||p.id,p.toe+' TOE · '+p.cp_spent+' CP spent'+grade+' · '+(r.ammo||0)+' ammo · '+(r.fuel||0)+' fuel carried',
        problems.join(' / ')||(p.attached_to?'Attached':'In position'),problems.length,p.id)
    }
    for(const [h,stock] of Object.entries(l.dumps)){
      const n=total(stock)
      if(!n)continue
      for(const k of Object.keys(stocks))stocks[k]+=stock[k]||0
      add('supplies',h,place.get(h)||h,cargo(stock),n+' stock')
    }
    for(const t of l.trucks){
      if(t.count<=0)continue
      trucks+=t.count
      const parent=t.attached&&v.pieces[t.attached]
      const title=t.id+' · '+t.count+' '+t.type+' truck'+(t.count===1?'':'s')
      add('transport',t.hex,title,(parent?'With '+(parent.name||t.attached)+' · ':'')+t.fuel+' vehicle fuel · '+(total(t.cargo)?cargo(t.cargo):'Empty'),
        t.transit?'In transit':t.attached?'Attached':t.cp+' CP spent',false,t.id)
    }
    const readiness=air.readiness(c)
    for(const [i,q] of a.squadrons.entries()){
      if(!q.qty)continue
      const n=readiness[i]
      aircraft+=q.qty;ready+=n
      add('air',q.base,q.id+' · '+globalThis.SimData.aircraft.aircraft[q.model].name,
        q.fuelled+' fuelled · '+q.armed+' armed · '+q.flying+' flying',n+' / '+q.qty+' ready',!n,q.id)
    }
    // A single engineering order may occupy as many as three sites. Count
    // orders once here and report their remaining work at every affected site.
    const engineering=s.works.filter(task=>task.side===side)
    const tasks={'road-repair':'Restore road','road-build':'Finish road','rail-repair':'Restore rail',
      'rail-build':'Extend rail',railroad:'Demolish rail',pipeline:'Extend pipeline','rail-pipeline':'Repair rail pipeline'}
    for(const task of engineering)for(const h of task.sites){
      const duration=task.left+' stage'+(task.left===1?'':'s')+' left'
      add('works',h,tasks[task.kind]||'Field engineering',duration+' · '+task.sites.join(', '),'Under way')
    }
    const marks=mod('works').markers(c)
    for(const m of marks){
      const cuts=[m.road&&'Road reduced to track',m.rail&&'Rail line cut',m.closed&&'Workshop closed'].filter(Boolean)
      if(cuts.length)add('works',m.hex,cuts.join(' · '),place.get(m.hex)||m.hex,'Damaged',true)
    }
    for(const [h,project] of Object.entries(v.projects||{}))if(project.side===side)
      add('works',h,project.item?.replaceAll('-',' ')||'Construction',project.stages+' completed stages','Under way')
    for(const [h,type] of Object.entries(v.repair_sites?.[side]||{}))add('works',h,'Repair facility',place.get(h)||h,type==='major'?'Major':'Temporary')
    for(const rows of Object.values(pages))rows.sort((a,b)=>Number(b.alert)-Number(a.alert)||(a.hex||'').localeCompare(b.hex||'')||a.title.localeCompare(b.title))
    // §20.4. Use the same acting side and support clock as the order panel.
    // A game without a production ledger has no pool figures to report.
    const production=s.production?{production:mod('production').summary(c)}:{}
    return {side,turn:c.turn,stage:c.stage,stocks,trucks,aircraft,ready,pages,engineeringProjects:engineering.length,...production}
  }
  view(){return json(this.presentation())}
  placements(piece){return this.raw.placements(piece)}
  fuelSources(){return '[]'}
  routeQuotes(side,pieces,moves,forced){
    const details=this.state.ready&&!forced&&side===this.board.to_act
    const data=mod('logistics').call(this.ctx({side}),'land.affordable',[pieces,moves,forced,details])
    return Array.isArray(data)?{routes:data}:data
  }
  reachable(side,ids,purpose){
    if(this.current)return json({ok:[]})
    const options=parse(this.raw.reachable(side,ids,purpose))
    if(purpose==='rail'&&options.ok){
      const from=at(this.board.pieces[parse(ids)[0]])
      const open=mod('logistics').call(this.ctx({side}),'land.railStops',[from,options.ok.map(r=>r.hex)])
      options.ok=options.ok.filter((r,i)=>open[i])
      return json(options)
    }
    const forced=purpose==='forced-retreat'
    if(!options.ok?.length||!forced&&!['move','react','retreat-before-assault'].includes(purpose))return json(options)
    // Match retreat_in_parts (§9.35). A subset moves in the requested order.
    // The full stack keeps the original debit order, even if selected in reverse.
    const selected=parse(ids)
    let pieces
    if(forced){
      const ordered=this.board.pending['forced-retreat'].pieces.filter(id=>at(this.board.pieces[id]))
      pieces=selected.length&&ordered.some(id=>!selected.includes(id))?selected:ordered
    }else pieces=units(this.board,selected)
    const quote=this.routeQuotes(side,pieces,options.ok,forced)
    const sources=new Map(quote.sources)
    options.ok=quote.routes.map(([i,fuel,carrier_fuel])=>({
      ...options.ok[i],fuel,...(carrier_fuel?{carrier_fuel}:{}),
      ...(sources.has(fuel)?{fuel_source:sources.get(fuel)}:{})
    }))
    if(quote.fuel_shortfall)options.fuel_shortfall=quote.fuel_shortfall
    return json(options)
  }
  sealedOptions(side){
    if(this.current)return bad('The current order is a campaign decision.')
    const r=parse(this.raw.sealedOptions(side))
    if(!r.ok)return json(r)
    return json({ok:mod('logistics').call(this.ctx({side}),'land.arm',[r.ok,this.pinned||[]])})
  }
  preview(side,raw){
    if(this.current){
      const order=parse(raw),item=this.current
      if(side!==item.side||!(order?.campaign==='end'||this.choices().some(c=>c.id===order?.campaign)))
        return bad('Choose an available order for the active commander.')
      return json({hidden:'sealed'})
    }
    const order=parse(raw)
    if(this.state.ready&&order?.raid){
      if(side!==this.board.to_act||!this.raids().some(o=>o.id===order.raid))return bad('Choose a current raid.','27.5')
      return json({hidden:'dice'})
    }
    const refusal=this.state.ready?mod('logistics').call(this.ctx({side}),'land.refusal',[order]):null
    if(refusal){
      const result=refusal.early?{}:parse(this.raw.preview(side,raw))
      return result.illegal?json(result):bad(refusal.reason,refusal.rule)
    }
    if(order?.build&&this.state.ready){
      const copy=this.fork()
      try{
        const result=parse(copy.apply(side,raw))
        if(result.illegal)return json(result)
      }finally{copy.free()}
    }
    const forecast=this.raw.preview(side,raw)
    if(this.state.ready&&(order?.move||order?.react||order?.['retreat-before-assault'])){
      // Only price steps the raw preview disclosed. A sealed answer or
      // hidden dice result stays hidden. Contact CP does not burn fuel.
      const steps=parse(forecast).ok?.map(e=>e.moved).filter(Boolean)
      if(steps?.length){
        const {pieces,from}=steps[0]
        const route={path:steps.map(m=>m.to),cp:steps.reduce((sum,m)=>sum+m.cost,0)}
        const quote=this.routeQuotes(side,pieces,[route],false)
        if(quote.sources?.length)return json({...parse(forecast),fuel_source:quote.sources[0][1]})
        if(!quote.routes.length){
          if(!pieces.some(id=>this.state.logistics[side].units[id]?.carrier))
            return bad('§49.16 '+from+' has too little fuel for every unit of the stack.','49.16')
          // A carrier can also be blocked by its route or water supply.
          // Preserve that more specific refusal without exposing events.
          const copy=this.fork()
          try{
            const result=parse(copy.apply(side,raw))
            if(result.illegal)return json(result)
          }finally{copy.free()}
        }
      }
    }
    return forecast
  }
  apply(side,raw){
    const order=parse(raw), item=this.current
    if(!this.state.ready){
      if(order?.campaign)return bad('Complete deployment before planning missions.')
      const result=parse(this.raw.apply(side,raw))
      this._view=null
      if(!result.ok?.includes('set-up-complete'))return json(result)
      this.report=[];this.effects=[]
      this.transitions(null)
      return json({ok:[...result.ok,...this.report]})
    }
    if(this.board.over)return bad('Game over.')
    if(side!==(item?.side||this.board.to_act))return bad('The other commander is acting.')
    if(item&&order?.campaign!=='end'&&!this.choices().some(x=>x.id===order?.campaign))
      return bad('Select a current campaign order or finish the phase.')
    if(!item&&order?.campaign)return bad('There is no campaign decision in this phase.')
    const previous=this.snapshot()
    let snapshot=this.raw.fork()
    this.report=[];this.effects=[]
    try{
      if(item){
        const m=mod(phases[item.phase][0]),ctx=this.ctx()
        const train=this.trainWindow&&order.campaign.startsWith('train-')
        if(order.campaign==='end'){
          m.finish?.(ctx)
          // Apply all effects of C before the native clock opens D.
          if(this.reorganised)this.flush()
        }else if(postpones(order.campaign)){
          // Only the queue changes.
        }else if(item.phase!=='works'&&/^(stop|facility\.cancel|airworks\.cancel)\./.test(order.campaign))mod('works').act(ctx,order.campaign)
        else if(!train)m.act(ctx,order.campaign)
        const before=train?ctx:order.campaign==='end'?this.beforeArrivals():null
        const landed=this.raw.campaignRecord(side,order.campaign,false)
        this.refreshCommand()
        this.flush();this.note(landed,before);this.advance()
        if(!this.report.length)this.report.push({campaign:phases[item.phase][1]+(order.campaign==='end'?' complete.':postpones(order.campaign)?' · Put off.':' · Orders recorded.')})
      }else if(order?.raid){
        if(!this.raids().some(o=>o.id===order.raid))return bad('Choose a current raid.','27.5')
        globalThis.SandRaids.act(this.ctx({side}),order.raid)
        this.raw.campaignRecord(side,order.raid,true)
        this.flush();this.sync()
      }else{
        // An order held for its loser's choice is settled when it is played.
        const held=parse(this.raw.heldOrder()),played=held?.order??order
        const before=this.board,ctx=this.ctx({side:held?.player??side})
        const refusal=held?null:mod('logistics').call(ctx,'land.refusal',[order])
        if(refusal?.early)return bad(refusal.reason,refusal.rule)
        const result=parse(this.raw.apply(side,raw))
        if(!result.ok)return json(result)
        if(refusal){
          this.raw.free();this.raw=snapshot;snapshot=null
          return bad(refusal.reason,refusal.rule)
        }
        this._view=null
        if(result.ok.some(e=>e['losses-due'])){
          this.report.unshift(...result.ok)
          this.sync()
          return json({ok:this.report})
        }
        // Match blind plots against the pre-reveal numbering for transport
        // losses. Keep that identity out of the player's log and brief.
        const remaining=new Map()
        const effects=result.ok.map(event=>{
          const hit=event.barrage
          if(!hit)return event
          const victim=snapshot.barrageUnit(hit.side,hit.target)
          if(!victim)return event
          const left=remaining.get(victim)??before.pieces[victim]?.toe??0
          const losses=Math.min(left,hit.result?.lose||0)
          remaining.set(victim,left-losses)
          return {barrage:{...hit,victim,losses}}
        })
        const committed=mod('logistics').call(ctx,'land.settle',[played,effects,this.pinned||[]],this.board)
        if(committed.length)(this.state.committed??=[]).push(...committed)
        if(result.ok.some(e=>e.moved||e.captured))mod('air').emergency?.(this.ctx({side}),before)
        this.report.unshift(...result.ok)
        this.flush()
        this.transitions(before)
      }
      return json({ok:this.report})
    }catch(e){
      this.raw.free();this.raw=snapshot;snapshot=null;this._view=null
      this.restore(previous);this.refreshCommand();this.effects=[];this.report=[];this.sync()
      return bad(e.message||String(e),e.message?.match(/§([\d.]+)/)?.[1]||'48.0')
    }finally{snapshot?.free()}
  }
 }
}
globalThis.SandCampaign={bind,phases}
})()
