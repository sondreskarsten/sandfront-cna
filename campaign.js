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
 'strategic-air':['air','Strategic air planning','33.0','Assign strategic missions before the convoys sail.'],
 convoys:['convoys','Naval convoys','56.0','Plan the supply run and resolve reconnaissance and attacks at sea.'],
 stores:['logistics','Stores and rations','51.0','Check supply levels for the new turn. Rationing affects movement.'],
 logistics:['logistics','Supply distribution','54.0','Check water, ammunition and fuel. Select a depot or a formation on the map to narrow the list.'],
 harbour:['convoys','Harbour works','55.0','Inspect the ports and assign engineers before unloading.'],
 coastal:['convoys','Coastal shipping','55.0','Arrange local cargo runs along the coast.'],
 arrivals:['convoys','Ports and arrivals','55.0','Unload incoming cargo and arrange coastal shipping.'],
 air:['air','Land support air','39.0','Select a target and assign aircraft. The missions resolve after both sides finish.'],
 'truck-repair':['logistics','Truck repairs','22.23','Allocate available maintenance crews to damaged vehicles.'],
 convoy:['logistics','Truck transport','53.0','Dispatch cargo to the front and manage transport.'],
 maintenance:['air','Aircraft maintenance','38.0','Check returns and prepare your air groups for the next turn.']
}
const lastTurn={'operation-crusader':65,'the-long-retreat':110,'italian-campaign':20}
const sides=['axis','cw']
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
function bind(Native,map){
 globalThis.SandLogistics.bind(Native)
 return class CampaignGame {
  constructor(raw,state){this.raw=raw;this.restore(state);this.refreshCommand();this._view=null;this.report=[];this.effects=[]}
  static newGame(...args){return Native.newGame(...args)}
  static combinedGame(scenario,seed){
    const raw=Native.combinedGame(scenario,seed)
    return new this(raw,{scenario,pins:[],ready:false})
  }
  static scenarios(){return Native.scenarios()}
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
        game.sync();game.presentation()
      }
      return game
    }catch(e){raw.free();throw e}
  }
  refreshCommand(){
    const {queue,group,production}=parse(this.raw.campaignStatus())
    this.state.group=group;this.state.queue=queue;this.production=production
  }
  free(){this.raw.free();this._view=null}
  logSize(){return this.raw.logSize()}
  // Native snapshots preserve u64 seeds without parsing the entire campaign
  // log for each trial. Both append-only histories are immutable here.
  fork(){
    const g=new this.constructor(this.raw.fork(),this.snapshot())
    g.risk=this.risk;g.sent=this.sent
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
    const ctx={shippingWindows:true,scenario:s.scenario,group:s.group,view,map,
      turn:c.game_turn,stage:c.stage,phase:c.phase,side:view.to_act,
      raids:s.raids,training:s.training,works:s.works,air:s.air,logistics:s.logistics,convoys:s.convoys,production:s.production,...this.current,...custom,
      airLandable(id,h,drop){return self.raw.airLandable(id,h,!!drop)},
      raidAllowed(id,cp){return self.raw.raidAllowed(id,cp)},
      raidGuard(h,side){return self.raw.raidGuard(h,side)},
      worksAllowed(h,side=ctx.side){return self.raw.worksAllowed(h,side)},
      roll(max=6){return self.raw.campaignRoll(max)},
      emit(text){self.report.push({campaign:String(text)})},
      effect(effect){
        const {piece,kind,amount=1}=effect
        const terrain=['fortification','dummy','road','railroad','road-repair','rail-repair','road-build','rail-build'].includes(kind)
        check((terrain?!!effect.hex:view.pieces[piece]) && Number.isInteger(amount)&&amount>=0,'Invalid campaign effect')
        if(kind==='pin'){if(!s.pins.includes(piece))s.pins.push(piece)}
        else if(kind==='ammo'||kind==='fuel'){
          const p=view.pieces[piece]
          mod('logistics').deposit({...ctx,side:p.side},at(p),{[kind]:amount})
        }else if(amount||kind==='motorise')self.effects.push({piece,kind,amount,weapon:effect.weapon,hex:effect.hex,side:effect.side,cpa:effect.cpa})
      }
    }
    if(s.ready&&['logistics','works','harbour','organisation'].includes(ctx.phase))
      ctx.busy=mod('works').busy(ctx)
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
  sites(){
    const st=this.state.logistics
    return {
      temporary_sites:sides.flatMap(side=>(st[side].temporarySites||[]).map(h=>[side,h])),
      closed_sites:sides.flatMap(side=>[...(st[side].closedSites||[]),...(st[side].removedSites||[])].map(h=>[side,h]))
    }
  }
  sync(){
    if(!this.state.ready)return
    const s=this.state, v=this.board, l=mod('logistics'), c=v.clock
    const ctx=this.ctx({phase:c.phase,turn:c.game_turn,stage:c.stage})
    const risk={pasta:[],armed_dumps:[],pinned:[],immobile:[],rationed:[],no_entry:[],unarmed:[],no_fuel:[],half_defence:[],supplied:[],dumps:[]}
    if(c.segment==='barrage'&&mod('air').artillery)
      risk.aims=Object.fromEntries(sides.map(s=>[s,mod('works').aims(ctx,s)]))
    risk.truck_repairs=sides.filter(side=>s.logistics[side].wrecks.some(w=>w.count>0))
    Object.assign(risk,this.sites())
    risk.workers=s.works.flatMap(w=>w.builders)
    for(const side of sides)risk.workers.push(...(l.worksBuilders?.({...ctx,side})||[]))
    for(const side of sides)risk.workers.push(...(mod('air').builders?.({...ctx,side})||[]))
    const end=c.game_turn===(lastTurn[s.scenario]||111)
    for(const side of sides)for(const [hex,cargo] of Object.entries(s.logistics[side].dumps)){
      if(cargo.ammo>0&&/^[A-E]\d{4}$/.test(hex))risk.armed_dumps.push([side,hex])
    }
    for(const [hex,cargo] of Object.entries(s.logistics.axis.dumps)){
      if(/^[A-E]\d{4}$/.test(hex) && Object.values(cargo).some(n=>typeof n==='number'&&n>0))risk.dumps.push(hex)
    }
    for(const p of Object.values(v.pieces)){
      if(!at(p)||!['combat','hq'].includes(p.kind))continue
      ctx.side=p.side
      const id=p.id, r=l.restrictions(ctx,[id])
      const flight=v.campaign_flights?.[id]
      if(flight&&flight[0]===c.game_turn&&flight[1]===c.stage&&!flight[2]){
        risk.immobile.push(id);risk.pinned.push(id)
      }
      if(s.pins.includes(id)&&!(c.half==='B'&&p.side===v.player_a)){
        risk.pinned.push(id)
        if(c.half==='A'&&p.side!==v.player_a)risk.immobile.push(id)
      }
      if(r.noMove)risk.immobile.push(id)
      if(s.logistics[p.side].units[id]?.half)risk.no_entry.push(id)
      if(s.logistics[p.side].units[id]?.pasta)risk.pasta.push(id)
      if(r.noExcess)risk.rationed.push(id)
      if(r.noAmmo&&!s.committed?.includes(id))risk.unarmed.push(id)
      if(r.fuelShift)risk.no_fuel.push(id)
      if(r.defenceMultiplier<1)risk.half_defence.push(id)
      if(end&&p.kind==='combat'&&l.scoreReady(ctx,id))risk.supplied.push(id)
    }
    if(s.production&&end)for(const side of sides){
      const n=mod('production').score({...ctx,side})
      check(Number.isSafeInteger(n)&&n>=0&&n<=1e7,'Invalid unused production points')
      risk['unused_'+side]=n
    }
    const ledger=json(risk)
    if(this.sent!==ledger){
      this.raw.ledger(ledger)
      this.sent=ledger;this.risk=risk;this._view=null
    }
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
        if(s.works.length)mod('works').complete(this.ctx(),before,s.pins)
        for(const side of sides)mod('logistics').completeWorks?.(this.ctx({side}),before,s.pins)
        for(const side of sides)mod('air').completeWorks?.(this.ctx({side}),before,s.pins)
        this.flush()
      }
      s.pins=[]
    }
    this.advance()
  }
  choices(){
    if(!this.current)return []
    const ctx=this.ctx(), m=mod(phases[ctx.phase][0])
    const opts=m.options(ctx)||[]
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
      if(this.choices().length)break
      m.finish?.(this.ctx());this.flush();this.raw.campaignWindow(false);this.refreshCommand()
    }
    this.sync()
  }
  raids(){
    const v=this.board
    if(this.current||v.over||v.pending||v.clock.phase!=='movement-combat'||v.clock.segment!=='movement')return []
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
      if(key==='air'){
        const a=ctx.air[ctx.side]
        result.support.target=a.target
        result.support.routes=a.orders.flatMap(o=>{
          const base=a.squadrons.find(q=>q.id===o.id)?.base
          const stops=[base,o.via,o.h].filter(Boolean)
          return stops.slice(1).flatMap((to,i)=>to===stops[i]?[]:[{from:stops[i],to,mission:o.mission}])
        })
      }
    }
    if(!item&&v.clock.segment==='movement')result.raids=this.raids()
    if(!item&&(v.patrol_options||v.dummy_tank_options)){
      const ctx=this.ctx({side:v.to_act}),l=mod('logistics')
      if(v.patrol_options)result.patrol_options=v.patrol_options.flatMap(p=>{
        const points=Math.min(p.points,l.available(ctx,p.hex,'ammo',[p.piece]),Math.floor(l.available(ctx,p.hex,'fuel',[p.piece])/2))
        return points>0?[{...p,points}]:[]
      })
      if(v.dummy_tank_options)result.dummy_tank_options=v.dummy_tank_options.filter(h=>l.available(ctx,h,'stores')>=10)
    }
    const side=result.to_act
    if(side){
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
    const marks=mod('works').markers(c)
    for(const m of marks){
      const cuts=[m.road&&'Road reduced to track',m.rail&&'Rail line cut',m.closed&&'Workshop closed'].filter(Boolean)
      add('works',m.hex,cuts.join(' · ')||'Work in progress',place.get(m.hex)||m.hex,m.work?'Under way':'Damaged',cuts.length)
    }
    for(const [h,project] of Object.entries(v.projects||{}))if(project.side===side)
      add('works',h,project.item?.replaceAll('-',' ')||'Construction',project.stages+' completed stages','Under way')
    for(const [h,type] of Object.entries(v.repair_sites?.[side]||{}))add('works',h,'Repair facility',place.get(h)||h,type==='major'?'Major':'Temporary')
    for(const rows of Object.values(pages))rows.sort((a,b)=>Number(b.alert)-Number(a.alert)||(a.hex||'').localeCompare(b.hex||'')||a.title.localeCompare(b.title))
    return {side,turn:c.turn,stage:c.stage,stocks,trucks,aircraft,ready,pages}
  }
  view(){return json(this.presentation())}
  placements(piece){return this.raw.placements(piece)}
  fuelSources(){return '[]'}
  reachable(side,ids,purpose){
    if(this.current)return json({ok:[]})
    const options=parse(this.raw.reachable(side,ids,purpose))
    if(purpose==='rail'&&options.ok){
      const from=at(this.board.pieces[parse(ids)[0]]),ctx=this.ctx({side})
      options.ok=options.ok.filter(r=>mod('logistics').railAllowed(ctx,from,r.hex))
      return json(options)
    }
    if(!options.ok||!['move','react','retreat-before-assault'].includes(purpose)||!options.ok.length)return json(options)
    const view=this.board, pieces=units(view,parse(ids)),origin=at(view.pieces[pieces[0]])
    const ctx=this.ctx({side}),log=mod('logistics')
    const available=log.available(ctx,origin,'fuel',pieces)
    const costs=new Map()
    options.ok=options.ok.filter(r=>{
      if(!costs.has(r.cp))costs.set(r.cp,log.movementCost(ctx,pieces,r.cp,r.path))
      r.fuel=costs.get(r.cp)
      return available>=r.fuel&&log.escortAllowed?.(ctx,pieces,r.cp,r.path)!==false
    })
    return json(options)
  }
  sealedOptions(side){
    if(this.current)return bad('The current order is a campaign decision.')
    const r=parse(this.raw.sealedOptions(side))
    if(!r.ok)return json(r)
    const ctx=this.ctx({side}),l=mod('logistics')
    const allowed=(id,offensive)=>{
      const p=this.board.pieces[id]
      if(!p||p.kind==='ship')return true
      if(offensive&&this.risk?.pinned.includes(id))return false
      const flags=l.restrictions(ctx,[id])
      return !flags.noAmmo&&(!offensive||!flags.noAssault)
    }
    const quote=(p,role)=>{
      const id=p.piece,unit=this.board.pieces[id]
      const rate=l.fireCost(ctx,[id],{[role]:{points:1}})
      const stock=l.available(ctx,at(unit),'ammo',[id])
      return {rate,max:rate>0?Math.min(p.points,Math.floor(stock/rate)):p.points}
    }
    for(const part of Object.values(r.ok)){
      if(part.firers)part.firers=part.firers.filter(f=>{
        if(f.ship_points)return true
        if(!allowed(f.piece,true))return false
        const {rate,max}=quote(f,'barrage')
        f.points=max;f.ammo=rate*max
        return max>0
      })
      if(part.units)part.units=part.units.filter(u=>{
        if(!allowed(u.piece,part.phasing))return false
        const assault=quote(u,'close_assault')
        u.close_max=assault.max
        u.anti_max=u.anti_armour?quote(u,'anti_armour').max:0
        u.ammo=assault.max*assault.rate
        return u.close_max>0||u.anti_max>0
      })
    }
    return json(r)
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
    if(this.state.ready&&mod('logistics').repairAllowed?.(this.ctx({side}),order)===false)
      return bad('Repairs require supplies at the site.','22.0')
    if(this.state.ready){
      const unpaid=this.unpaid(this.ctx({side}),order)
      if(unpaid){
        const result=parse(this.raw.preview(side,raw))
        return result.illegal?json(result):unpaid
      }
    }
    if(order?.build&&this.state.ready){
      const copy=this.fork()
      try{
        const result=parse(copy.apply(side,raw))
        if(result.illegal)return json(result)
      }finally{copy.free()}
    }
    return this.raw.preview(side,raw)
  }
  fieldBills(order){
    if(order?.['place-dummy-tank'])return [{hex:order['place-dummy-tank'].hex,stores:10,ids:[],rule:'16.42'}]
    const bills=new Map()
    for(const [id,points] of order?.patrol?.sources||[]){
      const hex=at(this.board.pieces[id])
      if(!hex)continue
      const bill=bills.get(hex)||{hex,ammo:0,fuel:0,ids:[],rule:'16.16'}
      bill.ammo+=points;bill.fuel+=2*points;bill.ids.push(id)
      bills.set(hex,bill)
    }
    return [...bills.values()]
  }
  unpaid(ctx,order){
    const l=mod('logistics')
    for(const {hex,ids,rule,...cost} of this.fieldBills(order))
      for(const [key,n] of Object.entries(cost)){
        const have=l.available(ctx,hex,key,ids)
        if(have<n)return bad(hex+' needs '+n+' '+key+' and has '+have+'.',rule)
      }
  }
  payField(ctx,bills){
    const l=mod('logistics')
    for(const {hex,ids,rule,...cost} of bills){
      for(const [key,n] of Object.entries(cost))l.consume(ctx,hex,key,n,ids)
      ctx.emit(hex+' · '+(rule==='16.42'?cost.stores+' stores for a dummy tank formation':cost.ammo+' ammo and '+cost.fuel+' fuel for a patrol')+' (§'+rule+').')
    }
  }
  payFire(ctx,order){
    const isBarrage=!!order?.barrage, key=isBarrage?'barrage':'assign-forces', sub=isBarrage?'fires':'assignments'
    const rows=order?.[key]?.[sub]
    if(!rows?.length)return
    const grouped=new Map(),l=mod('logistics')
    const acting=ctx.view.clock.half==='A'?ctx.view.player_a:ctx.view.player_a==='axis'?'cw':'axis'
    const offensive=isBarrage||acting===ctx.side
    for(const row of rows){
      const p=ctx.view.pieces[row.piece],hex=at(p)
      if(!hex||p.kind==='ship')continue
      const r=l.restrictions(ctx,[p.id])
      check(!offensive||!this.risk?.pinned.includes(p.id),'§41.9 Pinned units cannot initiate combat.')
      check(!r.noAmmo&&(!offensive||!r.noAssault),'§50.12 Insufficient supplies for '+(p.name||p.id))
      if(!grouped.has(hex))grouped.set(hex,[])
      grouped.get(hex).push(row)
    }
    for(const [hex,group] of grouped){
      const ids=group.map(r=>r.piece)
      const amount=l.fireCost(ctx,ids,{[key]:{[sub]:group}})
      if(amount){
        l.consume(ctx,hex,'ammo',amount,ids)
        // Preserve final rounds already allocated through assault resolution.
        if(!isBarrage)(this.state.committed??=[]).push(...ids)
      }
    }
  }
  payMovement(ctx,events,order){
    const steps=events.filter(e=>e?.moved).map(e=>e.moved)
    if(!steps.length)return
    const l=mod('logistics'), byStack=new Map()
    for(const step of steps){
      const ids=step.pieces,owner=ctx.view.pieces[ids[0]]?.side
      if(!owner||!step.from)continue
      const k=[owner,...ids].join('|')
      if(!byStack.has(k))byStack.set(k,{owner,ids,path:[],cp:0,hex:step.from})
      const stack=byStack.get(k)
      stack.path.push(step.to)
      stack.cp+=Number(step.cost??0)
    }
    for(const {owner,ids,path,cp,hex} of byStack.values()){
      const local={...ctx,side:owner}
      if(order?.move?.assault){
        check(!ids.some(id=>this.risk?.pinned.includes(id))&&!l.restrictions(ctx,ids).noAssault,'§41.9 or §50.12 This stack cannot initiate an assault.')
      }
      const bill=l.movementCost(local,ids,cp,path)
      const forced=Boolean(order?.retreat||order?.assault||owner!==ctx.side)
      if(bill&&forced){
        // Involuntary withdrawal is resolved by the land engine.
        const have=l.available(local,hex,'fuel',ids)
        if(have)l.consume(local,hex,'fuel',Math.min(have,bill),ids)
        ctx.emit('Forced retreat · '+Math.min(have,bill)+' fuel at '+hex)
      }else if(bill){
        l.consume(local,hex,'fuel',bill,ids)
        ctx.emit(hex+' · '+bill+' fuel for '+cp+' movement CP (§49.13).')
      }
      l.escort?.(local,ids,cp,path,forced)
      l.recordMovement?.(local,ids,cp)
    }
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
        if(order.campaign==='end'){
          m.finish?.(ctx)
        }else m.act(ctx,order.campaign)
        this.raw.campaignRecord(side,order.campaign,false)
        this.refreshCommand()
        this.flush();this.advance()
        if(!this.report.length)this.report.push({campaign:phases[item.phase][1]+(order.campaign==='end'?' complete.':' · Orders recorded.')})
      }else if(order?.raid){
        if(!this.raids().some(o=>o.id===order.raid))return bad('Choose a current raid.','27.5')
        globalThis.SandRaids.act(this.ctx({side}),order.raid)
        this.raw.campaignRecord(side,order.raid,true)
        this.flush();this.sync()
      }else{
        const before=this.board,ctx=this.ctx({side})
        if(mod('logistics').repairAllowed?.(ctx,order)===false)return bad('Repairs require supplies at the site.','22.0')
        const bills=this.fieldBills(order)
        const result=parse(this.raw.apply(side,raw))
        if(!result.ok)return json(result)
        const unpaid=this.unpaid(ctx,order)
        if(unpaid){
          this.raw.free();this.raw=snapshot;snapshot=null
          return unpaid
        }
        this._view=null
        this.payField(ctx,bills)
        mod('logistics').chargeRepair?.(ctx,order,result.ok)
        if(order?.build)mod('works').build(ctx,order.build)
        this.payFire(ctx,order)
        for(const event of result.ok){
          const strike=event['facility-barrage']
          if(strike){
            const {side:attacker,hex,kind,points,shift}=strike
            mod('air').artillery({...ctx,side:attacker},attacker==='cw'?'axis':'cw',hex,kind,points,shift)
            continue
          }
          const b=event['barrage-plotted'],a=event['forces-assigned']
          if(!a&&!b)continue
          const rows=b?b.fires:a.assignments
          if(!rows?.length)continue
          const cost=mod('logistics').fireCost(ctx,rows.map(r=>r.piece),b?{barrage:b}:{'assign-forces':a})
          if(cost)ctx.emit((b||a).side.toUpperCase()+' · '+cost+' ammunition for '+(b?'barrage':'combat')+' (§50.2).')
        }
        this.payMovement(ctx,result.ok,order)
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
        mod('logistics').landEvents(ctx,effects,this.board)
        if(result.ok.some(e=>e.moved))mod('air').emergency?.(this.ctx({side}),before)
        this.report.unshift(...result.ok)
        this.flush()
        this.transitions(before)
      }
      return json({ok:this.report})
    }catch(e){
      this.raw.free();this.raw=snapshot;snapshot=null;this._view=null
      this.restore(previous);this.effects=[];this.report=[];this.sent=null;this.sync()
      return bad(e.message||String(e),e.message?.match(/§([\d.]+)/)?.[1]||'48.0')
    }finally{snapshot?.free()}
  }
 }
}
globalThis.SandCampaign={bind,phases}
})()
