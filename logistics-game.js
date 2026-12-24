// Detailed logistics (§§48–54). Shared deterministic simulation for browser and CLI.
// The adapter owns the clock, dice, land piece mutations and save transactions.
(() => {
  'use strict'
  const kinds=['ammo','fuel','stores','water'], types=['light','medium','heavy']
  const goods=()=>({ammo:0,fuel:0,stores:0,water:0})
  const keys=Object.keys, values=Object.values, entries=Object.entries
  const other=s=>s==='axis'?'cw':'axis'
  const army=c=>c.logistics[c.side]
  const hexOf=p=>p?.location?.hex
  const norm=h=>h==='Bizerta'||h==='Tunis'?'Tunisia':h
  const isMap=h=>/^[A-EM]\d{4}$/.test(h)
  const validHex=h=>isMap(h)||h==='Tripoli'||h==='Tunisia'
  const status=c=>c.turn+'.'+c.stage
  const hostileZones=c=>c.view.campaign_zoc?.[c.side]??keys(c.view.zoc||{}).filter(h=>c.view.zoc[h]===true)
  const inf=p=>/infantry|engineer|construction/i.test(p.unit_type||'')
  const engineer=p=>/engineer|construction/i.test(p.unit_type||'')||(p.kind==='hq'&&p.side==='cw'&&/\^E/.test(p.name))
  const combat=p=>p&&(p.kind==='combat'||p.kind==='hq')&&hexOf(p)
  const pasta=p=>p.nation==='it'&&p.equivalent==='battalion'
  const cpa=p=>Number.parseFloat(p.cpa)||0
  const vehicle=p=>p.kind==='hq'||!inf(p)||p.motorised>0
  const total=a=>kinds.reduce((n,k)=>n+(a[k]||0),0)
  const paid=(a,k,n)=>{const paid=Math.min(n,a?.[k]||0); if(paid)a[k]-=paid;return paid}
  const check=(test,msg)=>{if(!test)throw Error(msg)}
  const quantity=n=>Number.isSafeInteger(n)&&n>=0
  const supply=(n,key)=>check(quantity(n)&&kinds.includes(key),'Invalid supply quantity or type.')
  const emit=(c,s)=>c.emit?.(s)
  const onSheet=(c,key,h)=>!!c.view.weather?.[key]?.sheets?.includes(h[0])
  const daily=c=>c.view.weather==='hot'?2:1
  const bySide=(c,side=c.side)=>values(c.view.pieces).filter(p=>combat(p)&&p.side===side)
  const xy=h=>{const y=+h.slice(1,3);return [33*(h.charCodeAt(0)-65)+(+h.slice(3))-Math.ceil(y/2),y]}
  function distance(a,b){
    if(a===b)return 0
    if(!isMap(a)||!isMap(b)||a.startsWith('M')!==b.startsWith('M'))return 999
    const [x,y]=xy(a),[u,v]=xy(b)
    return Math.max(Math.abs(x-u), Math.abs(y-v), Math.abs(x+y-u-v))
  }
  const nearest=(h,others)=>others.reduce((best,x)=>!best||distance(h,x)<distance(h,best)?x:best,null)
  let refs
  function data(){
    if(refs)return refs
    const d=globalThis.SimData
    const chart=id=>d.tables_01.tables.find(t=>t.id===id)
    const truck=chart('54.2'), load={}
    for(const k of types)load[k]=Object.fromEntries(truck.columns.map((a,i)=>[a==="ammunition"?"ammo":a,truck.rows[k][i]]))
    const terrain=Object.fromEntries(chart('8.37').rows.map(r=>[r.terrain.replaceAll(' ','-'),r]))
    const rates={},unit={}
    const nation={Italian:'it',German:'de',Commonwealth:'cw'}
    for(const w of d.weapons.weapons)rates[nation[w.nation]+':'+weapon(w.name)]=w.fuel_rate||1
    for(const u of d.unit_types.unit_types)unit[nation[u.nation]+':'+u.id_code]=u
    const places=Object.fromEntries(d.locations.rows.map(([name,hexes])=>[name,hexes[0]]))
    const bases=new Set(d.locations.rows.filter(x=>['Cairo','Alexandria'].includes(x[0])).flatMap(x=>x[1]))
    const rules=Object.fromEntries(d['sandfront_rules_48-58'].rules.map(t=>[t.id,t.params]))
    return refs={places,bases,unit,rates,terrain,load,rules,chart,groups:d.scenarios.groups,ammo:chart('50.2').logistics_played}
  }
  function weapon(name){
    return name.toLowerCase().replace(/cruisers?|special|mk\.?\s*|mod\.?\s*37|\(.*?\)|gun|armou?red/gi,'').replace(/[^a-z0-9]/g,'').replace(/s$/,'')
  }
  function rate(p){
    // §27.38. Raiders already pay their own game-turn fuel issue.
    if(!p||!p.toe||p.kind==='raider'||/motorcycle|camel/i.test(p.name||''))return 0
    // The physical carrier already pays its own movement costs.
    if(p.carriable&&p.motorised>0)return 0
    const {rates,unit}=data(), spec=unit[p.nation+':'+p.id_code]
    let cost=0,remainder=p.toe
    for(const w of p.weapons||[]){
      const name=weapon(w.weapon)
      const aliases={matilda:'matildaii',stuart:'stuartm3',grant:'grantm3',valentine:'valentineii',
        '105mmhowitzer':'105mmsphowitzer',semovente7518sp:'7518sp','105cmsp':'105cmspk18'}
      const n=Math.min(remainder,w.points)
      const r=rates[p.nation+':'+name]??rates[p.nation+':'+aliases[name]]??1
      cost+=n*r;remainder-=n
    }
    // Errata 49.1. Parenthesised headquarters staff, camels and motorcycles have no engine.
    if(p.kind==='hq'&&spec?.max_toe?.parenthesized)return cost
    if(inf(p))return cost+Math.max(0,p.motorised||0)
    return cost+remainder
  }
  function shotRate(p,kind){
    const a=data().ammo
    if(kind==='barrage')return a.barrage
    if(kind==='anti_armour'||kind==='anti-armor'||kind==='anti-armour')return a['anti-armor']
    if(kind==='flak')return a['anti-aircraft fire at one target group']
    if(!inf(p)&&p.kind!=='hq')return a['close assault, armor']
    if(/\bMG\b|machine[\s-]?gun|heavy weapons/i.test(p.name||''))return a['close assault, machinegun infantry']
    return a['close assault, other infantry']
  }
  function maxShot(p){
    if(/artillery|howitzer|\barty\b|field regt/i.test((p.unit_type||'')+' '+p.name))return 4
    if(/anti.tank|\bAT\b/i.test((p.unit_type||'')+' '+p.name))return 3
    const spec=data().unit[p.nation+':'+p.id_code]
    return Math.max(spec?.barrage?4:0,spec?.anti_armor?3:0,shotRate(p))
  }
  const unique=a=>[...new Set(a)]
  function newBlocks(prior,cp){
    const step=data().rules['49.13'].cp_per_step
    return Math.ceil((prior+cp)/step)-Math.ceil(prior/step)
  }
  const driven=(c,u)=>u?.moveStage===status(c)?u.moveCP:0
  function movementCost(c,ids,cp,path){
    check(Number.isFinite(cp)&&cp>=0,'Invalid movement CP.')
    const units=army(c).units
    return unique(ids).reduce((n,id)=>n+newBlocks(driven(c,units[id]),cp)*rate(c.view.pieces[id]),0)
  }
  // Charge only movement. Never infer distance from a counter's total CP
  // expenditure, which also includes digging, transfers and combat.
  function recordMovement(c,ids,cp){
    check(Number.isFinite(cp)&&cp>=0,'Invalid movement CP.')
    if(!cp)return
    const units=army(c).units
    for(const id of unique(ids)){
      const p=c.view.pieces[id]
      if(!combat(p)||p.side!==c.side)continue
      const u=units[id]??=book(p)
      u.moveCP=driven(c,u)+cp
      u.moveStage=status(c)
    }
  }
  function fireCost(c,ids,order={}){
    const kind=typeof order==='string'?order:Object.keys(order)[0]
    const detail=order?.[kind]||order
    const assignments=detail?.assignments, fires=detail?.fires
    let n=0
    for(const id of unique(ids)){
      const p=c.view.pieces[id]; if(!p?.toe)continue
      const mine=(rows)=>rows?.filter(row=>row.piece===id)||[]
      const sum=rows=>rows?.reduce((m,row)=>m+row.points,0)||0
      if(fires)n+=Math.min(p.toe,sum(mine(fires)))*shotRate(p,'barrage')
      else if(assignments){
        for(const a of mine(assignments)){
          n+=sum(a.anti_armour||a.anti_armor)*shotRate(p,'anti_armour')
          n+=sum(a.close_assault)*shotRate(p)
        }
      }else n+=Math.min(detail?.points??p.toe,p.toe)*shotRate(p,kind)
    }
    return Math.ceil(n)
  }
  const storesNeed=p=>(p.kind==='hq'||engineer(p))?1:4*(p.toe||0)
  const waterNeed=(p,s)=>{
    const assigned=s&&carrier(s,p.id)
    if(assigned)return assigned.count+Number(inf(p))
    return inf(p)?1+(p.motorised||0):(p.toe||0)
  }
  function book(p){
    return {fuel:Math.ceil(cpa(p)*rate(p)/5),ammo:(p.toe||0)*maxShot(p),water:0,stores:0,
      dry:0,short:0,half:false,pasta:false,cp:0,issue:0}
  }
  const mapCache=new WeakMap()
  function geography(c){
    const raw=c.map
    if(mapCache.has(raw))return mapCache.get(raw)
    const cells=new Map(),listed=new Map(), rail=new Set(), edges=new Map()
    // Some coast cells (notably D3616) are marked sea yet carry both
    // ends of the printed road and railway. Allow only that through route.
    const bridges=new Map()
    for(const e of raw.edges)if(e.b&&e.features.includes('road'))for(const h of [e.a,e.b]){
      bridges.set(h,(bridges.get(h)||0)+1)
    }
    for(const h of raw.hexes){
      if(h.terrain==='sea'&&!(bridges.get(h.id)>1))continue
      const [x,y]=xy(h.id)
      listed.set((h.sheet==='M'?'M':'')+x+','+y,h.id)
      cells.set(h.id,{...h,adj:[]})
    }
    // The source stores features at sheet seams as two rim records. Use
    // the union on the joined hexside, as in the map's seams.json.
    const direction={E:[1,0],NE:[0,1],NW:[-1,1],W:[-1,0],SW:[0,-1],SE:[1,-1]}
    for(const e of raw.edges){
      let b=e.b,link=e
      if(!b){
        if(!direction[e.side]||e.a.startsWith('M'))continue
        const [x,y]=xy(e.a),[dx,dy]=direction[e.side]
        b=listed.get((x+dx)+','+(y+dy))
        if(!b||b[0]===e.a[0])continue
        const prior=edges.get(e.a+b)
        link={features:unique([...(prior?.features||[]),...e.features]),up:e.up||prior?.up}
      }
      edges.set(e.a+b,link);edges.set(b+e.a,link)
      if(link.features.includes('railroad')&&/^[CDE]/.test(e.a)){rail.add(e.a);rail.add(b)}
    }
    for(const h of cells.values()){
      const [x,y]=xy(h.id)
      for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1],[-1,1],[1,-1]]){
        const id=listed.get((h.sheet==='M'?'M':'')+(x+dx)+','+(y+dy))
        if(!id)continue
        const edge=edges.get(h.id+id)
        if((h.terrain==='sea'||cells.get(id).terrain==='sea')&&!edge?.features.includes('road'))continue
        if(!edge?.features.includes('coast'))h.adj.push({to:id,features:edge?.features||[],up:edge?.up===id})
      }
    }
    const result={cells,rail};mapCache.set(raw,result)
    return result
  }
  const settlement=(c,h)=>geography(c).cells.get(h)?.settlement
  const waterSource=(c,h)=>!isMap(h)||['major-city','oasis'].includes(settlement(c,h))||!!army(c).pipe[h]
  const unlimited=(c,h,k)=>validHex(h)&&(c.side==='cw'&&data().bases.has(h)||k==='water'&&waterSource(c,h))
  const capacity=(c,h,k)=>{
    if(!isMap(h)||settlement(c,h)==='major-city')return Infinity
    const row=settlement(c,h)==='village'?'village':'other terrain'
    return data().chart('54.12').rows[row][kinds.indexOf(k)]
  }
  const hasDump=(c,h)=>!isMap(h)||settlement(c,h)==='major-city'||!!army(c).dumps[h]&&!army(c).loose?.[h]
  const yard=(c,h,k)=>hasDump(c,h)?capacity(c,h,k):data().chart('54.12').rows['not a dump'][kinds.indexOf(k)]
  function markLoose(c,h){
    if(!hasDump(c,h)){
      const s=army(c)
      s.loose??={}
      s.loose[h]=true
    }
  }
  const depot=(s,h)=>s.dumps[h]??=goods()
  function stock(s,h,cargo){
    const dump=depot(s,h)
    for(const k of kinds)dump[k]+=cargo[k]||0
    return dump
  }
  function park(s,h,type,count,attached=null){
    if(!count)return
    check(types.includes(type)&&quantity(count),'Invalid truck count.')
    const row=data().load[type]
    const t={id:'T'+(++s.serial),hex:h,type,count,cp:0,fuel:count*row.fuel_capacity,
      cargo:goods(),attached,bp:0,storm:0,column:0}
    s.trucks.push(t)
    return t
  }
  function deposit(c,hex,cargo){
    const h=norm(hex)
    check(validHex(h),'Invalid delivery hex.')
    for(const [k,n] of entries(cargo))if(k!=='trucks')supply(n,k)
    if(cargo.trucks)for(const [k,n] of entries(cargo.trucks))check(types.includes(k)&&quantity(n),'Invalid truck delivery.')
    const s=army(c),d=stock(s,h,cargo)
    if(s.loose)delete s.loose[h]
    for(const type of types)if(cargo.trucks?.[type])park(s,h,type,cargo.trucks[type])
    return d
  }
  function attachedCargo(c,h,ids){
    return !ids.length?[]:army(c).trucks.filter(t=>t.attached&&ids.includes(t.attached)&&!t.transit&&
      hexOf(c.view.pieces[t.attached])===h).map(t=>t.cargo)
  }
  function available(c,hex,key,ids=[]){
    const h=norm(hex)
    supply(0,key)
    if(unlimited(c,h,key))return Infinity
    const s=army(c)
    let n=s.dumps[h]?.[key]||0
    for(const lot of attachedCargo(c,h,ids))n+=lot[key]
    for(const id of unique(ids)){
      const p=c.view.pieces[id]
      if(p?.side===c.side&&hexOf(p)===h)n+=s.units[id]?.[key]||0
    }
    return n
  }
  function consume(c,hex,key,amount,ids=[]){
    const h=norm(hex)
    supply(amount,key)
    if(!amount||unlimited(c,h,key))return true
    const s=army(c),n=available(c,h,key,ids)
    check(n>=amount,'§'+({fuel:49,ammo:50,stores:51,water:52}[key])+'. '+h+' needs '+amount+' '+key+' and has '+n+'.')
    let left=amount-paid(s.dumps[h],key,amount)
    for(const lot of attachedCargo(c,h,ids))left-=paid(lot,key,left)
    for(const id of unique(ids)){
      if(!left)break
      const p=c.view.pieces[id]
      if(p?.side===c.side&&hexOf(p)===h)left-=paid(s.units[id],key,left)
    }
    return true
  }
  function damage(c,side,hex,pct,round=Math.ceil){
    check(Number.isFinite(pct)&&pct>=0&&pct<=100,'Invalid damage percentage.')
    const s=c.logistics[side]
    s.dummies=s.dummies.filter(x=>x!==norm(hex))
    const d=s.dumps[norm(hex)]
    if(!d)return 0
    let lost=0
    for(const k of kinds)lost+=paid(d,k,round(d[k]*pct/100))
    return lost
  }
  function lose(t,n){
    for(const k of kinds)t.cargo[k]-=Math.ceil(t.cargo[k]*n/t.count)
    t.fuel-=Math.ceil(t.fuel*n/t.count)
    t.count-=n
  }
  const contents=t=>t.rider?['riders']:kinds.filter(k=>t.cargo[k])
  function protectJobs(c,s,offer){
    const groups=s.trucks.filter(t=>!t.transit&&!t.abandoned&&isMap(t.hex))
    if(groups.length<2)return
    const priority=s.protectTrucks||'riders'
    const choices=new Set(['riders',...groups.map(t=>t.type),...groups.flatMap(contents)])
    for(const kind of choices)if(kind!==priority)offer('protect-'+kind,'Protect '+kind+(types.includes(kind)?' trucks':''),
      'Break ties when spreading truck losses · current priority is '+priority,null,-3,()=>{
        s.protectTrucks=kind
        emit(c,'Truck loss priority · protect '+kind+' when losses are otherwise equal.')
      },'Truck losses')
  }
  // Defender's standing preference breaks ties only after distributing hits
  // across classes and cargo. Reserve hits before reducing groups so rounding
  // of mixed loads occurs just once, even for simultaneous barrages.
  function allocateHits(s,rows,count,plan){
    const classes={},loads={},priority=s.protectTrucks||'riders'
    const cargo=new Map(rows.map(t=>[t,contents(t)]))
    let taken=0
    while(taken<count){
      let pick,best
      for(const t of rows){
        const n=plan.get(t)||0
        if(n>=t.count)continue
        const items=cargo.get(t)
        const spread=items.length?Math.max(...items.map(k=>loads[k]||0)):loads.empty||0
        const rank=[classes[t.type]||0,spread,+(priority===t.type||items.includes(priority)),n,items.length]
        if(best){const at=rank.findIndex((x,i)=>x!==best[i]);if(at<0||rank[at]>best[at])continue}
        pick=t;best=rank
      }
      if(!pick)break
      plan.set(pick,(plan.get(pick)||0)+1)
      classes[pick.type]=(classes[pick.type]||0)+1
      const items=cargo.get(pick)
      for(const k of items.length?items:['empty'])loads[k]=(loads[k]||0)+1
      taken++
    }
    return taken
  }
  function settleTrucks(c,side,plan,after=c.view,casualties=new Map()){
    const s=c.logistics[side]
    for(const [t,n] of plan){
      lose(t,n)
      if(!t.rider)continue
      const id=t.rider,p=c.view.pieces[id],survivor=after.pieces[id]
      const left=Math.min(survivor?.toe||0,Math.max(0,(p?.toe||0)-(casualties.get(id)||0)))
      if(left&&combat(survivor)&&t.count*lift(p,t.type)>=left){
        if(survivor.motorised>left)c.effect({kind:'motorise',piece:id,amount:left})
        continue
      }
      if(s.units[id])delete s.units[id].carrier
      delete t.rider
      if(combat(survivor)&&survivor.toe)c.effect({kind:'motorise',piece:id,amount:0})
    }
    s.trucks=s.trucks.filter(t=>t.count>0)
  }
  function truckLoss(c,side,hex,count,scope='all'){
    check(quantity(count),'Invalid truck loss.')
    const s=c.logistics[side],plan=new Map()
    const rows=s.trucks.filter(t=>t.hex===norm(hex)&&!t.transit&&(scope!=='unattached'||!t.attached))
    const n=allocateHits(s,rows,count,plan)
    if(n)settleTrucks(c,side,plan)
    return n
  }
  // §27.58. The raider module has already resolved the die and the choice
  // of truck group. Never substitute another group in the same hex.
  function raidTruck(c,side,id){
    const s=c.logistics?.[side],t=s?.trucks.find(x=>x.id===id)
    if(!t?.count||!isMap(t.hex)||t.attached||t.transit||t.abandoned||t.rider)return 0
    lose(t,1)
    if(!t.count)s.trucks=s.trucks.filter(x=>x!==t)
    if(s.plot?.id===id)delete s.plot
    return 1
  }
  function riderLoss(c,side,id,n){
    check(quantity(n),'Invalid infantry loss.')
    const p=c.view.pieces[id],s=c.logistics?.[side]
    if(!n||!s?.units||p?.side!==side||p.carriable!=='infantry')return 0
    const t=carrier(s,id)
    if(!t||t.hex!==hexOf(p))return 0
    // §40.61 uses the physical trucks carrying the strafed infantry. Earlier
    // strikes in a single air resolution may already have reduced this lift.
    const per=lift(p,t.type),riding=Math.min(p.toe,Math.floor(t.count*per))
    const lost=Math.min(n,riding),count=Math.min(t.count,Math.ceil(lost/per))
    if(count)settleTrucks(c,side,new Map([[t,count]]),c.view,new Map([[id,p.toe-riding+lost]]))
    return count
  }
  // §12.46. Determine every eligible roll before applying simultaneous losses.
  // The public report must never identify a blind barrage's underlying unit.
  function truckBarrages(c,events,after){
    const attacks=[],plans={axis:new Map(),cw:new Map()},casualties=new Map()
    const columns=data().chart('12.6').results.truck
    for(const {barrage:b} of events){
      if(!b?.points)continue
      const p=c.view.pieces[b.victim||b.target],h=hexOf(p)
      if(!h||p.side===b.side)continue
      const s=c.logistics[p.side],parent=c.view.pieces[p.attached_to||p.parent]
      const leader=parent?.side===p.side&&hexOf(parent)===h?parent.id:null
      const rows=s.trucks.filter(t=>t.count&&t.hex===h&&!t.abandoned&&!t.transit&&
        t.attached&&(t.attached===p.id||t.attached===leader))
      if(!rows.length)continue
      // Addendum 12.46 denies trucks the target's terrain protection.
      const col=Math.min(8,Math.floor((b.points-1)/2)+Math.max(0,b.shift||0))
      const roll=10*c.roll()+c.roll()
      const [outcome]=entries(values(columns)[col]).find(([,range])=>{
        const [lo,hi]=range.split('-').map(Number)
        return roll>=lo&&roll<=hi
      })
      const plan=plans[p.side],t=rows.find(t=>t.rider===p.id)
      let carried=0
      if(t&&p.carriable==='infantry'){
        const gone=casualties.get(p.id)||0
        const lost=Math.min(p.toe-gone,b.losses??b.result?.lose??0)
        casualties.set(p.id,gone+lost)
        // Table 12.6 calls for one additional truck point per lost infantry point.
        if(lost){
          carried=Math.min(lost,t.count-(plan.get(t)||0))
          if(carried)plan.set(t,(plan.get(t)||0)+carried)
        }
      }
      attacks.push({side:p.side,rows,roll,hits:Number(outcome)||0,carried})
    }
    for(const {side,rows,roll,hits,carried} of attacks){
      const n=allocateHits(c.logistics[side],rows,hits,plans[side])
      emit(c,'§12.46 · '+side.toUpperCase()+' trucks · d66 '+roll+' · '+n+' truck point'+(n===1?'':'s')+' lost'+
        (carried?' plus '+carried+' carrying infantry.':'.'))
    }
    for(const side of ['axis','cw'])if(plans[side].size)settleTrucks(c,side,plans[side],after,casualties)
  }

  // Load the supplied scenario directly. Vague placement choices are decided by
  // a fixed priority so reloading or asking for legal actions consumes no dice.
  function place(label){
    if(!label)return null
    if(/Tripoli/i.test(label))return 'Tripoli'
    const hex=label.match(/[A-E]\d{4}/)?.[0]
    if(hex)return hex
    if(/^2501/.test(label))return 'E2501'
    if(/Mechili/i.test(label))return 'B4921'
    for(const [name,id] of entries(data().places))if(label.includes(name))return id
    return null
  }
  function divide(s,hexes,cargo){
    if(!hexes.length)return
    for(const [i,h] of hexes.entries()){
      const batch=goods()
      for(const k of kinds){
        const n=cargo[k]||0
        batch[k]=Math.floor(n/hexes.length)+(i<n%hexes.length?1:0)
      }
      stock(s,h,batch)
    }
  }
  function stacks(c,side=c.side){
    const out={}
    for(const p of bySide(c,side))(out[hexOf(p)]??=[]).push(p)
    return out
  }
  function setup(c,side){
    const s=c.logistics[side],source=data().groups[c.group-1][side==='axis'?'axis':'commonwealth']
    const axis=side==='axis', units=stacks(c,side), locations=keys(units), g=c.group
    const enemy=unique(bySide(c,other(side)).map(hexOf))
    const air=values(c.air?.[side]?.bases||{}).filter(b=>!b.offmap&&isMap(b.hex))
    const bases=air.map(b=>b.hex)
    const fallback=axis?['C4807','A1816','B4432','D3328'][g-1]:['C4131','A2021','C3532','E3002'][g-1]
    if(g===3)s.temporarySites=[axis?'B4921':'C4131']
    const start=source.supply
    const priorities=locations.slice().sort((a,b)=>units[b].length-units[a].length)
    const forward=priorities.filter(h=>h[0]===(axis?'D':'E'))
    const front=unique([...forward,...(axis?['D2931','D3032','D2833','D3131','D3327']:['E3002','E2805','E2403','E3101','E3001'])])
    for(const row of Array.isArray(start.dumps)?start.dumps:[]){
      const h=place(row.at)
      if(h)stock(s,h,row)
      else if(g===1){
        const fallback=axis?(row.at==='Dump 1'?'C4707':'C4507'):'C3922'
        const libya=priorities.filter(x=>x[0]==='C'&&+x.slice(3)<=20&&!enemy.some(y=>distance(x,y)<=4)&&!s.dumps[x])
        stock(s,axis?(libya[0]||fallback):fallback,row)
      }else if(g===4){
        divide(s,row.at==='map D dumps'?front.slice(0,4):['A1816','B4921','B4933','B4432','C4504','C4507'],row)
      }
    }
    if(g===2){
      const h=axis?['A1716','A2109','A2006']:start.pool.at.map(place)
      divide(s,h.slice(0,start.pool.active_dumps),start.pool)
      s.dummies=axis?['A2207','A2206']:h.slice(start.pool.active_dumps)
    }else if(g===3){
      const h=axis?['B4933','B4432','B4730']:['C3532','C3419','C3721','D3612']
      divide(s,h,start.pool)
      s.dummies=axis?['B5501','B4104']:['D3701','C3823']
    }else if(g===4&&axis){
      s.dummies=['B4903','A2308','D3405']
    }else if(g===4&&!axis){
      const totals=c.air?start:start.air_abstracted
      divide(s,['E3002','E2805','E2403','E3001','E3101'],totals.front_line_total)
      divide(s,['E3005','E3007','E3109','E2212','E2904'],totals.other_total)
      s.dummies=['E2208','E2417','E3012']
    }else if(g===1){
      s.dummies=axis?['C4308','C4706']:['D3701']
    }
    s.dummies=s.dummies.filter(h=>!s.dumps[h])
    if(!axis)for(const h of data().bases)depot(s,h)
    if(bases.length){
      divide(s,bases,start.airfields_total||start.air_facilities_total||goods())
      for(const b of air){
        const small=b.maximum<=3||/strip|basin|alighting/i.test(b.kind||b.type||'')
        stock(s,b.hex,(small?start.each_strip_basin_area:start.each_airfield)||goods())
      }
    }
    for(const p of bySide(c,side))s.units[p.id]=book(p)
    let j=0
    function first(at,counts){
      const pos=place(at)
      const h=units[pos]?pos:pos&&isMap(pos)?nearest(pos,locations):priorities[j++%priorities.length]
      if(!h)return
      const parent=units[h].find(p=>p.kind==='hq')||units[h][0]
      for(const k of types)park(s,h,k,counts?.[k],parent.id)
    }
    for(const row of source.land)first(row.at,row.first_line_trucks)
    if(source.trucks_first_line_italian_pool){
      const it=locations.filter(h=>units[h].some(p=>p.nation==='it'))
      for(const [i,h] of it.entries()){
        const q={}
        for(const k of types){
          const n=source.trucks_first_line_italian_pool[k]
          q[k]=Math.floor(n/it.length)+(i<n%it.length?1:0)
        }
        first(h,q)
      }
    }
    // One convoy counter per truck type at each selected source. §59.44.
    const src=keys(s.dumps).filter(h=>isMap(h)&&!bases.includes(h)&&!data().bases.has(h))
    for(const [at,count] of entries(source.trucks_2nd_3rd_line)){
      if(at.startsWith('max_'))continue
      const airfield=/air facilit/i.test(at)
      if(airfield&&!bases.length)continue
      const origin=place(at)
      const avoid=h=>g===3&&!axis&&distance(h,'C4807')<=5
      const h=airfield?bases.filter(x=>!avoid(x)).slice(0,3):origin?[origin]:src.filter(x=>!avoid(x)).slice(0,5)
      const picks=h.length?h:[fallback]
      for(const k of types){
        const n=count[k]||0
        for(let i=0;i<picks.length;i++)park(s,picks[i],k,Math.floor(n/picks.length)+(i<n%picks.length?1:0))
      }
    }
    if(c.scenario==='short-campaign-game'&&axis){
      const q=data().groups[4].short_campaign_adjustments.axis_trucks
      for(const type of types){
        const actual=s.trucks.filter(t=>t.type===type).reduce((n,t)=>n+t.count,0)
        park(s,'Tripoli',type,Math.max(0,q[type]-actual))
      }
    }
    // §59.45 permits extra starting cargo. Allocate starter rations and water
    // within the printed lift of the first-line vehicles at each deployment hex.
    for(const [h,list] of entries(units)){
      const trucks=s.trucks.filter(t=>t.hex===h&&t.attached)
      let stores=Math.max(0,list.reduce((a,p)=>a+storesNeed(p),0)-(s.dumps[h]?.stores||0))
      let water=list.reduce((a,p)=>a+6*waterNeed(p,s)+(pasta(p)?1:0),0)
      for(const t of trucks){
        const row=data().load[t.type]
        const w=Math.min(water,Math.ceil(row.water*t.count/3))
        t.cargo.water=w;water-=w
        const meals=Math.min(stores,Math.floor((t.count-w/row.water)*row.stores))
        t.cargo.stores=meals;stores-=meals
      }
    }
  }
  function create(c){
    const state={version:1,wells:{}}
    for(const side of ['axis','cw']){
      state[side]={dumps:{},units:{},trucks:[],serial:0,dummies:[],pipe:{},pipeline:{},rail:{},wrecks:[],
        applied:{},blown:{},captured:{},received:{},actions:[],half:{},stage:'',turn:0}
      setup({...c,logistics:state,side},side)
    }
    // §62.5. The printed extension follows the straight track from the
    // Crusader railhead to Bir Khamsa. The railhead itself is a rail hex.
    if(c.group===3)for(const h of ['C3330','C3229','C3130','C3029'])state.cw.pipeline[h]=true
    if(c.map?.hexes&&c.map?.edges)refresh({...c,logistics:state})
    return state
  }
  function restrictions(c,ids){
    const result={noMove:false,noAssault:false,noExcess:false,noEnemyZoc:false,defenceMultiplier:1,
      noAmmo:false,fuelShift:0,cpSpent:0,halfRations:false,pasta:false,pastaDisorganised:false}
    const s=army(c)
    for(const id of ids){
      const p=c.view.pieces[id],u=s.units[id]
      if(!u||!combat(p))continue
      const h=hexOf(p),dry=u.dry>0||!!u.engineDry
      const noAmmo=!!p.toe&&!u.ammo&&!available(c,h,'ammo',[id])
      const noFuel=!u.fuel&&rate(p)>0&&!available(c,h,'fuel',[id])
      const tank=/tank|armou?red car|recc|recon/i.test(p.unit_type||'')&&!/anti/i.test(p.unit_type)
      result.noMove||=dry&&(vehicle(p)||!!u.carrier)
      result.noAssault||=dry||noAmmo||noFuel&&(tank||inf(p))
      result.noEnemyZoc||=u.half||noAmmo
      result.noExcess||=u.half||u.pasta||dry
      result.noAmmo||=noAmmo
      result.halfRations||=u.half
      result.pasta||=u.pasta
      if(noFuel&&tank)result.fuelShift=2
      if(dry)result.defenceMultiplier=.5
      result.pastaDisorganised||=u.pasta&&p.cohesion?.level<=-10
      result.cpSpent=Math.max(u.cp,result.cpSpent)
    }
    return result
  }
  function scoreReady(c,id){
    const p=c.view.pieces[id]
    if(!combat(p)||p.kind!=='combat'||!p.toe)return false
    const campaign=c.scenario.includes('campaign'), crusader=c.scenario==='operation-crusader'
    if(!crusader&&!campaign&&c.scenario!=='the-long-retreat'||c.scenario==='italian-campaign')return true
    const side=p.side,h=hexOf(p),owner={...c,side},s=army(owner)
    // Price the whole defending garrison when every holder must be supplied.
    const targets=campaign?[p]:bySide(owner).filter(x=>x.kind==='combat'&&x.toe&&hexOf(x)===h)
    const demand=goods()
    for(const x of targets){
      const inv=s.units[x.id]||goods()
      demand.stores+=Math.max(0,storesNeed(x)*(crusader?4:1)-inv.stores)
      demand.ammo+=Math.max(0,x.toe*maxShot(x)*(crusader||campaign?3:2)-inv.ammo)
      demand.fuel+=Math.max(0,(crusader?0:4)*rate(x)-inv.fuel)
      const mounted=carrier(s,x.id)
      if(mounted&&!crusader)demand.fuel+=Math.max(0,mounted.count*4-mounted.fuel)
      demand.water+=Math.max(0,(crusader?12:campaign?3:0)*waterNeed(x,s)-inv.water)
    }
    const onTruck=s.trucks.filter(t=>t.hex===h&&!t.abandoned&&!t.transit)
    return kinds.every(k=>k==='stores'&&settlement(owner,h)==='oasis'||
      demand[k]<=available(owner,h,k)+onTruck.reduce((n,t)=>n+t.cargo[k],0))
  }

  function capture(c,h){
    const s=army(c),enemy=c.logistics[other(c.side)],d=enemy.dumps[h]
    if(d&&!bySide(c,other(c.side)).some(x=>hexOf(x)===h)){
      const cargo={...d,ammo:Math.ceil(d.ammo/3),stores:Math.floor(d.stores/2)}
      if(enemy.loose?.[h]){markLoose(c,h);delete enemy.loose[h]}
      else if(s.loose)delete s.loose[h]
      stock(s,h,cargo);delete enemy.dumps[h]
      s.captured[h]=status(c)
      emit(c,'Captured '+h+' · '+cargo.ammo+' ammunition, '+cargo.stores+' stores, '+cargo.fuel+' fuel and '+cargo.water+' water.')
    }
    if(enemy.dummies.includes(h))enemy.dummies=enemy.dummies.filter(x=>x!==h)
  }
  function captureWrecks(c,h,pieces){
    const enemy=c.logistics[other(c.side)],s=army(c)
    if(!enemy.wrecks.length)return
    const body=pieces.map(id=>c.view.pieces[id]).find(p=>p?.kind==='combat'&&p.toe&&
      ['battalion','regiment','brigade','division'].includes(p.equivalent))
    if(!body)return
    const {cells}=geography(c),a=cells.get(h)
    if(!a)return
    const guards=bySide(c,other(c.side))
    for(const w of enemy.wrecks){
      if(!w.count||w.towRoad||distance(h,w.hex)>1||guards.some(p=>hexOf(p)===w.hex))continue
      if(hostileZones(c).includes(w.hex))continue
      const edge=a.adj.find(e=>e.to===w.hex)
      if(h!==w.hex&&(!edge||vehicle(body)&&!edgeCost(c,routing(c),a,edge,false)))continue
      const taken={...w,hex:h,origin:w.origin||other(c.side),captured:status(c),capturedFrom:w.hex,relocated:false}
      if(w.cargo)taken.cargo={...w.cargo,ammo:Math.ceil(w.cargo.ammo/3),stores:Math.floor(w.cargo.stores/2)}
      s.wrecks.push(taken)
      emit(c,h+' · captured '+w.count+' broken '+w.type+' truck points.')
      w.count=0;w.fuel=0;w.cargo=goods()
    }
  }
  function synchronise(c){
    const s=army(c),enemy=c.logistics[other(c.side)],groups=stacks(c)
    for(const t of s.trucks)if(t.attached){
      const leader=c.view.pieces[t.attached]
      if(combat(leader))t.hex=hexOf(leader)
      else{
        if(t.rider)delete s.units[t.rider].carrier
        delete t.rider;t.attached=null
      }
    }
    for(const [h,pieces] of entries(groups)){
      for(const p of pieces)s.units[p.id]??=book(p)
      capture(c,h)
      if(enemy.pipeline[h])breakPipe(c,other(c.side),h)
    }
  }
  function evaporate(c,pct,hot){
    const s=army(c),lost={water:0,fuel:0}
    const spill=(a,k)=>{const n=Math.floor(a[k]*pct/100);a[k]-=n;lost[k]+=n}
    for(const [h,d] of entries(s.dumps))if(isMap(h)){
      spill(d,'fuel')
      if(!waterSource(c,h))spill(d,'water')
    }
    for(const t of s.trucks)if(isMap(t.hex)&&!t.transit){
      spill(t.cargo,'fuel');spill(t.cargo,'water')
      if(!hot)spill(t,'fuel')
    }
    if(!hot)for(const p of bySide(c)){
      const u=s.units[p.id]
      spill(u,'fuel');spill(u,'water')
    }
    if(lost.water||lost.fuel)emit(c,(hot?'Heat':'Evaporation')+' · '+pct+'% lost, '+lost.fuel+' fuel and '+lost.water+' water.')
  }
  function meals(c,h){
    const s=army(c),local=s.dumps[h]
    const trucks=s.trucks.filter(t=>!t.transit&&!t.abandoned&&(t.attached||t.staged)&&t.hex===h)
    const availableGoods=trucks.map(t=>t.cargo)
    if(local)availableGoods.push(local)
    const balance=k=>unlimited(c,h,k)||k==='stores'&&settlement(c,h)==='oasis'?Infinity:
      availableGoods.reduce((n,t)=>n+t[k],0)
    const pay=(k,n,receipt)=>{
      if(!n||balance(k)===Infinity)return true
      if(balance(k)<n)return false
      for(const [i,lot] of availableGoods.entries()){
        if(!n)break
        const amount=paid(lot,k,n)
        if(amount&&receipt)receipt.push({from:trucks[i]?.id||h,amount})
        n-=amount
      }
      return true
    }
    return {balance,pay}
  }
  function prisoners(c,guards=false){
    const s=army(c)
    for(const [h,n] of entries(c.view[guards?'guards':'prisoners']?.[c.side]||{})){
      let need=guards?2*n:Math.ceil(n/5)
      const order=unique([h,...keys(s.dumps)]).sort((a,b)=>distance(h,a)-distance(h,b))
      for(const base of order){
        const office=meals(c,base), qty=Math.min(need,office.balance('stores'))
        if(office.pay('stores',qty))need-=qty
        if(!need)break
      }
      if(need)emit(c,h+' · '+(guards?'guards':'prisoners')+' short by '+need+' stores.')
    }
  }
  function feed(c){
    const s=army(c)
    prisoners(c);prisoners(c,true)
    s.prisoners=status(c)
    let hungry=0,rations=0,losses=0,shortWater=0
    for(const [h,pieces] of entries(stacks(c))){
      const office=meals(c,h)
      const need=pieces.reduce((n,p)=>n+storesNeed(p),0)
      const half=!!s.half[h]&&office.balance('stores')<need
      for(const p of pieces){
        const u=s.units[p.id],n=storesNeed(p)
        u.half=half&&n>=4
        u.pasta=pasta(p)&&!office.pay('water',1)
        if(u.pasta)shortWater++
        if(office.pay('stores',u.half?n/2:n)){u.short=0;if(u.half)rations++;continue}
        u.half=false;u.short++;hungry++
        c.effect({kind:'cohesion',piece:p.id,amount:1})
        if(inf(p)&&u.short%2===0){
          const lost=Math.min(p.toe||0,Math.round((p.toe||0)*u.short/100))
          if(lost){c.effect({kind:'loss',piece:p.id,amount:lost});losses+=lost}
        }
      }
    }
    s.half={};s.turn=c.turn
    emit(c,'Stores issued · '+rations+' units on half rations, '+hungry+' without stores, '+losses+' TOE lost.'+
      (shortWater?' '+shortWater+' Italian battalions short of cooking water.':''))
    evaporate(c,c.side==='cw'&&c.turn<=46?9:6,false)
  }
  const longitude=h=>33*h.charCodeAt(0)+Number(h.slice(3))+(Number(h.slice(1,3))%2?0:.5)
  const railDirection=(from,to)=>longitude(to)>longitude(from)?'east':'west'
  function railNetwork(c){
    const {rail}=geography(c),built=c.view.built_hexsides?.railroads||[]
    // Exclude the Delta's decorative network east of Alexandria and the
    // historically unused Benghazi–Barce line (§8.71).
    return new Set([...rail,...built.flat()].filter(h=>/^[CDE]/.test(h)&&
      (h[0]!=='E'||Number(h.slice(3))<=13||h==='E3714')))
  }
  function railComponents(c,rail){
    const seen=new Set(),links=new Set(),lines=[]
    for(const [a,b] of c.view.built_hexsides?.railroads||[]){links.add(a+b);links.add(b+a)}
    const {cells}=geography(c)
    for(const h of rail){
      if(seen.has(h))continue
      const line=new Set([h])
      for(const a of line){
        seen.add(a)
        for(const e of cells.get(a)?.adj||[]){
          if(rail.has(e.to)&&(e.features.includes('railroad')||links.has(a+e.to)))line.add(e.to)
        }
      }
      lines.push(line)
    }
    return lines
  }
  function railAllowed(c,from,to){
    const s=army(c)
    if(!s||!isMap(from)||!isMap(to)||from===to)return false
    const side=c.side,dir=railDirection(from,to)
    if(s.stage===status(c)){
      if(s.hauled===-1||s.freight===dir||s.troops?.includes(dir))return false
      if(s.hauled>0&&!s.freight)return false
    }
    if(side==='cw'&&period(c).last&&s.closed!==period(c).month)return false
    const rail=railHexes(c)
    for(const h of hostileZones(c))rail.delete(h)
    const line=railComponents(c,rail).find(x=>x.has(from)&&x.has(to))
    if(!line)return false
    if(side==='axis'&&(line.size<5||[...line].reduce((a,h)=>a+(s.rolling?.[h]||0),0)<900))return false
    return true
  }
  function railHop(c,from,to,count,commit=false){
    if(c.side!=='cw'||!quantity(count)||!count||count>10||!railAllowed(c,from,to))return null
    if(commit){
      const s=army(c)
      s.troops??=[]
      s.troops.push(railDirection(from,to))
      emit(c,'Railway · '+count+' replacements from '+from+' to '+to+'.')
    }
    return {from,to,count,arrived:count,stages:0,stacking:count/5}
  }
  function updateRail(c){
    const s=army(c),working=plumbing(c)
    if(c.side==='axis'&&s.rolling){
      const viable=new Set(railComponents(c,working).filter(line=>line.size>=5).flatMap(line=>[...line]))
      for(const h of keys(s.rolling))if(!viable.has(h))delete s.rolling[h]
    }
  }
  function refresh(c){
    if(!c.logistics?.cw)return
    for(const side of ['cw','axis'])updateRail({...c,side})
  }
  // Keep fuel physically associated with the surviving native breakdown
  // points. Destroyed vehicles never create a siphonable balance.
  function brokenFuel(c,event,after){
    const b=event['broke-down']
    if(b?.points>0){
      const p=c.view.pieces[b.piece]||after.pieces[b.piece],s=c.logistics[p?.side],u=s?.units[b.piece]
      if(!u?.fuel||!p?.toe)return
      const countAt=(v,h)=>(v.broken_down?.[h]||[]).reduce((n,w)=>n+(w.weapon===b.weapon&&w.side===p.side?w.points:0),0)
      const choices=keys(after.broken_down||{}).filter(h=>countAt(after,h)>countAt(c.view,h))
      const final=hexOf(after.pieces[b.piece])||hexOf(p)
      const h=choices.includes(final)?final:choices[0]||final
      if(!isMap(h))return
      const n=Math.min(p.toe,b.points),fuel=paid(u,'fuel',Math.floor(u.fuel*n/p.toe))
      if(fuel){
        s.vehicleFuel??=[]
        s.vehicleFuel.push({hex:h,weapon:b.weapon,points:n,fuel,origin:p.side})
      }
      return
    }
    const capture=event['wrecks-captured'],tow=event.towed
    const repair=event['field-repaired']||event['facility-repaired']
    if(!capture&&!tow&&!repair)return
    const by=capture&&c.view.pieces[capture.by]?.side
    const owner=by?other(by):tow?.side||c.side
    const s=c.logistics[owner]
    if(!s?.vehicleFuel?.length)return
    const from=capture?.hex||tow?.from||repair?.hex,name=tow?.weapon||repair?.weapon
    let remaining=capture?.points??tow?.points??repair?.repaired??0
    for(const x of [...s.vehicleFuel]){
      if(!remaining||x.hex!==from||name&&name!==x.weapon)continue
      const n=Math.min(remaining,x.points),fuel=paid(x,'fuel',Math.floor(n*x.fuel/x.points))
      if(fuel&&(by||tow)){
        const next=by?c.logistics[by]:s
        next.vehicleFuel??=[]
        next.vehicleFuel.push({hex:tow?.to||from,weapon:x.weapon,points:n,fuel,origin:x.origin})
      }else if(fuel&&repair&&s.dumps[from])stock(s,from,{fuel})
      x.points-=n;remaining-=n
    }
    s.vehicleFuel=s.vehicleFuel.filter(x=>x.points>0&&x.fuel>0)
  }
  function salvageFuel(c,h){
    const sources=[]
    for(const owner of ['axis','cw']){
      const s=c.logistics[owner]
      const add=(group,list,accept,label)=>{
        for(const [i,x] of (list||[]).entries()){
          if(!x.fuel||x.hex!==h||!accept(x))continue
          sources.push({id:group+'-'+owner+'-'+i,unit:x,label:label(x)})
        }
      }
      add('truck',s.trucks,t=>owner!==c.side&&t.abandoned,t=>'abandoned '+t.type+' trucks')
      add('wreck',s.wrecks,w=>!w.towRoad&&w.count&&(w.origin||owner)!==c.side,w=>'broken '+w.type+' trucks')
      add('vehicle',s.vehicleFuel,v=>v.points&&v.origin!==c.side,v=>'broken '+v.weapon)
    }
    return sources
  }
  function landEvents(c,events,after=c.view){
    let changed=false,rail
    const axis=c.logistics.axis
    if(events.some(e=>e.barrage))truckBarrages(c,events,after)
    for(const e of events){
      brokenFuel(c,e,after)
      const movement=e.railed||e.moved
      if(!movement)continue
      const {pieces=[],from,to}=movement
      // §27. A raider's passage alone does not occupy a hex. Its owner
      // must choose a raid and pay for the attempt to damage anything.
      if(pieces.length&&pieces.every(id=>(c.view.pieces[id]||after.pieces[id])?.kind==='raider'))continue
      const side=c.view.pieces[pieces[0]]?.side||c.side
      const owner=side===c.side?c:{...c,side},s=army(owner)
      if(e.moved)for(const id of pieces)if(s.units[id])s.units[id].used=status(c)
      if(e.railed){
        check(railAllowed(owner,from,to),'§54.31 Railway closed or already used in this direction.')
        s.troops??=[]
        s.troops.push(railDirection(from,to))
        for(const t of s.trucks)if(t.attached&&pieces.includes(t.attached))t.hex=to
      }
      rail??=railNetwork(c)
      if(rail.has(to)){
        if(side==='axis')axis.rail[to]=true
        else delete axis.rail[to]
        changed=true
      }
      if(rail.has(from))changed=true
      const enemy=c.logistics[other(side)]
      if(enemy.pipeline[to]){delete enemy.pipeline[to];changed=true}
      if(enemy.dumps[to]||enemy.dummies.includes(to))capture({...owner,view:after},to)
      if(enemy.wrecks.length)captureWrecks({...owner,view:after},to,pieces)
    }
    if(changed||JSON.stringify(after.built_hexsides?.railroads)!==JSON.stringify(c.view.built_hexsides?.railroads)||
      JSON.stringify(after.destroyed_railroads)!==JSON.stringify(c.view.destroyed_railroads)){
      refresh({...c,view:after})
    }
  }
  function railHexes(c){
    const s=army(c),set=railNetwork(c)
    const opponents=bySide(c,other(c.side)).map(hexOf)
    const farthest=Math.max(-1,...opponents.filter(h=>set.has(h)).map(longitude))
    for(const h of c.view.destroyed_railroads||[])set.delete(h)
    if(c.side==='cw'){
      for(const h of set)if(longitude(h)<=farthest)set.delete(h)
    }else{
      const enemy=new Set(opponents),held=new Set(bySide(c).map(hexOf))
      for(const h of set)if(enemy.has(h)||!s.rail[h]&&!held.has(h))set.delete(h)
    }
    return set
  }
  function waterRail(c,rail){
    if(c.side==='cw')return new Set(rail||railHexes(c))
    if(c.group!==4)return new Set()
    // §63.73. The Axis starts with a water line from Tobruk up to the
    // break west of El Alamein. This does not grant any train capacity.
    const line=railNetwork(c)
    for(const h of c.view.destroyed_railroads||[])line.delete(h)
    for(const p of bySide(c,'cw'))line.delete(hexOf(p))
    return line
  }
  function plumbing(c){
    const s=army(c),rail=railHexes(c),water=waterRail(c,rail)
    s.pipe={}
    for(const h of keys(s.railPipeCuts||{}))water.delete(h)
    for(const line of railComponents(c,water)){
      const fed=c.side==='axis'?line.has('C4807'):line.has('E3613')||line.has('E3714')
      if(fed)for(const h of line)s.pipe[h]=true
    }
    for(let pass=0;pass<=keys(s.pipeline).length;pass++){
      let added=false
      for(const h of keys(s.pipeline)){
        if(!s.pipe[h]&&geography(c).cells.get(h)?.adj.some(e=>s.pipe[e.to]||settlement(c,e.to)==='major-city')){
          s.pipe[h]=true;added=true
        }
      }
      if(!added)break
    }
    return rail
  }
  function breakPipe(c,side,h,raid=false){
    const owner={...c,side},s=army(owner)
    if(!s||!s.pipeline[h]&&!s.pipe[h])return false
    if(waterRail(owner).has(h)){
      // §27.52 addendum. Only the explicit raid can sever a working
      // railway's water service without also destroying the railway.
      if(!raid||s.railPipeCuts?.[h])return false
      s.railPipeCuts??={}
      s.railPipeCuts[h]=true
    }else if(!s.pipeline[h])return false
    delete s.pipeline[h]
    plumbing(owner)
    return true
  }
  function draw(c,h){
    const s=army(c),well=c.logistics.wells[h]??={}
    const type=settlement(c,h)==='bir'?'bir':'town', chart=data().chart('52.7')
    well.last=status(c)+c.side
    if(well.depleted||well.poisoned){
      if(well.poisoned)delete well.secretPoison
      else delete well.secretDry
      emit(c,h+' · well '+(well.poisoned?'poisoned.':'depleted.'))
      return
    }
    const die=c.roll(),n=chart[type][die-1]
    markLoose(c,h)
    const d=depot(s,h),hold=Math.min(n,Math.max(0,capacity(c,h,'water')-d.water))
    d.water+=hold
    if(chart.depletion_check[type].includes(die)&&c.roll()===1){well.depleted=true;well.secretDry=c.side}
    emit(c,h+' · drew '+hold+' water on '+die+'.')
  }
  function hydrate(c){
    const s=army(c)
    if(s.prisoners!==status(c)){prisoners(c);s.prisoners=status(c)}
    let thirsty=0,losses=0,issued=0
    for(const [h,pieces] of entries(stacks(c))){
      const supply=meals(c,h)
      const need=pieces.reduce((n,p)=>n+waterNeed(p,s)*daily(c),0)
      if(need>supply.balance('water')&&canDraw(c,h))draw(c,h)
      const office=meals(c,h)
      // Issue drinking water to all infantry before reserving vehicle water.
      // A shortage of coolant alone does not kill infantry.
      for(const p of pieces){
        const u=s.units[p.id]
        u.issue=0;delete u.waterReceipt;delete u.engineDry
        if(!inf(p))continue
        if(office.pay('water',daily(c))){u.dry=0;issued+=daily(c)}
        else{
          u.dry++;thirsty++
          if(u.dry>1&&p.toe>0){c.effect({kind:'loss',piece:p.id,amount:1});losses++}
        }
      }
      for(const p of pieces){
        const u=s.units[p.id],n=(waterNeed(p,s)-Number(inf(p)))*daily(c),receipt=[]
        if(!n||inf(p)&&u.dry)continue
        if(office.pay('water',n,receipt)){
          u.dry=0;issued+=n;u.issue=n
          if(receipt.length)u.waterReceipt=receipt
        }else{
          if(inf(p))u.engineDry=true
          else u.dry++
          thirsty++
        }
      }
    }
    emit(c,'Water · '+issued+' points issued, '+thirsty+' dry units'+(losses?', '+losses+' TOE lost.':'.'))
  }
  const poisonKnown=(c,w)=>w?.poisoned&&(!w.secretPoison||w.secretPoison===c.side)
  const dryKnown=(c,w)=>w?.depleted&&(!w.secretDry||w.secretDry===c.side)
  function canDraw(c,h){
    const w=c.logistics.wells[h]
    return !waterSource(c,h)&&['village','bir'].includes(settlement(c,h))&&
      !poisonKnown(c,w)&&!dryKnown(c,w)&&w?.last!==status(c)+c.side
  }
  function releaseUnused(c){
    const s=army(c)
    for(const p of bySide(c)){
      const u=s.units[p.id],h=hexOf(p)
      if(!u.issue)continue
      if(!p.cp_spent&&!u.cp&&u.used!==status(c)&&u.issueHex===h){
        // Legacy saves hold only the issue total. New saves identify the
        // original lot so a stationary truck receives its water back.
        const lots=u.waterReceipt||(!waterSource(c,h)?[{from:h,amount:u.issue}]:[])
        for(const lot of lots){
          const t=s.trucks.find(t=>t.id===lot.from&&t.hex===h)
          let n=lot.amount
          if(t){
            const row=data().load[t.type]
            const space=t.count-kinds.reduce((sum,k)=>sum+t.cargo[k]/row[k],0)
            const qty=Math.min(n,Math.max(0,Math.floor(space*row.water+1e-8)))
            t.cargo.water+=qty;n-=qty
          }
          if(n&&s.dumps[h])stock(s,h,{water:n})
        }
      }
      u.issue=0;delete u.waterReceipt
    }
  }
  function begin(c){
    const s=army(c),mark=c.phase+'/'+status(c)
    if(s.applied[mark])return
    s.applied[mark]='opened'
    synchronise(c)
    s.actions=[]
    if(s.stage!==status(c)){
      s.stage=status(c);s.received={};s.blown={};s.hauled=0;s.freight='';s.troops=[];s.builders=[]
      s.wrecks=s.wrecks.filter(w=>w.count>0)
      if(s.vehicleFuel)s.vehicleFuel=s.vehicleFuel.filter(x=>x.points&&x.fuel)
      for(const [h,stamp] of entries(s.siteHits||{}))if(stamp!==status(c)){
        if(!s.siteProjects?.some(p=>p.hex===h))s.closedSites=(s.closedSites||[]).filter(x=>x!==h)
        delete s.siteHits[h]
      }
      for(const u of values(s.units))u.cp=0
      for(const t of s.trucks)if(t.driving!==s.stage)resetDrive(t,s.stage)
      for(const [h,w] of entries(c.logistics.wells))if(w.depleted&&onSheet(c,'rainstorm',h)){w.depleted=false;delete w.secretDry}
      const rail=railNetwork(c)
      for(const p of bySide(c))if(rail.has(hexOf(p)))s.rail[hexOf(p)]=true
      for(const p of bySide(c,other(c.side)))delete s.rail[hexOf(p)]
      updateRail(c)
    }
    if(c.phase==='truck-repair'){
      for(const w of s.wrecks)if(w.towRoad&&w.towed!==status(c)){
        w.towed=status(c)
        if(!--w.towRoad.left){delete w.towRoad;w.hex='Tripoli';emit(c,'Broken trucks reached Tripoli workshop.')}
      }
    }
    if(c.phase==='logistics'){
      if(c.view.weather==='hot')evaporate(c,5,true)
      if(s.prisoners!==status(c)){prisoners(c);s.prisoners=status(c)}
      for(const p of bySide(c))s.units[p.id].issueHex=hexOf(p)
    }else if(c.phase==='convoy'){
      for(const t of s.trucks)advanceRoad(c,t)
    }
  }
  function finish(c){
    const s=army(c),mark=c.phase+'/'+status(c)
    if(s.applied[mark]==='done')return
    if(!s.applied[mark])begin(c)
    if(c.phase==='stores')feed(c)
    if(c.phase==='logistics')hydrate(c)
    if(c.phase==='convoy'){
      releaseUnused(c)
      if(c.side==='cw'&&period(c).last&&s.closed!==period(c).month){s.closed=period(c).month;s.hauled=-1}
    }
    delete s.transfer;delete s.plot
    s.applied[mark]='done'
  }

  // Truck legs use a least-CP path, with quarter-point buckets instead of estimating
  // range from hex count. Keep the per-position network out of JSON saves.
  const routeCache=new WeakMap()
  function routing(c){
    const {cells}=geography(c)
    const enemy=new Set(bySide(c,other(c.side)).map(hexOf))
    const barred=hostileZones(c)
    const built=c.view.built_hexsides?.roads||[]
    const damaged=c.view.destroyed_roads||[],closed=c.view.destroyed_railroads||[]
    const signature=JSON.stringify([c.side,c.view.weather,[...enemy],barred,built,damaged,closed])
    const hit=routeCache.get(c.map)
    if(hit?.signature===signature)return hit
    const roads=new Set(built.flatMap(([a,b])=>[a+b,b+a]))
    const blocked=new Set([...enemy,...barred])
    const state={signature,blocked,plans:new Map(),roads,cells,damaged:new Set(damaged),closed:new Set(closed)}
    routeCache.set(c.map,state)
    return state
  }
  function edgeCost(c,state,a,edge,light){
    const b=state.cells.get(edge.to)
    const f=edge.features,through=f.includes('railroad')&&!state.closed.has(a.id)&&!state.closed.has(b.id)
    const wet=onSheet(c,'rainstorm',b.id[0])
    const sandy=onSheet(c,'sandstorm',b.id[0])
    const paved=f.includes('road')||state.roads.has(a.id+b.id)
    const road=paved&&!state.damaged.has(a.id)&&!state.damaged.has(b.id)
    const track=f.includes('track')||f.includes('unfinished-road')||paved&&(!road||wet)
    if(light&&b.terrain==='desert')return
    if(!road&&!through&&(b.terrain==='swamp'||wet&&[a.terrain,b.terrain].includes('delta')))return
    if(!light&&!road&&!track&&[a.terrain,b.terrain].includes('salt-marsh'))return
    if(!road&&!through&&(f.includes('major-river')||wet&&f.includes('minor-river')))return
    if(wet&&!road&&f.includes('wadi'))return
    if(road&&!wet)return [sandy?1:.5,.5,sandy]
    const row=data().terrain[b.terrain]
    let cost=track?2:Number(row?.cp_motorized)||2,bp=Number(row?.breakdown)||0
    for(const feature of f){
      if(feature==='escarpment'){
        if(!track||edge.up)return
        cost+=8;bp+=6
      }
      if(feature==='slope'){cost+=edge.up?4:2;bp+=2}
      if(feature==='ridge'){cost+=4;bp+=2}
      if(feature==='minor-river'&&!through){cost+=6;bp++}
      if(feature==='wadi'&&!wet){cost+=4;bp+=8}
    }
    if(track&&!f.includes('escarpment')){cost/=2;bp/=2}
    if(wet&&f.includes('wadi')){cost+=2;bp=.5}
    if(light&&!road&&!track)bp+=1+f.filter(k=>['ridge','slope','wadi','escarpment'].includes(k)).length
    return [sandy?2*cost:cost,bp,sandy]
  }
  function reach(c,state,from,type){
    const light=type==='light',max=light?40:30
    const key=from+max
    if(state.plans.has(key))return state.plans.get(key)
    const plans=new Map(),buckets=Array.from({length:max*4+1},()=>[])
    const start={hex:from,cp:0,bp:0,storm:0,prev:null}
    plans.set(from,start);buckets[0].push(start)
    if(state.cells.has(from))for(const bucket of buckets)for(const q of bucket){
      if(plans.get(q.hex)!==q||q.cp>=max)continue
      const here=state.cells.get(q.hex)
      for(const e of here.adj){
        if(state.blocked.has(e.to))continue
        const cost=edgeCost(c,state,here,e,light)
        if(!cost)continue
        const cp=q.cp+cost[0],bp=q.bp+cost[1],old=plans.get(e.to)
        if(cp>max||old&&(old.cp<cp||old.cp===cp&&old.bp<=bp))continue
        const node={hex:e.to,cp,bp,storm:q.storm+(cost[2]?cost[0]:0),prev:q}
        plans.set(node.hex,node);buckets[Math.round(cp*4)].push(node)
      }
    }
    state.plans.set(key,plans)
    return plans
  }
  function route(c,from,to,type='medium'){
    if(!types.includes(type))return null
    let q=reach(c,routing(c),from,type).get(to)
    if(!q)return null
    const leg={cp:q.cp,bp:q.bp,storm:q.storm,path:[]}
    while(q.prev){leg.path.push(q.hex);q=q.prev}
    leg.path.reverse()
    return leg
  }
  function breakdown(c,t,r){
    t.bp+=r.bp;t.storm+=r.storm
    if(t.bp<=3)return 0
    const table=data().chart('21.38').results_percent,bands=keys(table)
    let column=bands.findIndex(v=>v.endsWith('+')||Math.ceil(t.bp)<=Number(v.split('-')[1]))
    column=Math.min(bands.length-1,column-2+Number(c.view.weather==='hot')+Number(t.storm>0&&t.storm>=(t.drive||r.cp)/2))
    if(column<=t.column)return 0
    t.column=column
    const d=c.roll()*10+c.roll()
    const pct=Number(entries(table[bands[column]]).find(([k,v])=>{
      const [low,high=low]=v.split('-').map(Number)
      return d>=low&&d<=high
    })?.[0]||0)
    const n=pct===10&&t.count===1?0:Math.ceil(t.count*pct/100)
    if(n){
      const cargo={...t.cargo},fuel=t.fuel
      lose(t,n)
      for(const k of kinds)cargo[k]-=t.cargo[k]
      army(c).wrecks.push({hex:t.hex,type:t.type,count:n,cargo,fuel:fuel-t.fuel})
      emit(c,t.hex+' · '+n+' '+t.type+' truck points broke down on '+d+' (§21.38).')
    }
    return n
  }
  function resetDrive(t,stage){
    t.cp=0;t.bp=0;t.storm=0;t.column=0;t.moved=false;t.drive=0;t.driving=stage
  }
  function driveFee(t,cp,count=t.count){
    return newBlocks(t.drive||0,cp)*data().load[t.type].fuel_rate*count
  }
  // Called on actual movement events, including interrupted marches and
  // reactions. The land formation has already paid its own movement costs.
  function escortAllowed(c,ids,cp,path){
    const s=army(c)
    if(!ids.some(id=>s.units[id]?.carrier))return true
    let need=0,origin
    for(const id of unique(ids)){
      const t=carrier(s,id)
      if(!t)continue
      const p=c.view.pieces[id],from=hexOf(p)
      if(!from||s.units[id].dry||s.units[id].engineDry)return false
      origin=from
      const drive=t.driving===status(c)?t:{...t,drive:0}
      need+=Math.max(0,driveFee(drive,cp)-t.fuel)
      const waypoints=(path||[]).map(h=>typeof h==='string'?h:h?.hex||h?.to)
      if(!plottedLeg(c,{...t,hex:from},waypoints,true))return false
    }
    return !need||need<=available(c,origin,'fuel')
  }
  function rescueJobs(c,s,offer){
    for(const t of s.trucks){
      if(!t.abandoned||t.cp+10>data().load[t.type].cpa_supply_convoy)continue
      const hostile=bySide(c,other(c.side)).map(hexOf)
      const h=t.hex
      if(hostile.some(a=>distance(a,h)<=1))continue
      for(const p of bySide(c)){
        const at=hexOf(p)
        if(!engineer(p)||distance(h,at)!==1||geography(c).cells.get(at)?.terrain==='salt-marsh'||
          hostile.some(a=>distance(a,at)<=1)||cpa(p)-Math.max(p.cp_spent||0,s.units[p.id]?.cp||0)<10)continue
        offer('rescue-'+t.id+'-'+p.id,h+' · recover '+t.type+' trucks',
          p.name+' at '+at+' · 10 CP each · '+t.count+' trucks',h,3,()=>{
            spend(c,p,10);delete t.abandoned
            t.cp+=10;t.hex=at;t.attached=p.id;t.moved=true
            emit(c,h+' · '+p.name+' recovered '+t.count+' trucks to '+at+'.')
          },'Recovery')
      }
    }
  }
  function escort(c,ids,cp,path,forced=false){
    if(!path?.length||!(cp>0))return
    const s=army(c),trucks=s.trucks.filter(t=>t.attached&&ids.includes(t.attached))
    if(!trucks.length)return
    const net=routing(c)
    for(const t of trucks){
      if(t.driving!==status(c))resetDrive(t,status(c))
      const p=c.view.pieces[t.attached]
      const from=hexOf(p)||t.hex
      const leg={cp,bp:0,storm:0}
      let here=from,block='',marsh=null
      for(const step of path){
        const h=typeof step==='string'?step:step?.hex||step?.to
        const a=net.cells.get(here),e=a?.adj.find(e=>e.to===h)
        const cost=e&&edgeCost(c,net,a,e,t.type==='light')
        if(!cost){
          const b=net.cells.get(h)
          const track=e&&(e.features.some(k=>['track','road','unfinished-road'].includes(k))||net.roads.has(here+h))
          if(e&&!track&&t.type!=='light'&&b?.terrain==='salt-marsh')marsh=h
          else block='impassable truck route'
          break
        }
        leg.bp+=cost[1];if(cost[2])leg.storm+=cost[0]
        here=h
      }
      const fuel=driveFee(t,cp),water=t.drive||t.rider&&s.units[t.rider]?.issue?0:t.count*daily(c)
      const extra=Math.max(0,fuel-t.fuel-t.cargo.fuel)
      const draw=Math.max(0,water-t.cargo.water)
      if(!block&&extra>available(c,from,'fuel'))block='fuel'
      if(!block&&draw>available(c,from,'water'))block='water'
      if(block){
        if(t.rider){
          check(forced,'§53.22 '+t.id+' cannot carry '+p.name+' · '+block+'.')
          dismount(c,t,block)
        }
        // A compulsory stop removes the truck marker from the marching stack.
        // This is separate from a voluntary §53.23 detachment order.
        t.hex=from;t.attached=null;t.moved=true
        emit(c,from+' · '+t.id+' left behind'+(forced?' in withdrawal':'')+' · '+block+'.')
        continue
      }
      consume(c,from,'fuel',extra);consume(c,from,'water',draw)
      const reserve=fuel-extra-paid(t,'fuel',fuel-extra)
      paid(t.cargo,'fuel',reserve);paid(t.cargo,'water',water-draw)
      t.cp+=cp;t.drive+=cp;t.hex=marsh||here;t.moved=true
      if(marsh){
        if(t.rider)dismount(c,t,'salt marsh')
        t.abandoned=status(c);t.attached=null
        emit(c,marsh+' · '+t.id+' abandoned in salt marsh. An adjacent engineer can recover it.')
        continue
      }
      if(breakdown(c,t,leg)&&t.rider)dismount(c,t,'truck breakdown')
      emit(c,t.id+' followed '+p.name+' to '+here+' · '+fuel+' fuel, '+water+' water.')
    }
    s.trucks=s.trucks.filter(t=>t.count>0)
  }
  function remember(s,h,cargo){
    const slot=s.received[h]??=goods()
    for(const k of kinds)slot[k]+=cargo[k]||0
  }
  function reserve(c,h,k){
    if(army(c).loose?.[h]&&k!=='water'&&!unlimited(c,h,k))return 0
    if(!army(c).dumps[h]&&!unlimited(c,h,k))return 0
    return Math.max(0,available(c,h,k)-(army(c).received[h]?.[k]||0))
  }
  function demand(c,list,h,surplus){
    const s=army(c),out=goods()
    for(const p of list){
      const u=s.units[p.id]||book(p)
      out.ammo+=Math.max(0,2*(p.toe||0)*maxShot(p)-u.ammo)
      out.stores+=storesNeed(p)
      out.fuel+=Math.max(0,Math.ceil(cpa(p)*rate(p)/5)-u.fuel)
      out.water+=3*waterNeed(p,s)+(pasta(p)?1:0)
    }
    for(const k of kinds){
      const have=k==='stores'&&settlement(c,h)==='oasis'?Infinity:available(c,h,k)
      const onHands=s.trucks.reduce((n,t)=>n+(t.hex===h&&!t.abandoned&&!t.transit?t.cargo[k]:0),0)
      const need=Math.max(0,out[k]-onHands)
      surplus[k]=Math.max(0,reserve(c,h,k)-Math.max(0,need-(s.received[h]?.[k]||0)))
      out[k]=Math.max(0,need-have)
    }
    return out
  }
  function split(s,t,n){
    if(n===t.count)return t
    const moved=park(s,t.hex,t.type,n)
    moved.fuel=Math.floor(t.fuel*n/t.count)
    t.fuel-=moved.fuel;t.count-=n
    for(const key of ['cp','bp','storm','column','drive','driving','moved'])if(t[key]!=null)moved[key]=t[key]
    return moved
  }
  function unladen(c,t,h){
    const s=army(c)
    markLoose(c,h)
    stock(s,h,t.cargo)
    delete t.staged
    remember(s,h,t.cargo)
    t.cargo=goods()
  }
  function shipment(c,t,to,leg,kind,n,outgoing){
    const s=army(c),from=t.hex,row=data().load[t.type]
    const keep=kind&&!hasDump(c,to)&&(kind==='water'||kind==='fuel')
    const cp=leg.cp+(kind?keep?2:4:0)
    if(t.cp+cp>row.cpa_supply_convoy)return
    const onboard=!!total(t.cargo)
    if(onboard||t.attached||t.transit||t.moved)return
    let count=t.count
    const water=outgoing.water
    count=Math.min(count,Math.floor(water/daily(c)))
    const perTruck=Math.ceil(leg.cp/5)
    const onboardFuel=Math.floor(t.fuel/t.count)
    const more=Math.max(0,perTruck-onboardFuel)
    const fuel=outgoing.fuel
    if(more)count=Math.min(count,Math.floor(fuel/more))
    if(!count)return
    if(kind){
      const source=outgoing[kind]
      const room=keep?Infinity:Math.max(0,yard(c,to,kind)-(s.dumps[to]?.[kind]||0))
      const overhead=kind==='water'?daily(c):kind==='fuel'?more:0
      count=Math.min(count,Math.ceil(Math.min(n,room)/row[kind]),Math.ceil(source/(row[kind]+overhead)))
      n=Math.min(n,room,source-count*overhead,count*row[kind])
      if(n<=0||!count)return
    }
    const cost=perTruck*count,extra=Math.max(0,cost-Math.floor(t.fuel*count/t.count))
    return {count,kind,keep,n:n||0,from,to,cp,cost,extra,water:count*daily(c),leg}
  }
  function dispatch(c,t,job){
    const s=army(c),{from,to,cp,kind,n,count,cost,extra,water,leg}=job
    const dest=split(s,t,count)
    consume(c,from,'water',water);consume(c,from,'fuel',extra)
    dest.fuel+=extra-cost
    if(kind){
      consume(c,from,kind,n)
      dest.cargo[kind]=n
    }
    if(leg.stages){
      dest.moved=true;dest.transit={left:leg.stages,to,loaded:status(c),length:leg.stages,elapsed:0,budget:cost,personnel:!kind}
      emit(c,from+' → '+to+' · '+count+' trucks loaded with '+(kind?n+' '+kind:'replacements')+
        ' · '+leg.stages+' stages of travel from next stage.')
      return dest
    }
    dest.hex=to;dest.cp+=cp;dest.moved=true;dest.drive=(dest.drive||0)+leg.cp;dest.driving=status(c)
    const lost=breakdown(c,dest,leg)
    const delivered=kind?dest.cargo[kind]:0
    if(kind&&dest.count){
      if(job.keep)dest.staged=true
      else unladen(c,dest,to)
    }
    if(!dest.count)s.trucks=s.trucks.filter(x=>x!==dest)
    emit(c,from+' → '+to+' · '+(count-lost)+' '+t.type+' trucks'+(kind?', '+delivered+' '+kind:'')+
      ', '+cp+' CP, '+cost+' fuel, '+water+' water.')
  }
  // A route draft contains only player choices. Recompute terrain, capacity
  // and all debit amounts against the current map before sending any cargo.
  function manualQuote(c,t,plan,leg){
    const s=army(c),row=data().load[t.type],from=t.hex,to=leg.hex,count=plan.count
    const kind=kinds.includes(plan.kind)?plan.kind:null,loaded=!!total(t.cargo)
    if(count>t.count||!count||loaded&&(count!==t.count||plan.kind!=='aboard'))return
    if(!leg.cp||!to||from===to)return
    const unload=!plan.keep&&(kind||loaded)
    const cp=leg.cp+(kind?2:0)+(unload?2:0)
    if(t.cp+cp>row.cpa_supply_convoy)return
    const cost=driveFee(t,leg.cp,count),water=t.drive?0:count*daily(c)
    const extra=Math.max(0,cost-Math.floor(t.fuel*count/t.count))
    const useFuel=Math.min(t.cargo.fuel,extra),useWater=Math.min(t.cargo.water,water)
    const fuelAtSource=extra-useFuel,waterAtSource=water-useWater
    if(fuelAtSource>available(c,from,'fuel')||waterAtSource>available(c,from,'water'))return
    const room=k=>plan.keep?Infinity:yard(c,to,k)-(s.dumps[to]?.[k]||0)
    if(loaded&&kinds.some(k=>t.cargo[k]-(k==='fuel'?useFuel:k==='water'?useWater:0)>Math.max(0,room(k))))return
    let n=0
    if(kind){
      const running=kind==='water'?waterAtSource:kind==='fuel'?fuelAtSource:0
      const max=Math.min(count*row[kind],room(kind),reserve(c,from,kind),available(c,from,kind)-running)
      if(max<=0||plan.amount>max)return
      n=plan.amount||max
    }
    return {from,to,cp,cost,water,count,extra,kind,n,leg,unload,fuelAtSource,waterAtSource,useFuel,useWater}
  }
  function sendManual(c,t,q){
    const s=army(c),m=split(s,t,q.count)
    consume(c,q.from,'fuel',q.fuelAtSource)
    consume(c,q.from,'water',q.waterAtSource)
    paid(m.cargo,'water',q.useWater);paid(m.cargo,'fuel',q.useFuel)
    m.fuel+=q.extra-q.cost
    if(q.kind){
      consume(c,q.from,q.kind,q.n)
      m.cargo[q.kind]+=q.n
    }
    m.hex=q.to;m.cp+=q.cp;m.drive=(m.drive||0)+q.leg.cp;m.driving=status(c);m.moved=true
    const lost=breakdown(c,m,q.leg)
    const cargo=kinds.filter(k=>m.cargo[k]).map(k=>m.cargo[k]+' '+k).join(', ')
    if(q.unload&&m.count)unladen(c,m,q.to)
    else if(total(m.cargo))m.staged=true
    if(!m.count)s.trucks=s.trucks.filter(x=>x!==m)
    if(s.plot?.id===t.id)delete s.plot
    emit(c,q.from+' → '+q.to+' · '+m.id+' · '+m.count+' trucks · '+q.cp+' CP, '+q.cost+' fuel, '+q.water+' water'+
      (cargo?' · '+(q.unload?'unloaded ':'carrying ')+cargo:'')+(lost?' · '+lost+' lost':'')+'.')
    return m
  }
  function reachDraft(c,from,type='medium'){
    const state=routing(c)
    if(!types.includes(type)||!state.cells.has(from)||state.blocked.has(from))return new Map()
    return reach(c,state,from,type)
  }
  // Replacement personnel occupy the trucks for one loaded journey. The
  // commissioning module owns the manifest and accounts for any shortfall.
  // §8.84. Fuel committed to an off-map move is held in transit.
  // A stop consumes none. A reversal burns only the distance back.
  function roadInfo(t){
    const q=t.transit,unit=t.count*data().load[t.type].fuel_capacity
    const length=q.length||(t.hex==='Tunisia'?4:2)
    const elapsed=q.elapsed??Math.max(0,length-q.left)
    return {length,elapsed,unit,budget:q.budget??q.left*unit}
  }
  function completeRoad(c,t){
    const s=army(c),q=t.transit
    const extra=Math.max(0,q.budget||0),tank=Math.min(extra,t.count*data().load[t.type].fuel_capacity-t.fuel)
    t.fuel+=tank
    if(extra>tank)stock(s,t.hex,{fuel:extra-tank})
    if(total(t.cargo)){
      const d=s.dumps[t.hex]
      const fits=kinds.every(k=>t.cargo[k]+(d?.[k]||0)<=capacity(c,t.hex,k))
      if(fits){stock(s,t.hex,t.cargo);remember(s,t.hex,t.cargo);t.cargo=goods()}
      else t.staged=true
    }
    delete t.transit;t.moved=true
    emit(c,t.count+' '+t.type+' trucks arrived at '+t.hex+(t.staged?' · cargo retained.':'.'))
  }
  function advanceRoad(c,t){
    const q=t.transit
    if(!q||q.loaded===status(c)||q.hold)return
    if(q.unloading){completeRoad(c,t);return}
    if(q.left===1&&isMap(q.to)&&!q.personnel&&routing(c).blocked.has(q.to)){
      emit(c,t.id+' · entry at '+q.to+' blocked. Holding in transit.');return
    }
    const {length,budget,unit,elapsed}=roadInfo(t)
    q.length=length;q.elapsed=elapsed+1;q.budget=budget-unit
    check(q.budget>=0,'§8.83 Insufficient transit fuel.')
    if(--q.left>0)return
    t.hex=q.to
    if(!isMap(q.to)&&total(t.cargo)){
      q.unloading=true;q.left=1;t.moved=true
      emit(c,t.id+' reached '+q.to+' · unloads next stage.')
    }else completeRoad(c,t)
  }
  function roadControls(c,s,offer){
    if(c.side!=='axis')return
    for(const t of s.trucks){
      const q=t.transit
      if(!q||q.personnel||q.unloading||q.personnel===undefined&&!total(t.cargo))continue
      const {elapsed,budget,unit}=roadInfo(t)
      const title=t.id+' · '+t.count+' '+t.type+' toward '+q.to
      const id=q.hold?'resume-':'pause-'
      offer(id+t.id,title,(q.hold?'Resume travel':'Hold in transit')+' · '+q.left+' stages left',null,-2,()=>{
        q.hold=!q.hold
        emit(c,t.id+(q.hold?' · halted in transit.':' · route resumed.'))
      },'In transit')
      if(q.returning||!elapsed)continue
      const cost=elapsed*unit,extra=Math.max(0,cost-budget)
      if(extra>t.cargo.fuel+t.fuel)continue
      offer('return-'+t.id,t.id+' · turn back to '+t.hex,
        elapsed+' stages back · '+extra+' extra fuel · spare fuel recovered at arrival',null,-2,()=>{
          const fromTank=paid(t,'fuel',extra)
          paid(t.cargo,'fuel',extra-fromTank)
          q.returning=true;q.hold=false;q.budget=budget+extra;q.left=elapsed;q.to=t.hex
          emit(c,t.id+' · reversing course toward '+q.to+'.')
        },'In transit')
    }
  }
  function returnRoad(c,s,offer){
    if(c.side!=='axis')return
    for(const t of s.trucks){
      // The supplied map marks A2802 as sea. A2703 is also the land
      // engine's arrival gateway at the western end of the road.
      if(t.hex!=='A2703'||t.transit||t.abandoned||t.attached||t.moved||t.cp||routing(c).blocked.has(t.hex))continue
      for(const to of ['Tripoli','Tunisia']){
        const length=to==='Tripoli'?2:4,cost=length*t.count*data().load[t.type].fuel_capacity
        const draw=Math.max(0,cost-t.fuel-t.cargo.fuel)
        if(draw>available(c,t.hex,'fuel'))continue
        offer('west-'+t.id+'-'+to,t.id+' · Nofilia → '+to,
          t.count+' '+t.type+' trucks · '+length+' stages · '+cost+' fuel',t.hex,-2,()=>{
            consume(c,t.hex,'fuel',draw)
            const burned=paid(t,'fuel',cost-draw)
            paid(t.cargo,'fuel',cost-draw-burned)
            t.transit={to,length,left:length,budget:cost,elapsed:0,personnel:false}
            t.moved=true;advanceRoad(c,t)
            emit(c,t.id+' · entered the off-map road to '+to+'.')
          },'Off-map road')
      }
    }
  }
  function roadQuote(c,t,to,count,kind=null){
    const s=army(c),from=t.hex,origin=from==='Tripoli'?'Tripoli':'Tunis'
    if(count>t.count||t.transit||t.moved||to!==place('Nofilia')||routing(c).blocked.has(to))return null
    const stages=data().chart('8.89').rows.find(([a,b])=>a===origin&&b==='Nofilia')[2][0]
    const row=data().load[t.type],fuel=reserve(c,from,'fuel')
    const extra=n=>Math.max(0,stages*n*row.fuel_capacity-Math.floor(t.fuel*n/t.count))
    if(kind){
      const reserved=s.trucks.reduce((n,x)=>x.transit?.to===to?n+x.cargo[kind]:n,0)
      const room=Math.max(0,capacity(c,to,kind)-(s.dumps[to]?.[kind]||0)-reserved)
      let n=Math.min(count*row[kind],room,reserve(c,from,kind))
      count=Math.min(count,Math.ceil(n/row[kind]))
      // Fuel carried as cargo must leave enough to power its own column.
      if(kind==='fuel')count=Math.min(count,Math.ceil(fuel/(row[kind]+extra(1))))
      count=Math.min(count,Math.floor(fuel/Math.max(1,extra(1))))
      if(!count)return null
      n=Math.min(count*row[kind],n,kind==='fuel'?fuel-extra(count):Infinity)
      if(!n)return null
      return {from,to,count,cost:stages*count*row.fuel_capacity,extra:extra(count),water:0,n,kind,leg:{stages}}
    }
    if(extra(count)>fuel)return null
    return {from,to,count,cost:stages*count*row.fuel_capacity,extra:extra(count),water:0,n:0,kind:null,leg:{stages}}
  }
  function truckHop(c,id,to,count,commit=false){
    const s=army(c),t=s.trucks.find(t=>t.id===id)
    if(!t||!count||!quantity(count)||t.attached||t.abandoned||t.transit||total(t.cargo)||t.moved&&!t.drive)return null
    if(!isMap(t.hex)){
      const q=roadQuote(c,t,to,count)
      if(!q)return null
      const m=commit?dispatch(c,t,q):null
      return {cp:0,cost:q.cost,water:0,count,to,from:t.hex,truck:m?.id||id,arrived:count,stages:q.leg.stages}
    }
    const leg=reachDraft(c,t.hex,t.type).get(to)
    if(!leg||geography(c).cells.get(to)?.terrain==='sea')return null
    const q=manualQuote(c,t,{count,kind:'empty'},leg)
    if(!q||t.cp+q.cp+4>data().load[t.type].cpa_supply_convoy)return null
    q.cp+=4
    const moved=commit?sendManual(c,t,q):null
    return {cp:q.cp,cost:q.cost,water:q.water,count,to,from:q.from,truck:moved?.id||id,arrived:moved?.count??count,stages:0}
  }
  function manualGroup(c,s,offer){
    const net=routing(c)
    for(const t of s.trucks){
      if(t.attached||t.abandoned||t.transit||!isMap(t.hex)||!t.count||net.blocked.has(t.hex)||!net.cells.has(t.hex))continue
      const row=data().load[t.type],limit=row.cpa_supply_convoy-t.cp
      if(limit<.5||t.moved&&!t.drive)continue
      const h=t.hex,label=h+' · '+t.id+' · '+t.count+' '+t.type
      if(limit>=1&&canDraw(c,h)){
        offer('truck-well-'+t.id,label+' · draw water','1 CP · draw at a local well for this park',h,-1,()=>{
          t.cp++;draw(c,h)
        },'Water')
      }
      const possible=t.drive?t.count:Math.min(t.count,Math.floor((available(c,h,'water')+t.cargo.water)/daily(c)))
      if(!possible||total(t.cargo)&&possible<t.count)continue
      offer('plot-'+t.id,label+' · plan route',
        limit+' CP left · select trucks, load, waypoints and destination',h,-1,()=>{
          s.plot={id:t.id,count:possible,kind:total(t.cargo)?'aboard':'',amount:0,keep:false,path:[],listing:false}
        },'Manual routes')
    }
  }
  function plottedLeg(c,t,path,withCombat=false){
    const net=routing(c),leg={hex:t.hex,cp:0,bp:0,storm:0}
    for(const h of path){
      const a=net.cells.get(leg.hex),edge=a?.adj.find(e=>e.to===h)
      const cost=edge&&(withCombat||!net.blocked.has(h))&&edgeCost(c,net,a,edge,t.type==='light')
      if(!cost)return null
      leg.hex=h;leg.cp+=cost[0];leg.bp+=cost[1];if(cost[2])leg.storm+=cost[0]
    }
    return leg
  }
  function planning(c,s,offer){
    const p=s.plot,t=s.trucks.find(t=>t.id===p.id)
    offer('cancel-route','Back to truck transport','Discard this route without spending CP or supplies.',null,-1,()=>{
      delete s.plot
    },'Manual routes')
    if(!t||t.attached||t.transit)return
    const row=data().load[t.type],h=t.hex,leg=plottedLeg(c,t,p.path),net=routing(c)
    if(!leg||net.blocked.has(h))return
    const badge=t.id+' · '+p.count+' '+t.type+' from '+h
    const maxTrucks=t.drive?t.count:Math.min(t.count,Math.floor((available(c,h,'water')+t.cargo.water)/daily(c)))
    const adjust=(key,current,max,what)=>{
      const steps=unique([1,max,current-1,current+1,current-10,current+10,current-100,current+100,Math.floor(current/2)])
      for(const n of steps)if(n>0&&n<=max&&n!==current){
        offer('set-'+key+'-'+n,'Use '+n+' '+what,badge+' · '+current+' selected',h,-1,()=>{
          p[key]=n;if(key==='count')p.amount=0
        },'Quantity')
      }
    }
    if(!p.kind){
      for(const k of ['empty',...kinds]){
        const n=k==='empty'?0:Math.min(reserve(c,h,k),p.count*row[k])
        if(!n&&k!=='empty')continue
        offer('cargo-'+k,k==='empty'?'Move empty':'Carry '+k,badge+(n?' · up to '+n+' points':''),h,-1,()=>{
          p.kind=k
        },'Cargo')
      }
      adjust('count',p.count,maxTrucks,'trucks')
      return
    }
    const loaded=p.kind==='aboard',empty=p.kind==='empty'
    const word=loaded?kinds.filter(k=>t.cargo[k]).map(k=>t.cargo[k]+' '+k).join(', '):empty?'empty':(p.amount||'up to capacity')+' '+p.kind
    const post=(quote,direct)=>{
      const {to,kind,n,cost,water,cp}=quote
      const description=kind?n+' '+kind:word
      offer(direct?'send-'+to:'dispatch-route',(direct?'To '+to:'Dispatch to '+to)+' · '+description,
        badge+' · '+cp+' CP · '+cost+' fuel · '+water+' water'+(!empty?(p.keep?' · retain load':' · unload'):''),
        to,-1,()=>sendManual(c,t,quote),'Dispatch')
    }
    if(p.listing){
      offer('back-route','Back to route settings',badge+' · '+word,null,-1,()=>{p.listing=false},'Manual routes')
      const plans=reach(c,net,h,t.type)
      for(const a of plans.values()){
        if(net.cells.get(a.hex)?.terrain==='sea')continue
        const quote=manualQuote(c,t,p,a)
        if(quote)post(quote,true)
      }
      return
    }
    const at=leg.hex
    if(!p.path.length){
      offer('direct-route','Choose any reachable hex',badge+' · '+word+' · use a least-CP route',null,-1,()=>{
        p.listing=true
      },'Manual routes')
    }else{
      const q=manualQuote(c,t,p,leg)
      if(q&&net.cells.get(at)?.terrain!=='sea')post(q,false)
      offer('undo-step','Remove last waypoint',at+' · '+leg.cp+' movement CP · '+word,at,-1,()=>{
        p.path.pop()
      },'Waypoints')
    }
    if(!empty)offer('retain-load',p.keep?'Unload at arrival':'Keep cargo on board',
      word+' · '+(p.keep?'unloading costs 2 CP':'no unloading cost'),null,-1,()=>{p.keep=!p.keep},'Cargo')
    for(const e of net.cells.get(at)?.adj||[]){
      if(e.to===h||p.path.includes(e.to))continue
      const next=plottedLeg(c,t,[...p.path,e.to])
      if(!next||!manualQuote(c,t,{...p,keep:true},next))continue
      offer('step-'+e.to,at+' → '+e.to+' · add waypoint',
        next.cp+' movement CP · '+next.bp+' breakdown points · '+word,e.to,-1,()=>{p.path.push(e.to)},'Waypoints')
    }
    if(!loaded){
      offer('change-cargo','Change load',badge+' · '+word,null,-1,()=>{
        p.kind='';p.keep=false;p.amount=0
      },'Cargo')
      adjust('count',p.count,maxTrucks,'trucks')
      if(!empty){
        const max=Math.min(p.count*row[p.kind],reserve(c,h,p.kind))
        adjust('amount',p.amount||max,max,p.kind)
        if(p.amount)offer('auto-load','Fill available capacity','Allow for destination room and running costs.',null,-1,()=>{
          p.amount=0
        },'Quantity')
      }
    }
  }
  function convoyJobs(c,offer){
    const s=army(c), groups=stacks(c), state=routing(c), jobs=[]
    const stops=unique([...keys(groups),...keys(s.dumps)]).filter(h=>isMap(h)&&!state.blocked.has(h))
    const wants={},surplus={}
    for(const h of stops)wants[h]=demand(c,groups[h]||[],h,surplus[h]=goods())
    for(const t of s.trucks){
      if(t.attached||t.abandoned||t.transit||t.moved||total(t.cargo)||!t.count)continue
      const from=t.hex
      if(!isMap(from)){
        for(const k of kinds){
          const job=roadQuote(c,t,place('Nofilia'),t.count,k)
          if(!job)continue
          offer('road-'+t.id+'-'+k,from+' → Nofilia · '+job.n+' '+k,
            job.count+' '+t.type+' trucks · load now, travel '+job.leg.stages+' stages · '+job.cost+' fuel',
            from,-1,()=>dispatch(c,t,job),'Off-map road')
        }
        continue
      }
      if(state.blocked.has(from))continue
      if(!surplus[from])demand(c,groups[from]||[],from,surplus[from]=goods())
      if(!surplus[from].water)continue
      const reachTable=reach(c,state,from,t.type)
      const empty=[]
      for(const to of stops){
        if(to===from||!reachTable.has(to))continue
        const leg=reachTable.get(to)
        const move=shipment(c,t,to,leg,null,0,surplus[from])
        if(move&&s.dumps[to])empty.push(move)
        for(const k of kinds){
          if(!wants[to][k])continue
          const job=shipment(c,t,to,leg,k,wants[to][k],surplus[from])
          if(!job)continue
          const priority=({water:8,stores:6,ammo:4,fuel:3})[k]+Math.min(1,job.n/wants[to][k])-job.cp/100
          jobs.push({t,job,priority})
        }
      }
      for(const move of empty.sort((a,b)=>a.cp-b.cp).slice(0,3)){
        offer('empty-'+t.id+'-'+move.to,from+' → '+move.to+' · reposition',
          move.count+' '+t.type+' trucks · '+move.cp+' CP · '+move.cost+' fuel',from,-2,()=>dispatch(c,t,move),'Truck parks')
      }
    }
    const covered=new Map()
    for(const {t,job,priority} of jobs.sort((a,b)=>b.priority-a.priority)){
      const {to,from,kind,n,count,cp,cost,water}=job
      const key=to+kind
      if((covered.get(key)||0)>=2)continue
      covered.set(key,(covered.get(key)||0)+1)
      offer('run-'+t.id+'-'+to+'-'+kind,from+' → '+to+' · '+n+' '+kind,
        count+' '+t.type+' trucks · '+cp+' CP · '+cost+' fuel · '+water+' water',
        to,priority,()=>dispatch(c,t,job),'Truck deliveries')
    }
  }

  function period(c){
    const n=c.turn+1
    return {month:Math.floor(n/4),last:n%4===3&&c.stage===3}
  }
  function railJobs(c,offer){
    const s=army(c), rail=railHexes(c), cw=c.side==='cw'
    for(const h of hostileZones(c))rail.delete(h)
    if(!rail.size)return
    const {month,last}=period(c)
    if(cw&&s.closed!==month&&!s.hauled&&!s.troops?.length){
      offer('rail-close','Close the railway for service','One idle stage each month · §54.34',null,last?12:-1,()=>{
        s.closed=month;s.hauled=-1;emit(c,'Railway closed for monthly service.')
      },'Railway')
      if(last)return
    }
    if(s.hauled)return
    for(const line of railComponents(c,rail)){
      if(!cw&&line.size<5)continue
      const hubs=[...line].filter(x=>s.dumps[x]&&hasDump(c,x))
      if(!cw){
        for(const x of hubs)if(available(c,x,'stores')>=250&&available(c,x,'fuel')>=100){
          offer('rolling-stock-'+x,x+' · add rolling stock','250 stores and 100 fuel · 300 more tons per stage',x,-1,()=>{
            consume(c,x,'stores',250);consume(c,x,'fuel',100)
            s.rolling??={};s.rolling[x]=(s.rolling[x]||0)+300
            emit(c,x+' · Axis rail capacity increased by 300 tons.')
          },'Railway')
        }
      }
      const tons=cw?1500:[...line].reduce((n,x)=>n+(s.rolling?.[x]||0),0)
      if(!tons)continue
      for(const dest of hubs){
        for(const k of ['fuel','ammo','stores']){
          const room=capacity(c,dest,k)-available(c,dest,k)
          if(!(room>0))continue
          const starts=hubs.filter(x=>x!==dest&&reserve(c,x,k)>0&&!s.troops?.includes(railDirection(x,dest)))
          const start=starts.sort((a,b)=>reserve(c,b,k)-reserve(c,a,k))[0]
          if(!start)continue
          const weight=data().chart('54.5').tons[(k==='ammo'?'ammunition':k)+' point']
          const n=Math.floor(Math.min(room,reserve(c,start,k),tons/weight))
          if(!n)continue
          const cargo={[k]:n}
          offer('rail-'+start+'-'+dest+'-'+k,start+' → '+dest+' · '+n+' '+k,
            'Rail freight · '+n*weight+' of '+tons+' tons',dest,-1,()=>{
              consume(c,start,k,n);stock(s,dest,cargo);remember(s,dest,cargo);s.hauled=n;s.freight=railDirection(start,dest)
              emit(c,'Railway · '+n+' '+k+' from '+start+' to '+dest+'.')
            },'Railway')
        }
      }
    }
  }
  function spend(c,p,amount){
    const u=army(c).units[p.id]
    u.cp+=amount;c.effect({kind:'cp',piece:p.id,amount})
  }
  function builders(c){
    const s=army(c)
    return unique([...(s?.stage===status(c)?s.builders||[]:[]),...worksBuilders(c)])
  }
  function assignBuilder(c,p){
    const s=army(c)
    s.builders??=[]
    if(!s.builders.includes(p.id))s.builders.push(p.id)
  }
  function constructionJobs(c,h,pieces,s,offer){
    if(hasDump(c,h)||onSheet(c,'rainstorm',h))return
    const p=pieces.find(x=>x.toe&&!s.builders?.includes(x.id)&&!c.busy?.includes(x.id)&&cpa(x)-Math.max(x.cp_spent||0,s.units[x.id]?.cp||0)>=3)
    if(!p)return
    const lots=[s.dumps[h],...s.trucks.filter(t=>t.hex===h&&!t.transit&&!t.abandoned).map(t=>t.cargo)].filter(Boolean)
    const stores=lots.reduce((sum,lot)=>sum+lot.stores,0)
    if(stores>=20)offer('depot-'+h,h+' · construct supply dump',p.name+' · 3 CP and 20 stores · §24.9',h,-1,()=>{
      let need=20
      for(const lot of lots)need-=paid(lot,'stores',need)
      assignBuilder(c,p);spend(c,p,3);depot(s,h)
      if(s.loose)delete s.loose[h]
      s.dummies=s.dummies.filter(x=>x!==h)
      emit(c,h+' · supply dump ready for convoy loading.')
    },'Construction')
    if(!s.dummies.includes(h)&&!total(s.dumps[h]||goods()))offer('dummy-'+h,h+' · build dummy dump',
      p.name+' · 3 CP · no stores',h,-4,()=>{
        assignBuilder(c,p);spend(c,p,3);s.dummies.push(h)
        emit(c,h+' · construction completed.')
      },'Construction')
  }
  function demolition(c,h,list,s,offer){
    const d=s.dumps[h]
    if(!d||!hasDump(c,h)||s.blown[h]||!total(d))return
    const p=list.filter(p=>p.toe&&!/artillery|anti.tank|anti.air/i.test(p.unit_type)).sort((a,b)=>cpa(b)-cpa(a))[0]
    if(!p||!cpa(p))return
    const city=settlement(c,h)==='major-city',sum=total(d)
    const sp=list.reduce((a,p)=>a+(p.equivalent==='division'?5:p.equivalent==='brigade'?2:p.equivalent==='battalion'?1:0),0)
    const chart=data().chart('54.17')
    const nearestEnemy=nearest(h,bySide(c,other(c.side)).map(hexOf))
    const just=s.captured[h]===status(c)
    const base=Number(list.some(x=>x.equivalent==='division'&&!x.shell))-Number(sp<=1)+
      (city?-2:sum<=500?1:sum>=4000?-1:0)+Number(just)-Number(!just&&(!nearestEnemy||distance(h,nearestEnemy)>=40))
    for(let thirds=1;thirds<=3;thirds++){
      const cp=Math.ceil(cpa(p)*thirds/3)
      if(cp+Math.max(p.cp_spent||0,s.units[p.id].cp)>cpa(p))continue
      const mod=base+thirds-1
      offer('blow-'+h+'-'+thirds,h+' · demolish dump',p.name+' · '+cp+' CP · d6 '+(mod>=0?'+':'')+mod,h,-5,()=>{
        spend(c,p,cp);s.blown[h]=true
        const d=c.roll()+mod
        const pct=d< -1?0:d>7?100:chart.percent_destroyed[d]
        const lost=damage(c,c.side,h,pct,Math.round)
        emit(c,h+' · demolition destroyed '+pct+'% ('+lost+' points).')
      },'Demolition')
    }
  }
  function waterJobs(c,h,list,s,offer){
    const wet=settlement(c,h),unlimitedSource=waterSource(c,h)
    const supply=meals(c,h),need=list.reduce((n,p)=>n+waterNeed(p,s)*daily(c),0)
    const well=c.logistics.wells[h]||{}
    const worker=list.find(p=>Math.max(s.units[p.id]?.cp||0,p.cp_spent||0)<cpa(p))
    if(canDraw(c,h)&&supply.balance('water')<capacity(c,h,'water')){
      offer('draw-'+h,h+' · draw water','Free during organisation · '+wet+' well · '+need+' needed',h,
        need>supply.balance('water')?9:-1,()=>draw(c,h),'Water')
    }
    if(!unlimitedSource&&['bir','village'].includes(wet)&&worker){
      if(poisonKnown(c,well)){
        const p=list.find(x=>cpa(x)-Math.max(s.units[x.id]?.cp||0,x.cp_spent||0)>=5)
        if(p)offer('sweeten-'+h,h+' · sweeten well',p.name+' · 5 CP · succeeds on 1–3',h,2,()=>{
          spend(c,p,5);const die=c.roll()
          if(die<=3){well.poisoned=false;delete well.secretPoison;delete well.last}
          emit(c,h+' · sweetening roll '+die+(die<=3?' cleared the well.':' failed.'))
        },'Water')
      }else if(well.tried!==status(c)){
        offer('poison-'+h,h+' · poison well',worker.name+' · 1 CP · succeeds on 1',h,-5,()=>{
          const w=c.logistics.wells[h]??={}
          spend(c,worker,1);w.tried=status(c)
          const success=c.roll()===1
          if(success&&!w.poisoned){w.poisoned=true;w.secretPoison=c.side}
          emit(c,h+' · well operation completed.')
        },'Water')
      }
    }
    const builder=list.find(p=>engineer(p)&&!s.builders?.includes(p.id)&&!c.busy?.includes(p.id))
    const repair=!!s.railPipeCuts?.[h]
    if(!s.pipe[h]&&!s.pipeline[h]&&s.pipeBuilt!==status(c)&&!onSheet(c,'rainstorm',h)&&builder&&
        available(c,h,'stores')>=10&&(repair?waterRail(c).has(h):
          geography(c).cells.get(h)?.adj.some(e=>s.pipe[e.to]||settlement(c,e.to)==='major-city'))){
      offer('pipe-'+h,h+(repair?' · repair rail pipeline':' · extend pipeline'),'Engineering · 10 stores · one pipeline hex this stage',h,4,()=>{
        assignBuilder(c,builder);consume(c,h,'stores',10)
        if(repair)delete s.railPipeCuts[h]
        else s.pipeline[h]=true
        s.pipeBuilt=status(c);plumbing(c)
        emit(c,h+(repair?' · rail pipeline repaired.':' · pipeline completed.'))
      },'Water')
    }
  }
  function refillJobs(c,h,list,s,offer){
    for(const k of ['ammo','fuel']){
      const staged=s.trucks.filter(t=>t.staged&&!t.transit&&!t.abandoned&&t.hex===h)
      let n=available(c,h,k)+staged.reduce((a,t)=>a+t.cargo[k],0),qty=0
      if(!n)continue
      const fills=[]
      for(const p of list){
        const u=s.units[p.id],amount=Math.min(n,Math.max(0,book(p)[k]-u[k]))
        if(amount){fills.push([u,amount]);qty+=amount;n-=amount}
      }
      if(qty)offer('fill-'+k+'-'+h,h+' · issue '+qty+' '+k,fills.length+' units · from local stocks',h,1,()=>{
        let left=qty
        for(const t of staged)left-=paid(t.cargo,k,left)
        consume(c,h,k,left)
        for(const [u,n] of fills)u[k]+=n
        emit(c,h+' · issued '+qty+' '+k+'.')
      },'Distribution')
    }
  }
  const carrier=(s,id)=>s.units[id]?.carrier?s.trucks.find(t=>t.id===s.units[id].carrier&&t.rider===id):null
  const lift=(p,type)=>{
    if(p.carriable==='infantry')return data().load[type].toe_infantry
    if(p.carriable==='gun'&&type!=='light')return 1
    return 0
  }
  const ridingCPA=(p,type)=>data().load[type][p.carriable==='gun'?'cpa_guns':'cpa_infantry']
  function dismount(c,t,reason){
    const id=t.rider
    if(!id)return
    const p=c.view.pieces[id]
    const s=c.logistics[p?.side||c.side]
    if(s.units[id])delete s.units[id].carrier
    delete t.rider
    if(combat(p)){
      c.effect({kind:'motorise',piece:id,amount:0})
      emit(c,p.name+' · dismounted from '+t.id+' · '+reason+'.')
    }
  }
  function mountJobs(c,h,list,s,offer){
    const trucks=s.trucks.filter(t=>t.hex===h&&!t.transit&&!t.abandoned&&!t.moved&&!t.rider&&!total(t.cargo))
    for(const p of list){
      if(!p.carriable||!p.toe||/meharisti|camel/i.test(p.name))continue
      const current=carrier(s,p.id)
      if(current){
        if((p.cohesion?.level||0)>-5&&!s.actions.includes('mount-'+p.id+'-'+current.id))
          offer('dismount-'+p.id,h+' · dismount '+p.name,current.count+' '+current.type+' trucks return to the first line',h,-2,
            ()=>dismount(c,current,'ordered'),'Motorisation')
        continue
      }
      if(p.motorised||s.actions.includes('dismount-'+p.id))continue
      for(const t of trucks){
        if(t.attached&&t.attached!==p.id)continue
        const n=Math.ceil(p.toe/lift(p,t.type)),allowance=ridingCPA(p,t.type)
        if(!allowance||n>t.count)continue
        offer('mount-'+p.id+'-'+t.id,h+' · motorise '+p.name,
          n+' '+t.type+' trucks from '+t.id+' · '+p.toe+' TOE · '+allowance+' CPA',h,-1,()=>{
            const m=split(s,t,n)
            m.attached=p.id;m.rider=p.id
            s.units[p.id].carrier=m.id
            c.effect({kind:'motorise',piece:p.id,amount:p.toe,cpa:allowance})
            emit(c,p.name+' · '+m.count+' '+m.type+' trucks assigned · '+p.toe+' motorisation points.')
          },'Motorisation')
      }
    }
  }
  function transferJobs(c,h,list,s,offer){
    const charge=data().rules['49.17'].cp,salvage=salvageFuel(c,h)
    const ready=list.filter(p=>cpa(p)-Math.max(p.cp_spent||0,s.units[p.id].cp)>=charge)
    for(const receiver of ready){
      const tank=s.units[receiver.id],room=book(receiver).fuel-tank.fuel
      if(room<=0)continue
      const donors=ready.filter(p=>p!==receiver&&s.units[p.id].fuel>0)
      if(!donors.length&&!salvage.length)continue
      if(!s.transfer){
        offer('request-'+receiver.id,h+' · fuel for '+receiver.name,
          'Emergency transfer · space for '+room+' · '+charge+' CP for both units',h,-2,()=>{
            s.transfer={hex:h,unit:receiver.id}
          },'Fuel transfer')
      }else if(s.transfer.unit===receiver.id){
        for(const {id,unit,label} of salvage){
          const n=Math.min(room,unit.fuel)
          offer('recover-fuel-'+id,h+' · siphon '+n+' fuel',
            label+' → '+receiver.name+' · '+charge+' CP · §49.17',h,-1,()=>{
              tank.fuel+=paid(unit,'fuel',n)
              spend(c,receiver,charge)
              unit.siphonCP=(unit.siphoned===status(c)?unit.siphonCP||0:0)+charge
              unit.siphoned=status(c)
              delete s.transfer
              emit(c,h+' · '+receiver.name+' recovered '+n+' fuel from '+label+'.')
            },'Fuel transfer')
        }
        for(const donor of donors){
          const stock=s.units[donor.id],max=Math.min(room,stock.fuel)
          const picks=unique([max,Math.floor(max/2),Math.min(rate(receiver),max),1]).filter(n=>n>0)
          for(const n of picks)offer('siphon-'+donor.id+'-'+n,donor.name+' → '+receiver.name,
            n+' fuel of '+stock.fuel+' available · '+charge+' CP each · '+h,h,-1,()=>{
              stock.fuel-=n;tank.fuel+=n
              spend(c,donor,charge);spend(c,receiver,charge)
              delete s.transfer
              emit(c,h+' · '+donor.name+' transferred '+n+' fuel to '+receiver.name+' · '+charge+' CP each.')
            },'Fuel transfer')
        }
      }
    }
  }
  function truckJobs(c,s,offer){
    for(const t of s.trucks){
      if(t.transit||t.abandoned||t.moved)continue
      const {hex:h,type,count}=t
      const label=h+' · '+count+' '+type
      const row=data().load[type],fuel=Math.min(count*row.fuel_capacity-t.fuel,available(c,h,'fuel'))
      if(fuel>0)offer('fuel-'+t.id,label+' trucks','Refuel with '+fuel+' points · '+t.id,h,-1,()=>{
        consume(c,h,'fuel',fuel);t.fuel+=fuel;emit(c,h+' · refuelled '+t.id+'.')
      },'Truck parks')
      if(t.rider)continue
      const parent=c.view.pieces[t.attached]
      if(parent&&(parent.cohesion?.level||0)>-5&&!s.actions.includes('attach-'+t.id)){
        offer('detach-'+t.id,label+' trucks','Detach from '+parent.name+' · '+t.id,h,-2,()=>{
          t.attached=null;emit(c,h+' · '+t.id+' released for convoy service.')
        },'First line')
      }
      if(!t.attached&&!s.actions.includes('detach-'+t.id)){
        const owner=bySide(c).find(p=>hexOf(p)===h)
        if(owner)offer('attach-'+t.id,label+' trucks','Assign to '+owner.name+' · '+t.id,h,-2,()=>{
          t.attached=owner.id;emit(c,h+' · '+t.id+' assigned to '+owner.name+'.')
        },'First line')
      }
      if(parent&&!s.actions.includes('unload-'+t.id)){
        const room=count-kinds.reduce((n,k)=>n+t.cargo[k]/row[k],0)
        for(const k of kinds){
          const n=Math.min(available(c,h,k),Math.floor(room*row[k]+1e-8))
          if(n<=0)continue
          offer('load-'+t.id+'-'+k,label+' · load '+n+' '+k,parent.name+' · '+t.id,h,-1,()=>{
            consume(c,h,k,n);t.cargo[k]+=n
            emit(c,h+' · loaded '+n+' '+k+' on '+t.id+'.')
          },'First line')
        }
      }
      if(total(t.cargo)){
        const qty=goods()
        for(const k of kinds)qty[k]=Math.min(t.cargo[k],Math.max(0,yard(c,h,k)-(s.dumps[h]?.[k]||0)))
        if(total(qty))offer('unload-'+t.id,label+' trucks','Unload '+total(qty)+' supply points · '+t.id,h,-1,()=>{
          for(const k of kinds)t.cargo[k]-=qty[k]
          markLoose(c,h);stock(s,h,qty);emit(c,h+' · '+t.id+' unloaded.')
        },'Distribution')
      }
    }
  }
  // Native vehicle orders are settled against the same depot ledger as
  // truck maintenance. The actual count attempted comes from the land event.
  function repairBill(c,order,events){
    const type=['repair','facility-repair','repair-destroyed-tanks'].find(k=>order?.[k])
    if(!type)return null
    const o=order[type],h=o.hex,field=type==='repair',destroyed=type==='repair-destroyed-tanks'
    const event=field?'field-repaired':destroyed?'destroyed-tanks-repaired':'facility-repaired'
    const ready=(c.view[destroyed?'destroyed_tanks':'broken_down']?.[h]||[])
      .filter(w=>w.side===c.side&&w.weapon===o.weapon)
    let n=events?events.reduce((a,e)=>a+(e?.[event]?.attempted||0),0):
      destroyed?o.points:ready.reduce((a,x)=>a+Math.max(0,x.points-(x.towed||0)),0)
    if(!n)return null
    const small=/armou?red car|recc?e|recon|motorcycle|truck|\bAC\b/i.test(o.weapon)
    if(field&&small)return null
    const factor=destroyed?2:1
    return {hex:h,stores:field?0:n*factor,fuel:n*factor}
  }
  function repairAllowed(c,order){
    const bill=repairBill(c,order)
    return !bill||available(c,bill.hex,'fuel')>=bill.fuel&&available(c,bill.hex,'stores')>=bill.stores
  }
  function chargeRepair(c,order,events){
    const bill=repairBill(c,order,events)
    if(!bill)return
    const {hex:h,fuel,stores}=bill
    check(available(c,h,'fuel')>=fuel&&available(c,h,'stores')>=stores,'§22.15 Insufficient repair supplies at '+h+'.')
    consume(c,h,'fuel',fuel);consume(c,h,'stores',stores)
    emit(c,h+' · vehicle maintenance used '+fuel+' fuel and '+stores+' stores.')
  }
  function facilityMap(c,includeClosed=false){
    const s=army(c),facilities=c.view.repair_sites?.[c.side]
    const result={...facilities}
    if(c.side==='axis')result.Tripoli='major'
    if(!facilities){
      const g=data().groups[c.group-1],q=g?.[c.side==='cw'?'commonwealth':'axis']?.repair_facilities
      for(const k of ['major','temporary'])for(const name of q?.[k]||[]){
        const hex=place(name)
        if(hex)result[hex]=k
      }
      if(c.side==='cw')for(const h of data().bases)result[h]='major'
      else result.Tripoli='major'
    }
    for(const h of s.temporarySites||[])result[h]='temporary'
    for(const h of s.removedSites||[])delete result[h]
    if(includeClosed){
      for(const h of s.closedSites||[])if(!result[h])result[h]=s.siteKinds?.[h]||'major'
    }else for(const h of s.closedSites||[])delete result[h]
    return result
  }
  function worksBuilders(c){
    return (c.side?[c.side]:['axis','cw']).flatMap(side=>(c.logistics?.[side]?.siteProjects||[]).map(p=>p.builder))
  }
  function facilityOrders(c){
    const s=army(c),orders=[],projects=s.siteProjects||[]
    const all=facilityMap(c,true),closed=s.closedSites||[]
    const left=2-values(all).filter(x=>x==='temporary').length-projects.filter(p=>p.kind==='build').length
    const existing=new Set([...(c.works||[]).flatMap(p=>p.sites),...keys(c.view.projects||{}),...projects.map(p=>p.hex)])
    const assigned=new Set([...(c.busy||[]),...builders(c)])
    const held=new Set()
    for(const p of bySide(c)){
      const h=hexOf(p)
      if(!engineer(p)||p.cp_spent||assigned.has(p.id)||existing.has(h)||held.has(h)||
        onSheet(c,'rainstorm',h)||onSheet(c,'sandstorm',h))continue
      const city=settlement(c,h)==='major-city',zone=c.worksAllowed?.(h,c.side)===false
      const kind=all[h]==='temporary'?'dismantle':closed.includes(h)&&all[h]==='major'?'rebuild':'build'
      if(kind==='build'&&(all[h]||left<=0||zone||!city&&settlement(c,h)!=='village'))continue
      if(kind==='rebuild'&&(c.view.fortifications?.[h]||0)<(data().bases.has(h)&&h.startsWith('E3')?3:2))continue
      const fuel=kind==='build'?150:kind==='rebuild'?30:0
      const stores=kind==='build'?250:kind==='rebuild'?50:0
      const water=c.view.weather==='hot'?10:0,turns=kind==='build'?3:1
      if(available(c,h,'fuel')<fuel||available(c,h,'stores')<stores||available(c,h,'water')<water)continue
      held.add(h)
      const label={build:'Build temporary workshop',rebuild:'Rebuild major workshop',dismantle:'Dismantle temporary workshop'}[kind]
      const detail=kind==='dismantle'?'returns 120 stores and 25 fuel':stores+' stores and '+fuel+' fuel'
      orders.push({id:'facility.'+kind+'.'+h,title:h+' · '+label,hex:h,section:'Repair facilities',
        detail:p.name+' · '+turns+' stage'+(turns>1?'s':'')+' · '+detail+(water?' · 10 water':''),priority:-1,run:()=>{
          consume(c,h,'fuel',fuel);consume(c,h,'stores',stores);consume(c,h,'water',water)
          s.siteProjects??=[]
          s.siteProjects.push({hex:h,builder:p.id,kind,left:turns})
          if(kind==='dismantle'){
            s.closedSites=unique([...(s.closedSites||[]),h])
            s.siteKinds??={};s.siteKinds[h]='temporary'
          }
          emit(c,h+' · '+label+' · '+turns+' stages of engineering work started.')
        }})
    }
    for(const p of projects)orders.push({id:'facility.cancel.'+p.hex,title:p.hex+' · stop workshop project',
      detail:p.left+' stage'+(p.left>1?'s':'')+' left · no refund',hex:p.hex,section:'Repair facilities',priority:-4,run:()=>{
        s.siteProjects=projects.filter(x=>x!==p)
        if(p.kind==='dismantle')s.closedSites=(s.closedSites||[]).filter(h=>h!==p.hex)
        emit(c,p.hex+' · workshop project stopped.')
      }})
    return orders
  }
  function worksOptions(c){return facilityOrders(c).map(({run,...item})=>item)}
  function worksAct(c,id){
    const item=facilityOrders(c).find(x=>x.id===id)
    check(item,'§24.8 Workshop project unavailable.')
    item.run()
  }
  function completeWorks(c,before,pins=[]){
    const rested=new Set(c.view.workers_rested||[])
    for(const side of c.side?[c.side]:['axis','cw']){
      const s=c.logistics[side],projects=s.siteProjects||[]
      for(const p of [...projects]){
        const h=p.hex
        const lost=hexOf(c.view.pieces[p.builder])!==h||p.kind==='build'&&c.worksAllowed?.(h,side)===false
        if(!lost&&(!rested.has(p.builder)||pins.includes(p.builder))){
          emit(c,h+' · workshop crew could not progress this stage.');continue
        }
        if(!lost&&--p.left){
          emit(c,h+' · workshop project · '+p.left+' stage'+(p.left===1?'':'s')+' left.');continue
        }
        s.siteProjects=s.siteProjects.filter(q=>q!==p)
        if(!lost||p.kind==='dismantle')s.closedSites=(s.closedSites||[]).filter(x=>x!==h)
        if(lost){emit(c,h+' · workshop project abandoned.');continue}
        if(p.kind==='build'){
          s.temporarySites=unique([...(s.temporarySites||[]),h])
          s.removedSites=(s.removedSites||[]).filter(x=>x!==h)
        }else if(p.kind==='dismantle'){
          s.temporarySites=(s.temporarySites||[]).filter(x=>x!==h)
          s.removedSites=unique([...(s.removedSites||[]),h])
          stock(s,h,{stores:120,fuel:25})
        }
        emit(c,h+(p.kind==='dismantle'?' · workshop dismantled, 120 stores and 25 fuel recovered.':' · repair facility ready.'))
      }
    }
  }
  function returnTruck(s,w,n){
    if(!n)return
    const t=park(s,w.hex,w.type,n)
    t.fuel=paid(w,'fuel',Math.floor((w.fuel||0)*n/w.count))
    const row=data().load[t.type]
    let free=n
    for(const k of kinds){
      const share=Math.floor((w.cargo?.[k]||0)*n/w.count)
      t.cargo[k]=paid(w.cargo,k,Math.min(share,Math.floor(free*row[k]+1e-8)))
      free-=t.cargo[k]/row[k]
    }
    t.moved=true;w.count-=n
    if(!w.count&&w.cargo&&total(w.cargo)){stock(s,w.hex,w.cargo);w.cargo=goods()}
  }
  function facilityHit(c,side,h){
    const mine={...c,side},s=army(mine),site=facilityMap(mine,true)[h]
    if(!site||settlement(c,h)==='major-city')return false
    s.siteKinds??={};s.siteKinds[h]=site
    s.closedSites=unique([...(s.closedSites||[]),h])
    s.siteHits??={};s.siteHits[h]=status(c)
    emit(c,h+' · workshop unavailable through the end of this stage.')
    return true
  }
  function majorPenalty(c,h){
    if(!isMap(h)||settlement(c,h)!=='major-city')return 0
    const original=h==='E3613'||h==='E3714'?3:2,level=c.view.fortifications?.[h]??original
    return Math.min(2,Math.max(0,original-level))
  }
  function shopJobs(c,s,offer,facilities){
    const done=new Set()
    for(const w of s.wrecks){
      const h=w.hex,facility=facilities[h]
      if(!facility||!w.count||w.tried===status(c)||w.towed===status(c)||w.towRoad)continue
      if(facility!=='major'&&(onSheet(c,'rainstorm',h)||onSheet(c,'sandstorm',h)||
        hostileZones(c).includes(h)&&settlement(c,h)!=='major-city'))continue
      const key=h+'-'+w.type+'-'+(w.origin||c.side)
      if(done.has(key))continue
      done.add(key)
      const group=s.wrecks.filter(x=>x.hex===h&&x.type===w.type&&(x.origin||c.side)===(w.origin||c.side)&&
        x.count&&x.tried!==status(c)&&x.towed!==status(c)&&!x.towRoad)
      const n=Math.min(group.reduce((sum,x)=>sum+x.count,0),available(c,h,'stores'),available(c,h,'fuel'))
      if(!n)continue
      const modifier=majorPenalty(c,h)
      offer('workshop-'+key,h+' · repair '+n+' '+w.type+' trucks',
        facility+' workshop · '+n+' fuel and '+n+' stores · d6'+(modifier?' + '+modifier:''),h,-1,()=>{
          consume(c,h,'fuel',n);consume(c,h,'stores',n)
          const die=c.roll(),result=Math.min(8,die+modifier)
          const table=data().chart('22.8')
          const pct=table.rows[result-1][facility==='major'?5:4]
          let left=pct==='10*'&&n===1?0:Math.ceil(n*parseInt(pct,10)/100)
          const fixed=left
          for(const x of group){
            x.tried=status(c)
            const m=Math.min(left,x.count)
            returnTruck(s,x,m);left-=m
          }
          emit(c,h+' · workshop roll '+die+(modifier?' + '+modifier:'')+' · '+fixed+' of '+n+' '+w.type+' points repaired.')
        },'Workshops')
    }
  }
  function towJobs(c,s,offer,facilities){
    const shops=keys(facilities).filter(isMap)
    if(facilities.Tripoli)shops.push('A2703')
    if(!shops.length)return
    const raw=routing(c),guarded=new Set(bySide(c).map(hexOf))
    const hostile=bySide(c,other(c.side)).map(hexOf)
    const blocked=new Set([...raw.blocked].filter(h=>!guarded.has(h)||hostile.includes(h)))
    const net={...raw,blocked,plans:new Map()}
    for(const [i,w] of s.wrecks.entries()){
      const from=w.hex
      if(!w.count||!isMap(from)||w.tried===status(c)||w.towed===status(c)||w.towRoad||blocked.has(from)||facilities[from])continue
      const target=nearest(from,shops)
      if(target==='A2703'&&from===target&&facilities.Tripoli){
        offer('tow-'+i+'-Tripoli',from+' · tow to Tripoli',w.count+' '+w.type+' trucks · six stages · no fuel',from,-1,()=>{
          w.towed=status(c);w.towRoad={left:5}
          emit(c,from+' · '+w.count+' broken trucks sent toward Tripoli.')
        },'Towing')
        continue
      }
      const start=distance(from,target),stops=[]
      for(const x of reach(c,net,from,'medium').values()){
        if(!x.cp||x.cp>10||net.cells.get(x.hex)?.terrain==='sea')continue
        const d=distance(x.hex,target)
        if(d<start)stops.push({...x,d})
      }
      stops.sort((a,b)=>a.d-b.d||a.cp-b.cp)
      for(const stop of stops.slice(0,5)){
        offer('tow-'+i+'-'+stop.hex,from+' → '+stop.hex+' · tow '+w.count+' '+w.type,
          stop.cp+' CP toward '+target+' · no fuel or water · no repairs this stage',stop.hex,-1,()=>{
            w.hex=stop.hex;w.towed=status(c)
            emit(c,from+' · towed '+w.count+' broken trucks to '+stop.hex+' for '+stop.cp+' CP.')
          },'Towing')
      }
    }
  }
  function repairJobs(c,s,offer){
    const staffed=new Set(bySide(c).map(hexOf)),barred=routing(c).blocked
    const facilities=facilityMap(c)
    shopJobs(c,s,offer,facilities)
    towJobs(c,s,offer,facilities)
    for(const [i,w] of s.wrecks.entries()){
      const h=w.hex
      if(!w.count||w.towed===status(c)||w.towRoad||w.tried===status(c)||!staffed.has(h)||barred.has(h)||
        onSheet(c,'rainstorm',h)||onSheet(c,'sandstorm',h))continue
      offer('repair-'+i,h+' · repair '+w.type+' trucks',
        w.count+' points waiting · choose the first group for this hex’s one die roll',h,1,()=>{
          const die=c.roll()
          let remaining=die===1?2:die===2?1:0,recovered=0
          for(const x of [w,...s.wrecks.filter(x=>x!==w&&x.hex===h&&x.towed!==status(c)&&!x.towRoad&&x.tried!==status(c)&&(x.origin||c.side)===(w.origin||c.side))]){
            x.tried=status(c)
            const cost=x.type==='heavy'?2:1,n=Math.min(x.count,Math.floor(remaining/cost))
            if(!n)continue
            returnTruck(s,x,n);remaining-=n*cost;recovered+=n
          }
          emit(c,h+' · field repair roll '+die+' · '+recovered+' truck points returned.')
        },'Repairs')
    }
  }
  // A newly captured marker may be brought to a reachable friendly
  // position up to three hexes from the capture site. This is not towing.
  function relocationJobs(c,s,offer){
    if(!s.wrecks.some(w=>w.captured===status(c)&&!w.relocated))return
    const net=routing(c)
    for(const [i,w] of s.wrecks.entries()){
      if(!w.count||w.captured!==status(c)||w.relocated||w.towed===status(c)||w.tried===status(c))continue
      const start=w.capturedFrom||w.hex
      const queue=[[start,0]],seen=new Set([start])
      for(const [h,n] of queue){
        const a=net.cells.get(h)
        if(n>=3||!a)continue
        for(const e of a.adj){
          if(net.blocked.has(e.to)||seen.has(e.to)||!edgeCost(c,net,a,e,false))continue
          queue.push([e.to,n+1]);seen.add(e.to)
        }
      }
      for(const [to,n] of queue){
        if(to===w.hex||net.blocked.has(to)||net.cells.get(to)?.terrain==='sea')continue
        offer('relocate-'+i+'-'+to,start+' → '+to+' · move captured trucks',
          w.count+' '+w.type+' · '+n+' hexes · no CP · §21.55',to,-2,()=>{
            w.hex=to;w.relocated=true
            emit(c,to+' · captured trucks repositioned.')
          },'Recovery')
      }
    }
  }
  function salvageJobs(c,s,offer){
    for(const [i,w] of s.wrecks.entries()){
      if(!w.count||w.towRoad||!w.cargo||!total(w.cargo))continue
      for(const t of s.trucks){
        if(t.transit||t.abandoned||t.attached||t.hex!==w.hex||t.moved&&!t.drive)continue
        const row=data().load[t.type]
        if(t.cp+2>row.cpa_supply_convoy)continue
        let room=t.count-kinds.reduce((a,k)=>a+t.cargo[k]/row[k],0)
        const cargo=goods()
        for(const k of kinds){
          const n=Math.min(w.cargo[k],Math.max(0,Math.floor(room*row[k]+1e-8)))
          cargo[k]=n;room-=n/row[k]
        }
        if(!total(cargo))continue
        const manifest=kinds.filter(k=>cargo[k]).map(k=>cargo[k]+' '+k).join(', ')
        offer('salvage-'+i+'-'+t.id,w.hex+' · transfer cargo to '+t.id,
          manifest+' · 2 CP from broken vehicles',w.hex,-1,()=>{
            for(const k of kinds)t.cargo[k]+=paid(w.cargo,k,cargo[k])
            t.cp+=2
            emit(c,w.hex+' · '+t.id+' recovered '+manifest+'.')
          },'Recovery')
      }
    }
  }
  function commands(c,bulk=true){
    const s=army(c), list=[]
    if(!s||s.applied[c.phase+'/'+status(c)]==='done')return list
    const offer=(id,title,detail,h,priority,run,section)=>{
      list.push({id,title,detail,...(isMap(h)?{hex:h}:{}),priority,section,run})
    }
    const groups=stacks(c)
    if(c.phase==='stores'){
      for(const [h,pieces] of entries(groups)){
        const need=pieces.reduce((n,p)=>n+storesNeed(p),0)
        const stock=meals(c,h).balance('stores')
        if(stock<need&&stock>=2&&pieces.some(p=>storesNeed(p)>=4)&&!s.half[h])
          offer('half-'+h,h+' · order half rations',stock+' of '+need+' stores · movement restrictions apply',h,4,()=>{
            s.half[h]=true;emit(c,h+' · half rations ordered for this turn.')
          },'Rations')
      }
    }else if(c.phase==='logistics'){
      if(s.transfer){
        offer('cancel-transfer','Back to supply orders','Leave the transfer unissued.',s.transfer.hex,-1,()=>{
          delete s.transfer
        },'Fuel transfer')
        transferJobs(c,s.transfer.hex,groups[s.transfer.hex]||[],s,offer)
        return list
      }
      for(const [h,pieces] of entries(groups)){
        if(bulk)mountJobs(c,h,pieces,s,offer)
        if(bulk)transferJobs(c,h,pieces,s,offer)
        waterJobs(c,h,pieces,s,offer)
        refillJobs(c,h,pieces,s,offer)
        if(bulk)constructionJobs(c,h,pieces,s,offer)
        demolition(c,h,pieces,s,offer)
      }
      truckJobs(c,s,offer)
      if(bulk){roadControls(c,s,offer);protectJobs(c,s,offer)}
      rescueJobs(c,s,offer)
    }else if(c.phase==='convoy'){
      if(s.plot){planning(c,s,offer);return list}
      railJobs(c,offer);convoyJobs(c,offer)
      if(bulk){manualGroup(c,s,offer);salvageJobs(c,s,offer);roadControls(c,s,offer);returnRoad(c,s,offer);relocationJobs(c,s,offer)}
    }else if(c.phase==='truck-repair'){
      repairJobs(c,s,offer)
      if(bulk)relocationJobs(c,s,offer)
    }
    // One click may issue all routine orders, without choosing a destructive
    // action. Re-evaluate after each dispatch since both stock and need change.
    if(bulk){
      const id='auto-'+c.phase
      const count=list.filter(x=>x.priority>0).length
      if(count>1&&!s.actions.includes(id)){
        const title={stores:'Ration short stacks',logistics:'Issue local supplies',convoy:'Supply the front','truck-repair':'Repair eligible trucks'}[c.phase]
        const description={stores:'Use half rations only where stores are short.',
          logistics:'Draw water, issue fuel and ammunition, and recover abandoned trucks.',
          'truck-repair':'Roll once at each staffed field repair location.',
          convoy:'Send available trucks to the most urgent shortages.'}[c.phase]
        offer(id,title,description,null,20,()=>{
          let n=0
          const quiet={...c,emit:()=>{}}
          const requested=new Set()
          for(;n<128;n++){
            const next=commands(quiet,false).find(x=>x.priority>0&&!requested.has(x.id))
            if(!next)break
            requested.add(next.id)
            next.run()
          }
          emit(c,title+' · '+n+' orders completed.')
        },'Quartermaster')
      }
    }
    return list.sort((a,b)=>b.priority-a.priority)
  }
  function options(c){
    return commands(c).map(({run,...item})=>item)
  }
  function act(c,id){
    const choice=commands(c).find(row=>row.id===id)
    check(choice,'This logistics order is unavailable.')
    choice.run()
    army(c).actions.push(id)
  }
  function summary(c){
    const s=army(c),t=goods()
    for(const d of values(s.dumps))for(const k of kinds)t[k]+=d[k]
    const dry=values(s.units).filter(u=>u.dry||u.engineDry).length
    const short=values(s.units).filter(u=>u.short).length
    const trucks=s.trucks.filter(x=>!x.attached&&!x.abandoned&&!x.transit).reduce((n,x)=>n+x.count,0)
    const lines=[keys(s.dumps).filter(h=>!s.loose?.[h]).length+' dumps · '+t.fuel+' fuel · '+t.ammo+' ammo',
      t.stores+' stores · '+t.water+' water · '+trucks+' convoy truck points']
    if(keys(s.loose||{}).length)lines.push(keys(s.loose).length+' field sites · 50 ammo and 50 stores each. Fuel and water travel on trucks.')
    if(c.phase==='truck-repair')lines.push(s.wrecks.reduce((n,w)=>n+w.count,0)+' broken truck points · one roll per hex')
    if(c.phase==='stores')lines.push(keys(s.half).length+' stacks on half rations · stores issued at the end of this phase')
    if(c.phase==='logistics'){
      lines.push(c.view.weather==='hot'?'Heat doubles water demand.':'Water issues automatically at the end of this phase.')
      if(s.protectTrucks)lines.push('Truck loss priority · protect '+s.protectTrucks)
      const known=entries(c.logistics.wells).filter(([h,w])=>poisonKnown(c,w)||dryKnown(c,w))
      if(known.length)lines.push('Well reports · '+known.map(([h,w])=>h+(poisonKnown(c,w)?' poisoned':' dry')).join(', '))
    }
    if(c.phase==='convoy')lines.push('Includes loading and unloading. Road, terrain and weather affect CP.')
    const moving=s.trucks.filter(t=>t.transit)
    if(moving.length)lines.push(moving.length+' off-map columns · '+moving.filter(t=>t.transit.hold).length+' halted · '+moving.filter(t=>t.transit.returning).length+' returning')
    if(s.plot){
      const t=s.trucks.find(t=>t.id===s.plot.id)
      if(t)lines.push(t.id+' · '+s.plot.count+' '+t.type+' trucks · '+[t.hex,...s.plot.path].join(' → ')+
        (s.plot.listing?' · choose a destination on the map.':''))
    }
    if(dry||short)lines.push(dry+' units dry · '+short+' short of stores')
    return lines
  }
  function validate(state){
    const object=v=>v&&typeof v==='object'&&!Array.isArray(v)
    const validStock=v=>object(v)&&kinds.every(k=>quantity(v[k]))
    check(state?.version===1&&object(state.wells),'Unknown logistics version.')
    for(const side of ['axis','cw']){
      const s=state[side]
      check(object(s)&&object(s.dumps)&&object(s.units)&&Array.isArray(s.trucks)&&quantity(s.serial)&&
        Array.isArray(s.wrecks)&&Array.isArray(s.actions)&&Array.isArray(s.dummies)&&quantity(s.turn),'Invalid quartermaster data.')
      for(const key of ['pipeline','pipe','rail','blown','applied','received','captured','half'])check(object(s[key]),'Invalid logistics ledger.')
      if(s.railPipeCuts!==undefined)check(object(s.railPipeCuts)&&entries(s.railPipeCuts).every(([h,v])=>
        isMap(h)&&v===true&&!s.pipe[h]&&!s.pipeline[h]),'Invalid rail pipeline outage.')
      for(const [h,d] of entries(s.dumps))check(validHex(h)&&validStock(d),'Invalid dump stock.')
      for(const [h,d] of entries(s.received))check(validHex(h)&&validStock(d),'Invalid cargo entry.')
      for(const [id,u] of entries(s.units))check(id&&validStock(u)&&quantity(u.dry)&&quantity(u.short)&&quantity(u.cp)&&
        quantity(u.issue)&&typeof u.pasta==='boolean'&&typeof u.half==='boolean','Invalid personal supply record.')
      const seen=new Set()
      for(const t of s.trucks){
        check(validHex(t.hex)&&types.includes(t.type)&&quantity(t.count)&&t.count&&quantity(t.fuel)&&validStock(t.cargo)&&
          /^[T][1-9]\d*$/.test(t.id)&&!seen.has(t.id)&&Number.isFinite(t.cp)&&t.cp>=0,'Invalid truck record.')
        const row=data().load[t.type]
        check(t.fuel<=t.count*row.fuel_capacity&&[t.bp,t.storm,t.column,t.drive??0].every(v=>Number.isFinite(v)&&v>=0),
          'Invalid truck fuel or movement.')
        if(t.rider)check(t.rider===t.attached&&s.units[t.rider]?.carrier===t.id&&!total(t.cargo),'Invalid troop carrier.')
        if(t.abandoned)check(!t.attached&&!t.transit,'Invalid abandoned truck group.')
        if(t.transit)check(validHex(t.transit.to)&&quantity(t.transit.left)&&t.transit.left>0&&!t.attached&&
          (t.transit.length===undefined||[2,4].includes(t.transit.length))&&
          (t.transit.budget===undefined||quantity(t.transit.budget)&&
            t.transit.budget>=(t.transit.unloading?0:t.transit.left*t.count*row.fuel_capacity))&&
          (t.transit.elapsed===undefined||quantity(t.transit.elapsed)),
          'Invalid off-map transit.')
        check(kinds.reduce((n,k)=>n+t.cargo[k]/row[k],0)<=t.count+1e-8,'Cargo exceeds truck capacity.')
        seen.add(t.id)
      }
      for(const name of ['temporarySites','removedSites','closedSites'])if(s[name]!==undefined){
        const a=s[name]
        check(Array.isArray(a)&&a.every(h=>typeof h==='string'&&validHex(h))&&unique(a).length===a.length,'Invalid repair locations.')
      }
      if(s.siteProjects!==undefined){
        const a=s.siteProjects
        check(Array.isArray(a)&&a.every(p=>p&&isMap(p.hex)&&Object.hasOwn(s.units,p.builder)&&
          ['build','rebuild','dismantle'].includes(p.kind)&&quantity(p.left)&&p.left>0&&p.left<=3)&&
          unique(a.map(p=>p.builder)).length===a.length&&unique(a.map(p=>p.hex)).length===a.length,'Invalid repair construction.')
      }
      if(s.vehicleFuel!==undefined)check(Array.isArray(s.vehicleFuel)&&s.vehicleFuel.every(x=>x&&validHex(x.hex)&&
        typeof x.weapon==='string'&&['axis','cw'].includes(x.origin)&&quantity(x.fuel)&&quantity(x.points)),'Invalid salvage fuel.')
      if(s.builders)check(Array.isArray(s.builders)&&s.builders.every(id=>Object.hasOwn(s.units,id)),'Invalid builder assignment.')
      if(s.protectTrucks!==undefined)check([...types,...kinds,'riders'].includes(s.protectTrucks),'Invalid truck loss priority.')
      if(s.loose)for(const [h,field] of entries(s.loose))check(isMap(h)&&field===true&&validStock(s.dumps[h]),'Invalid field stocks.')
      if(s.freight)check(['east','west'].includes(s.freight),'Invalid freight direction.')
      if(s.troops)check(Array.isArray(s.troops)&&s.troops.every(x=>['east','west'].includes(x)),'Invalid troop rail directions.')
      for(const w of s.wrecks)check(w&&validHex(w.hex)&&types.includes(w.type)&&quantity(w.count)&&
        (w.towRoad===undefined||w.hex==='A2703'&&quantity(w.towRoad?.left)&&w.towRoad.left>0&&w.towRoad.left<=5)&&
        (w.capturedFrom===undefined||validHex(w.capturedFrom))&&(w.origin===undefined||['axis','cw'].includes(w.origin))&&
        (w.fuel===undefined||quantity(w.fuel))&&(w.cargo===undefined||validStock(w.cargo)),'Invalid broken truck group.')
      for(const [id,u] of entries(s.units)){
        if(u.moveStage!==undefined||u.moveCP!==undefined)check(/^\d+\.[123]$/.test(u.moveStage)&&
          Number.isFinite(u.moveCP)&&u.moveCP>=0,'Invalid movement fuel ledger.')
        if(u.carrier)check(!!carrier(s,id),'Missing troop carrier.')
        if(u.waterReceipt)check(Array.isArray(u.waterReceipt)&&u.waterReceipt.every(x=>x&&typeof x.from==='string'&&
          quantity(x.amount))&&u.waterReceipt.reduce((n,x)=>n+x.amount,0)===u.issue,'Invalid vehicle water receipt.')
      }
      if(s.transfer)check(object(s.transfer)&&validHex(s.transfer.hex)&&Object.hasOwn(s.units,s.transfer.unit),
        'Invalid fuel transfer.')
      if(s.plot){
        const p=s.plot,t=s.trucks.find(x=>x.id===p.id)
        check(t&&!t.attached&&!t.transit&&quantity(p.count)&&p.count>0&&p.count<=t.count&&quantity(p.amount)&&
          ['', 'empty','aboard',...kinds].includes(p.kind)&&Array.isArray(p.path)&&p.path.length<=160&&
          p.path.every(h=>typeof h==='string'&&isMap(h))&&typeof p.keep==='boolean'&&typeof p.listing==='boolean',
          'Invalid truck route.')
      }
    }
    return true
  }
  globalThis.SandLogistics=Object.freeze({create,begin,options,act,finish,summary,validate,available,consume,
    deposit,damage,truckLoss,raidTruck,riderLoss,breakPipe,builders,worksBuilders,worksOptions,worksAct,completeWorks,facilityHit,repairAllowed,chargeRepair,landEvents,railAllowed,railHop,refresh,escort,escortAllowed,reachDraft,truckHop,restrictions,scoreReady,movementCost,recordMovement,fireCost,route})
})()
