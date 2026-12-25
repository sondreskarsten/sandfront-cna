// Detailed logistics (§§48–54) for the page and the other support modules.
// The rules are in crates/cna-support. A campaign keeps its ledger in Rust;
// a caller may also bring a plain ledger, which is updated in place.
(() => {
  'use strict'
  const {parse,stringify:json}=JSON
  const OWNER=Symbol('campaign'),parts=['axis','cw']
  const reads=new Set(['options','summary','validate','available','builders','worksBuilders','worksOptions','repairAllowed',
    'railAllowed','escortAllowed','reachDraft','restrictions','scoreReady','movementCost','fireCost','route'])
  const facilities=new Set(['worksOptions','worksAct'])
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
    const w={scenario:c.scenario,group:c.group,phase:c.phase,side:c.side,turn:c.turn,stage:c.stage}
    if(c.busy?.length)w.busy=c.busy
    if(zones)w.zones=zones
    if(facilities.has(name))w.sites=(c.works||[]).flatMap(p=>p.sites)
    if(name==='create'&&c.air){
      w.air={}
      for(const side of parts)w.air[side]=Object.values(c.air[side]?.bases||{})
        .map(({hex,maximum,kind,type,offmap})=>({hex:hex||'',maximum,kind,type,offmap:!!offmap}))
    }
    return json(w)
  }
  const host=c=>({
    roll:()=>c.roll(),
    emit:text=>c.emit?.(text),
    effect:text=>c.effect(parse(text)),
    allowed:(h,side)=>c.worksAllowed?.(h,side)
  })
  const object=v=>v!==null&&typeof v==='object'
  // Bring a caller's records up to date without replacing the objects it
  // already holds. Truck groups keep their identity by id.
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
    const free=new Set(before.keys()),old=[...target]
    const rows=after.map((x,n)=>{
      if(!object(x))return x
      let i=x.id?before.findIndex(y=>y.id===x.id):before.findIndex((y,i)=>free.has(i)&&json(y)===json(x))
      if(i<0&&!x.id&&after.length>=before.length&&free.has(n))i=n
      if(i<0||!object(old[i]))return x
      free.delete(i)
      merge(old[i],before[i],x)
      return old[i]
    })
    target.splice(0,target.length,...rows)
  }
  const detached=(c,name,args,after)=>parse(native.supplyOn(json(c.logistics||{}),name,json(args),windowOf(c,name),
    json(c.view),after?json(after):'',host(c)))
  function call(c,name,args=[],after){
    const owner=c.logistics?.[OWNER]
    if(owner){
      const now=board(c.view),next=after&&after!==c.view?board(after).token:now.token
      const zones=c.view.campaign_zoc===now.zones?null:c.view.campaign_zoc?.[c.side]
      if(!reads.has(name))owner.ledger={}
      return parse(owner.raw.supply(name,json(args),windowOf(c,name,zones),now.token,next,host(c)))
    }
    const r=detached(c,name,args,after)
    if(r.after)merge(c.logistics,r.before,r.after)
    return r.value
  }
  // The ledger of one campaign, read a side at a time.
  function live(owner){
    const part=k=>owner.ledger[k]??=parse(owner.raw.supplyPart(k))
    return Object.defineProperties({version:1},{
      [OWNER]:{value:owner},
      wells:{enumerable:true,get:()=>part('wells')},
      axis:{enumerable:true,get:()=>part('axis')},
      cw:{enumerable:true,get:()=>part('cw')}
    })
  }
  const place=h=>h==='Bizerta'||h==='Tunis'?'Tunisia':h
  const amount=n=>n??Infinity
  globalThis.SandLogistics=Object.freeze({
    bind(Native){native=Native},
    board,live,
    create:c=>detached({...c,logistics:{}},'create',[]).after,
    begin:c=>{call(c,'begin')},
    options:c=>call(c,'options'),
    act:(c,id)=>{call(c,'act',[id])},
    finish:c=>{call(c,'finish')},
    summary:c=>call(c,'summary'),
    validate:logistics=>call({logistics,view:{pieces:{}}},'validate'),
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
    completeWorks:(c,before,pins=[])=>{call(c,'completeWorks',[pins])},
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
