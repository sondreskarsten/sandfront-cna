// The bridge to the support rules in crates/cna-support: supply (§§48–54)
// here, and air, convoys and production in the files of those names. A
// campaign keeps its records in Rust. A caller may also bring plain records,
// which are updated in place.
(() => {
  'use strict'
  const {parse,stringify:json}=JSON
  const OWNER=Symbol('campaign'),parts=['axis','cw']
  const fields={
    logistics:['wells',...parts],
    air:['start',...parts,'worksHit','placed','crews','single','joined'],
    convoys:['ports','ships','bizerta','bizertaRoll','scheduled','sailing','stamps','reports','patrols','escorts','raids','production',
      'truckTotal','menu','lastUnloaded','rates','currentRate','recovered'],
    production:['scenario',...parts],
    training:['roster','closed','arrivals_axis','arrivals_cw'],
    works:[],
    raids:['sas','stage','used','turn','fields','week','drew','drank','waits','watch']
  }
  const records=Object.keys(fields)
  const reads=new Set(['options','summary','validate','available','builders','worksBuilders','worksOptions','repairAllowed',
    'railAllowed','escortAllowed','reachDraft','restrictions','scoreReady','movementCost','fireCost','route','raidTargets','targets',
    'ready','readiness','convoyPlanes','flak','ports','lanes','airDistance','laneReach','forecast','distance','score','product','maltaAA',
    'busy','aims','markers','refusal','affordable','railStops','arm','field'])
  let native=null
  const boards=new WeakMap()

  // A land board is sent once. Copies that only redraw the zones of control
  // share its pieces and send the list of zones.
  function board(view,text){
    let kept=boards.get(view.pieces)
    if(text!==undefined||!kept||!native.hasSupplyView(kept.token)){
      kept={token:native.supplyView(text??json(view)),zones:view.campaign_zoc}
      boards.set(view.pieces,kept)
    }
    return kept
  }
  function windowOf(c,name,zones){
    const w={scenario:c.scenario,group:c.group,phase:c.phase,side:c.side,turn:c.turn,stage:c.stage,last_side:!!c.lastSide,
      shipping_windows:!!c.shippingWindows,landable:!!c.airLandable,crews:!!c.crews,bare:!c.logistics}
    if(c.navalRail)w.naval_rail=true
    if(c.hungerByHex)w.hunger_by_hex=true
    if(c.busy?.length)w.busy=c.busy
    if(zones)w.zones=zones
    if(name==='create'&&c.air){
      w.air={}
      for(const side of parts)w.air[side]=Object.values(c.air[side]?.bases||{})
        .map(({hex,maximum,kind,type,offmap})=>({hex:hex||'',maximum,kind,type,offmap:!!offmap}))
    }
    return json(w)
  }
  const host=c=>({
    roll:()=>c.roll(6),
    pick:n=>c.roll(n),
    emit:text=>c.emit?.(text),
    effect:text=>c.effect(parse(text)),
    allowed:(h,side)=>c.worksAllowed?.(h,side),
    landable:(id,h,drop)=>!!c.airLandable(id,h,drop),
    raider:(id,cp)=>!!c.raidAllowed?.(id,cp),
    way:(id,h)=>c.raiderWay?.(id,h)??0,
    watched:(id,h)=>!!c.raiderWatched?.(id,h),
    patrols:side=>c.patrols?.(side)??json(Object.values(c.view?.pieces||{})
      .filter(p=>p.kind==='raider'&&p.side===side&&p.location?.hex).map(p=>[p.id,p.location.hex])),
    guard:(h,side)=>c.raidGuard(h,side),
    seaborne:(id,h)=>c.seaLandable?.(id,h)??-1,
    ashore:(id,h)=>c.commandoLanding?.(id,h)??-1
  })
  const object=v=>v!==null&&typeof v==='object'
  // Bring a caller's records up to date without replacing the objects it
  // already holds. Rows keep their identity by uid or id.
  function merge(target,before,after){
    for(const k of Object.keys(before))if(!Object.hasOwn(after,k))delete target[k]
    for(const [k,value] of Object.entries(after)){
      const was=before[k]
      if(json(was)===json(value))continue
      if(Array.isArray(value)&&Array.isArray(target[k]))list(target[k],was,value)
      else if(object(value)&&!Array.isArray(value)&&object(target[k]))merge(target[k],was,value)
      else target[k]=value
    }
  }
  function list(target,before,after){
    const free=new Set(before.keys()),old=[...target],key=x=>x?.uid??x?.id
    const rows=after.map((x,n)=>{
      if(!object(x))return x
      const same=[...free].filter(i=>key(before[i])===key(x))
      let i=same.length>1||!key(x)?same.find(i=>json(before[i])===json(x)):same[0]
      if(i===undefined)i=key(x)?same[0]:after.length>=before.length&&free.has(n)?n:undefined
      if(i===undefined||!object(old[i]))return x
      free.delete(i)
      merge(old[i],before[i],x)
      return old[i]
    })
    target.splice(0,target.length,...rows)
  }
  const detached=(c,name,args,after,held=c)=>parse(native.supplyOn(json(Object.fromEntries(records.filter(k=>object(held[k])).map(k=>[k,held[k]]))),
    name,json(args),windowOf(c,name),json(c.view||{pieces:{}}),after?json(after):'',host(c)))
  // The campaign which keeps every record that the caller holds.
  function ownerOf(c){
    const held=records.map(k=>c[k]).filter(object),owner=held.find(r=>r[OWNER])?.[OWNER]
    return owner&&held.every(r=>r[OWNER]===owner)?owner:null
  }
  function call(c,name,args=[],after){
    const owner=ownerOf(c)
    if(owner){
      const now=board(c.view),next=after&&after!==c.view?board(after).token:now.token
      const zones=c.view.campaign_zoc===now.zones?null:c.view.campaign_zoc?.[c.side]
      if(!reads.has(name.split('.').at(-1)))owner.records={}
      return parse(owner.raw.supply(name,json(args),windowOf(c,name,zones),now.token,next,host(c)))
    }
    const r=detached(c,name,args,after)
    for(const [k,[was,now]] of Object.entries(r.changed)){
      const keeper=c[k][OWNER]
      if(keeper)keeper.state[k]=now
      else if(Array.isArray(now))list(c[k],was,now)
      else merge(c[k],was,now)
    }
    return r.value
  }
  // New records depend on the scenario and the land board alone.
  const plain=c=>Object.fromEntries(records.filter(k=>!c[k]?.[OWNER]).map(k=>[k,c[k]]))
  const make=(c,name)=>detached(c,name,[],undefined,plain(c)).value
  const check=(name,record)=>detached({[name]:record},(name==='logistics'?'':name+'.')+'validate',[]).value
  // The records of one campaign, read when they are needed.
  function live(owner,name){
    const part=k=>owner.records[k]??=parse(owner.raw.supplyPart(k))
    const get=k=>name==='logistics'?part(k):part(name)[k]
    if(name==='works')return Object.defineProperty(part(name),OWNER,{value:owner,configurable:true})
    return Object.defineProperties(name==='logistics'?{version:1}:{},{
      [OWNER]:{value:owner},
      ...Object.fromEntries(fields[name].map(k=>[k,{enumerable:true,get:()=>get(k)}]))
    })
  }
  // Tell the land engine what the records forbid.
  function risk(c,pins,committed){
    const owner=ownerOf(c)
    return parse(owner.raw.supplyRisk(json([pins,committed]),windowOf(c,'land.risk'),board(c.view).token,host(c)))
  }
  const place=h=>h==='Bizerta'||h==='Tunis'?'Tunisia':h
  const amount=n=>n??Infinity
  globalThis.SandLogistics=Object.freeze({
    bind(Native){native=Native},
    board,live,call,make,check,records,risk,
    create:c=>detached(c,'create',[],undefined,{...plain(c),logistics:{}}).changed.logistics[1],
    begin:c=>{call(c,'begin')},
    options:c=>call(c,'options'),
    act(c,id){
      // A detached supply board may be starting its first engineering job.
      // Only publish the new project list if the order succeeds.
      if(!c.works && typeof id==='string' && id.startsWith('pipe-')){
        const ctx={...c,works:[]}
        call(ctx,'act',[id])
        c.works=ctx.works
      }else call(c,'act',[id])
    },
    finish:c=>{call(c,'finish')},
    summary:c=>call(c,'summary'),
    validate:logistics=>check('logistics',logistics),
    available:(c,hex,key,ids)=>amount(call(c,'available',[hex,key,ids])),
    consume:(c,hex,key,n,ids)=>{call(c,'consume',[hex,key,n,ids])},
    deposit(c,hex,cargo){
      const stock=call(c,'deposit',[hex,cargo])
      return c.logistics[OWNER]?stock:c.logistics[c.side].dumps[place(hex)]
    },
    damage:(c,side,hex,pct)=>call(c,'damage',[side,hex,pct]),
    truckLoss:(c,side,hex,n,scope)=>call(c,'truckLoss',[side,hex,n,scope]),
    raidTruck:(c,side,id)=>call(c,'raidTruck',[side,id]),
    riderLoss:(c,side,id,n)=>call(c,'riderLoss',[side,id,n]),
    reveal:(c,side,hex)=>{call(c,'reveal',[side,hex])},
    breakPipe:(c,side,hex,raid)=>call(c,'breakPipe',[side,hex,raid]),
    builders:c=>call(c,'builders'),
    worksBuilders:c=>call(c,'worksBuilders'),
    worksOptions:c=>call(c,'worksOptions'),
    worksAct:(c,id)=>{call(c,'worksAct',[id])},
    completeWorks:(c,before,pins=[],finish=false)=>{call(c,'completeWorks',[pins,finish])},
    facilityHit:(c,side,hex)=>call(c,'facilityHit',[side,hex]),
    repairAllowed:(c,order)=>call(c,'repairAllowed',[order]),
    chargeRepair:(c,order,events)=>{call(c,'chargeRepair',[order,events])},
    landEvents:(c,events,after)=>{call(c,'landEvents',[events],after)},
    railAllowed:(c,from,to)=>call(c,'railAllowed',[from,to]),
    railHop:(c,from,to,n,commit)=>call(c,'railHop',[from,to,n,commit]),
    refresh:c=>{call(c,'refresh')},
    escort:(c,ids,cp,path,forced)=>{call(c,'escort',[ids,cp,path,forced])},
    escortAllowed:(c,ids,cp,path)=>call(c,'escortAllowed',[ids,cp,path]),
    reachDraft:(c,from,type)=>new Map(call(c,'reachDraft',[from,type]).map(q=>[q.hex,q])),
    truckHop:(c,id,to,n,commit)=>call(c,'truckHop',[id,to,n,commit]),
    restrictions:(c,ids)=>call(c,'restrictions',[ids]),
    scoreReady:(c,id)=>call(c,'scoreReady',[id]),
    movementCost:(c,ids,cp)=>call(c,'movementCost',[ids,cp]),
    recordMovement:(c,ids,cp)=>{call(c,'recordMovement',[ids,cp])},
    fireCost:(c,ids,order)=>call(c,'fireCost',[ids,order]),
    route:(c,from,to,type)=>call(c,'route',[from,to,type])
  })
})()
