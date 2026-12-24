// Construction in combined games. Field units, costs and road / railway
// projects share a single list of workers with shipping, dumps and airfields.
(()=>{
'use strict'
const check=(b,msg)=>{if(!b)throw Error(msg)}
const hex=h=>typeof h==='string'&&/^[A-E]\d{4}$/.test(h)
const at=p=>p?.location?.hex
const isNZ=p=>/^unit:cw:(10|13)-nz-rr$/.test(p.id)
const isSA=p=>p.id==='unit:cw:1-sarc'
const roadCrew=p=>p.engineer||isSA(p)
const railCrew=p=>isNZ(p)||(p.engineer&&(p.side==='cw'||p.kind!=='hq'))
const team=p=>p.name||p.abbreviation||p.id
const name={'road-repair':'Restore road','road-build':'Finish road','rail-repair':'Restore rail','rail-build':'Extend rail','railroad':'Demolish rail'}
const logistics=()=>globalThis.SandLogistics
const byMap=new WeakMap()
function links(map){
  if(byMap.has(map))return byMap.get(map)
  const roads=[],rail=new Set(),paved=new Set()
  for(const e of map.edges){
    // The two rim records at the one unfinished road crossing are a single link.
    if(e.features.includes('unfinished-road')){
      if(e.b)roads.push([e.a,e.b])
      else if(e.key==='C1833|NE')roads.push(['C1833','D1901'])
    }
    if(e.features.includes('road'))for(const h of [e.a,e.b])if(h)paved.add(h)
    if(e.features.includes('railroad'))for(const h of [e.a,e.b])if(h&&/^[CDE]/.test(h))rail.add(h)
  }
  const graph={roads,rail,paved}
  byMap.set(map,graph)
  return graph
}
function network(v,map){
  if(!v.completed_roads?.length&&!v.completed_railroads?.length)return v
  const built=v.built_hexsides??={roads:[],railroads:[]}
  const add=(list,pair)=>{
    if(!list.some(e=>e.includes(pair[0])&&e.includes(pair[1])))list.push(pair)
  }
  for(const pair of links(map).roads)if(pair.some(h=>v.completed_roads.includes(h)))add(built.roads,pair)
  for(const pair of v.completed_railroads)add(built.railroads,pair)
  return v
}
function validate(projects){
  const ids=new Set(),taken=new Set()
  check(Array.isArray(projects)&&projects.length<=1000,'Invalid engineering record')
  for(const p of projects){
    check(p&&hex(p.hex)&&['axis','cw'].includes(p.side)&&Object.hasOwn(name,p.kind)&&
      Array.isArray(p.builders)&&p.builders.length>=1&&p.builders.length<=2&&
      Array.isArray(p.sites)&&p.sites.length>=1&&p.sites.length<=3&&
      (p.left===1||p.left===2&&p.kind==='rail-build'),'Invalid field project')
    for(const id of p.builders){
      check(typeof id==='string'&&id.length<=150&&!ids.has(id),'Conflicting construction crews')
      ids.add(id)
    }
    for(const h of p.sites){
      check(hex(h)&&!taken.has(h),'Conflicting construction sites')
      taken.add(h)
    }
  }
}
function busy(c){
  const ids=Object.values(c.view.projects||{}).flatMap(p=>p.builders||[])
  for(const p of c.works||[])ids.push(...p.builders)
  for(const m of [logistics(),globalThis.SandAir,globalThis.SandConvoys]){
    if(m?.builders)ids.push(...m.builders(c))
  }
  return [...new Set(ids)]
}
function pay(c,h,builders,stores,ammo=0,sites=1){
  const water=c.view.weather==='hot'?10*sites:0
  for(const [key,amount] of Object.entries({stores,ammo,water}))if(amount)logistics().consume(c,h,key,amount,builders)
}
function build(c,{item,hex:h,builders}){
  // The land engine verifies terrain and personnel. This debit is part of
  // the same reversible transaction, using the pre-order stock.
  check(!builders.some(id=>busy(c).includes(id)||isNZ(c.view.pieces[id])||isSA(c.view.pieces[id])),
      '§24.15 A specialist or a builder already at work cannot start this project.')
  check(!c.works.some(p=>p.sites.includes(h)||p.hex===h),'§24.47 Another project is under way here.')
  const cost={fortification:[30,0],'real-minefield':[15,15],'dummy-minefield':[3,0],'clear-minefield':[0,0]}[item]
  if(cost)pay(c,h,builders,...cost)
  c.emit(h+' · Started '+item.replaceAll('-',' ')+' · '+cost[0]+' stores, '+cost[1]+' ammo'+(c.view.weather==='hot'?', 10 water':'')+'.')
}
function adjacent(a,b){
  const y=+a.slice(1,3),z=+b.slice(1,3)
  const x=33*(a.charCodeAt(0)-b.charCodeAt(0))+Number(a.slice(3))-Number(b.slice(3))-Math.ceil(y/2)+Math.ceil(z/2)
  return Math.max(Math.abs(x),Math.abs(y-z),Math.abs(x+y-z))===1
}
function plans(c){
  const v=c.view,orders=[],projects=c.works||[],reserved=new Set(projects.flatMap(p=>p.sites))
  const used=new Set(c.busy||busy(c)),groups=new Map()
  for(const p of projects)if(p.side===c.side){
    orders.push({id:'stop.'+p.builders[0],title:'Stop work at '+p.hex,detail:name[p.kind]+' · Supplies already spent',section:'Cancel project',hex:p.hex,priority:-3,run(){
      projects.splice(projects.indexOf(p),1);c.emit(p.hex+' · Work abandoned.')
    }})
  }
  const {roads,rail}=links(c.map),base=v.built_hexsides||{}
  const open=new Set(roads.filter(([a,b])=>!base.roads?.some(e=>e.includes(a)&&e.includes(b))).flat())
  const track=new Set([...rail,...(base.railroads||[]).flat()])
  for(const p of Object.values(v.pieces)){
    const h=at(p)
    if(p.side!==c.side||!hex(h)||used.has(p.id)||p.toe===0&&p.kind!=='hq'||v.projects?.[h]||
       !(isNZ(p)||roadCrew(p)||p.infantry_work))continue
    if(!groups.has(h))groups.set(h,[])
    groups.get(h).push(p)
  }
  const ok=new Map()
  const clear=h=>{
    if(!ok.has(h))ok.set(h,!reserved.has(h)&&!v.projects?.[h]&&c.worksAllowed(h,c.side))
    return ok.get(h)
  }
  for(const [h,group] of groups){
    const inf=group.filter(p=>p.infantry_work&&!isNZ(p)&&!isSA(p)),nz=group.filter(isNZ)
    const eng=group.filter(roadCrew)
    const stageWater=v.weather==='hot'?10:0
    function offer(kind,crew,sites,left=1){
      if(!sites.every(clear))return
      const builders=crew.map(p=>p.id),stores=(kind==='railroad'?0:kind.startsWith('road')?2:1)*sites.length
      const water=kind==='railroad'?0:stageWater*sites.length
      if(stores>logistics().available(c,h,'stores',builders)||water>logistics().available(c,h,'water',builders))return
      orders.push({id:[kind,...builders,...sites].join('.'),hex:h,section:name[kind],
        title:name[kind]+' · '+sites.join(' / '),
        detail:crew.map(team).join(' + ')+' · '+left+' stage'+(left===1?'':'s')+(stores?' · '+stores+' stores':'')+(water?' · '+water+' water':''),
        priority:kind==='railroad'?-1:kind==='road-build'?0:kind==='rail-build'?5-left:6+sites.length,
        run(){
          if(stores)pay(c,h,builders,stores,0,sites.length)
          projects.push({side:c.side,hex:h,kind,sites,builders,left})
          c.emit(name[kind]+' at '+sites.join(', ')+' · '+stores+' stores'+(water?', '+water+' water':'')+' spent. Remain at '+h+' for '+left+' stage'+(left===1?'':'s')+'.')
        }})
    }
    // Each crew can choose its own hex and as many as two neighbours.
    // Sites within a crew share a project, so the workers spend no CP.
    function spread(kind,crew,targets){
      const near=[...targets].filter(t=>adjacent(h,t)&&clear(t))
      const own=targets.has(h)&&clear(h)?[h]:[]
      for(let i=0;i<near.length;i++){
        for(let j=i+1;j<near.length;j++)offer(kind,crew,[...own,near[i],near[j]])
        offer(kind,crew,[...own,near[i]])
      }
    }
    const rebuild=new Set(v.destroyed_roads),rails=new Set(v.destroyed_railroads)
    const [next,head]=v.rail_extension||[]
    if(c.side==='cw'&&nz.length&&(h===head||h===next)&&clear(h)){
      if(nz.length>=2)offer('rail-build',nz.slice(0,2),[next])
      for(const p of nz)offer('rail-build',[p],[next],2)
    }
    for(const p of group){
      if(railCrew(p)){
        if(rails.has(h))offer('rail-repair',[p],[h])
        if(rails.size&&clear(h))spread('rail-repair',[p],rails)
      }
      if(isNZ(p))continue
      if(track.has(h)&&!rails.has(h)&&!isSA(p))offer('railroad',[p],[h])
      if(roadCrew(p)||p.equivalent==='battalion'&&inf.includes(p)){
        if(rebuild.has(h))offer('road-repair',[p],[h])
        else if(open.has(h))offer('road-build',[p],[h])
      }
    }
    for(const p of eng){
      const teams=p.equivalent==='battalion'?[[p]]:inf.filter(q=>q!==p&&q.equivalent==='battalion').map(q=>[p,q])
      for(const crew of teams)if(clear(h)){
        if(rebuild.size)spread('road-repair',crew,rebuild)
        spread('road-build',crew,open)
      }
    }
  }
  return orders
}
function options(c){
  const list=plans(c).map(({run,...o})=>o)
  if(logistics().worksOptions)list.push(...logistics().worksOptions(c))
  if(globalThis.SandAir.completeWorks)list.push(...globalThis.SandAir.options(c))
  return list
}
function act(c,id){
  if(id.startsWith('facility.'))return logistics().worksAct(c,id)
  if(id.startsWith('airworks.'))return globalThis.SandAir.act(c,id)
  const x=plans(c).find(o=>o.id===id)
  check(x,'§24 This project is not available.')
  x.run()
}
function complete(c,before,pins){
  const rested=new Set(c.view.workers_rested)
  for(let i=c.works.length-1;i>=0;i--){
    const p=c.works[i]
    const lost=p.builders.some(id=>at(c.view.pieces[id])!==p.hex)||p.sites.some(h=>!c.worksAllowed(h,p.side))
    if(lost)c.emit(p.hex+' · Work lost when the site or crew became unavailable.')
    else if(p.builders.some(id=>!rested.has(id)||pins.includes(id))){
      c.emit(p.hex+' · No progress this stage. Check weather, pinning and CP spent.');continue
    }else if(--p.left>0){
      c.emit(p.hex+' · One more stage to finish the extension.');continue
    }else{
      for(const h of p.sites)c.effect({kind:p.kind,hex:h})
      c.emit(name[p.kind]+' · '+p.sites.join(', ')+' complete.')
    }
    c.works.splice(i,1)
  }
}
function summary(c){
  const v=c.view,projects=c.works.filter(p=>p.side===c.side)
  return [(v.destroyed_roads.length+' road and '+v.destroyed_railroads.length+' rail hexes damaged.'),
    ...(c.side==='cw'&&v.rail_extension?['Next rail extension · '+v.rail_extension[1]+' to '+v.rail_extension[0]]:[]),
    ...(c.logistics[c.side].siteProjects||[]).map(j=>'Workshop at '+j.hex+' · '+j.kind),
    ...(c.air[c.side].construction||[]).map(j=>'Air facility at '+j.hex+' · '+j.left+' stage'+(j.left===1?'':'s')+' left.'),
    ...projects.map(p=>name[p.kind]+' at '+p.sites.join(', ')+' · '+p.left+' stage'+(p.left===1?'':'s')+' left.'),
    'Red crosses mark cuts. Gold tools mark work in progress.']
}
function aims(c,side){
  const enemy=side==='axis'?'cw':'axis',v=c.view,s=c.logistics[enemy],out={}
  const {rail,paved}=links(c.map)
  const add=(h,k)=>{if(hex(h)&&!out[h]?.includes(k))(out[h]??=[]).push(k)}
  for(const h of Object.keys(s.dumps))if(Object.values(s.dumps[h]).some(n=>Number.isFinite(n)&&n>0))add(h,'dump')
  for(const h of s.dummies||[])add(h,'dump')
  for(const kind of ['base','workshop'])for(const h of globalThis.SandAir.targets?.(c,enemy,kind)||[])add(h,kind)
  for(const p of c.map.places)if(p.kind==='major-city')for(const h of p.hexes||[p.hex])if(v.fortifications?.[h]!==0)add(h,'fort')
  for(const [h,l] of Object.entries(v.fortifications||{}))if(l>0)add(h,'fort')
  for(const h of [...rail,...(v.built_hexsides?.railroads||[]).flat()])if(!v.destroyed_railroads.includes(h))add(h,'railroad')
  for(const h of [...paved,...(v.built_hexsides?.roads||[]).flat()])if(!v.destroyed_roads.includes(h))add(h,'road')
  return out
}
function markers(v,projects,side,air=[],log={}){
  const out=new Map()
  const mark=(h,k)=>{if(!out.has(h))out.set(h,{hex:h});out.get(h)[k]=true}
  for(const job of air)mark(job.hex,'work')
  for(const job of log.siteProjects||[])mark(job.hex,'work')
  for(const h of log.closedSites||[])mark(h,'closed')
  for(const h of v.destroyed_roads)mark(h,'road')
  for(const h of v.destroyed_railroads)mark(h,'rail')
  for(const p of projects)if(p.side===side)for(const h of p.sites)mark(h,'work')
  return [...out.values()]
}
globalThis.SandWorks={options,act,summary,build,validate,complete,markers,network,busy,aims}
})()
