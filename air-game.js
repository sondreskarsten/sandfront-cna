// Air operations for Sandfront. Both controllers and the browser use the
// same order list. Everything random is drawn through the campaign roller.
(() => {
  'use strict'
  const sides=['axis','cw'], other=s=>s==='axis'?'cw':'axis'
  const names={axis:'Axis',cw:'Commonwealth',it:'Italian',de:'German'}
  const data=()=>globalThis.SimData
  const chart=id=>data().tables_01.tables.find(t=>t.id===id)
  const plane=q=>data().aircraft.aircraft[q.model]
  const norm=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'')
  const battlefield=h=>/^[A-E]\d{4}$/.test(h)
  const stamp=c=>(c.turn-1)*3+c.stage
  const label=q=>plane(q).name
  const fighter=q=>plane(q).class==='fighter'
  const boat=q=>/Sunderland|Ar\. 196|Cant Z\. 50/.test(label(q))
  const dive=q=>/Skua|Ju\. 87/.test(label(q))
  const strategic=q=>q.nation==='de'&&/He\. 111|Ju\. 88D|Fw\. 200/.test(label(q))
  const south=h=>h==='Crete'||h==='Sicily'||h==='Italy'
  const sum=(xs,f=x=>x)=>xs.reduce((n,x)=>n+f(x),0)
  const die=c=>c.roll(6)
  const d66=c=>10*die(c)+die(c)
  const log=(c,text)=>c.emit(text)
  const aliases={
    'CR.42':46,'CR.32':45,'Ba.65':53,'Ba.88':54,'SM.79':62,'SM.81':63,
    'Ca.309':56,'Ro.37bis':61,'Z.501':58,'BR.20':55,'Z.1007bis':60,'Z.1007':60,
    'G.50':50,'MC.200':48,'MC.202':49, Ju87D:76,Ju88:77,Ju88D:77,He111:72,
    Bf109E:65,Bf109F:66,Bf109G:67,Bf110C:68,Lysander:36,Bombay:32,Sunderland:39,
    'Blenheim I':30,'Blenheim IV':31,'Blenheim IVF':2,Gladiator:4,'Sea Gladiator':13,
    'Hurricane I':5,'Hurricane IIA':6,'Hurricane IIB':7,'Hurricane IIC':8,'Hurricane IID':9,
    'Hurricane IIE':7,'Morane 406':21,'Potez 63/11':38,Valentia:42,Swordfish:40,
    Beaufighter:0,'Beaufighter IC':0,'Beaufighter VIF':1,Tomahawk:17,Boston:33,'Boston III':33,
    Maryland:37,'Wellington I':43,'Wellington IC':43,'Wellington II':44,'Wellington V':44,
    'Wellington (model not printed)':43,'Spitfire VB':15,'Spitfire VC':16,'Kittyhawk I':10,
    'Kittyhawk II':11,'Kittyhawk III':12,'Mitchell II':26,Baltimore:28,'Baltimore I':28,
    'Baltimore II':28,'Baltimore III':28,Albacore:22,Hudson:35
  }
  function modelId(name){
    const exact=data().aircraft.aircraft.findIndex(x=>x.name===name)
    if(exact>=0)return exact
    const key=name.split(' (printed')[0],id=aliases[key]
    if(!Number.isInteger(id))throw Error('Unrecognised aircraft '+name)
    return id
  }
  const configurationCache=new WeakMap()
  function configurations(q){
    const p=plane(q),fix=p.erratum||{}
    if(configurationCache.has(p))return configurationCache.get(p)
    const list=p.configurations.map(x=>{
      const missions={...x.missions}
      if(fix.remove_mission)delete missions[fix.remove_mission]
      return {...x,range:fix.range??x.range,fuel:fix.fuel??x.fuel,missions}
    })
    configurationCache.set(p,list)
    return list
  }
  function limits(q,turn){
    // 35.23 erratum applies to the early Commonwealth.
    const row=chart('35.23').rows[q.nation==='it'?0:q.nation==='de'?1:turn<39?2:3]
    return {ready:row[1],total:row[3]}
  }
  const waypoints={Nofilia:'A2703',Benghazi:'A4827',Derna:'B5925',Tobruk:'C4807',Bardia:'C4321','Mersa Matruh':'D3714',Alexandria:'E3613'}
  function direct(a,b){
    const ar=+a.slice(1,3),br=+b.slice(1,3)
    const x=33*(a.charCodeAt(0)-b.charCodeAt(0))+ +a.slice(3)- +b.slice(3)-Math.ceil(ar/2)+Math.ceil(br/2)
    return Math.max(Math.abs(x),Math.abs(ar-br),Math.abs(x+ar-br))
  }
  function distance(a,b){
    if(maltese(a))a=Malta
    if(maltese(b))b=Malta
    if(a==='Sicily basin')a='Sicily'
    if(b==='Sicily basin')b='Sicily'
    if(a===b)return 0
    if(battlefield(a)&&battlefield(b))return direct(a,b)
    if(!battlefield(b)&&battlefield(a))return distance(b,a)
    const cw=chart('36.53').rows.find(r=>r[1].startsWith(a))
    if(cw&&battlefield(b))return cw[2]+direct(cw[0],b)
    const table=chart('37.4')
    let n=Infinity
    for(const [from,to,d] of table.axis_north_africa){
      if((from===a&&to===b)||(from===b&&to===a))return d
      if(from===a&&waypoints[to]&&battlefield(b))n=Math.min(n,d+direct(waypoints[to],b))
    }
    const med=table.mediterranean
    for(const [base,goal] of [[a,b],[b,a]]){
      const col=med.columns.indexOf(base)
      if(col<1)continue
      for(const row of med.rows){
        const dest=row[0],d=row[col]
        if(!Number.isFinite(d))continue
        if(dest===goal)return d
        if(waypoints[dest]&&battlefield(goal))n=Math.min(n,d+direct(waypoints[dest],goal))
      }
    }
    return n
  }
  // Hexes use the same odd-row offset and 33-column sheet stride as the land map.
  function atAxial(x,y){
    const col=x+Math.ceil(y/2)-1
    return String.fromCharCode(65+Math.floor(col/33))+String(y).padStart(2,'0')+String((col%33)+1).padStart(2,'0')
  }
  function axial(h){
    const y=+h.slice(1,3)
    return [33*(h.charCodeAt(0)-65)+ +h.slice(3)-Math.ceil(y/2),y]
  }
  function line(from,to){
    const [x,y]=axial(from),[u,v]=axial(to),n=direct(from,to),path=[]
    for(let i=1;i<n;i++){
      const ax=x+(u-x)*i/n+1e-7,ay=y+(v-y)*i/n+1e-7,az=-ax-ay
      let a=Math.round(ax),b=Math.round(ay)
      const z=Math.round(az),dx=Math.abs(a-ax),dy=Math.abs(b-ay),dz=Math.abs(z-az)
      if(dx>dy&&dx>dz)a=-b-z
      else if(dy>dz)b=-a-z
      path.push(atAxial(a,b))
    }
    return path
  }
  const routed=(from,to,via)=>via?distance(from,via)+distance(via,to):distance(from,to)
  function pathOf(f){
    let start=f.q.base
    const finish=f.via||f.h,route=[]
    if(!battlefield(finish))return route
    if(!battlefield(start)){
      const entry=chart('36.53').rows.find(r=>r[1].startsWith(start))?.[0]||
        Object.values(waypoints).find(h=>distance(start,h)+direct(h,finish)===distance(start,finish))
      if(!entry)return route
      start=entry
      if(start!==finish)route.push(start)
    }
    route.push(...line(start,finish))
    if(f.via&&battlefield(f.h))route.push(f.via,...line(f.via,f.h))
    return route
  }
  function interceptRoutes(c,flights){
    const groups=new Map()
    for(const f of flights){
      if(!battlefield(f.h)||f.mission!=='cap')continue
      const key=f.side+f.h
      if(!groups.has(key))groups.set(key,[])
      groups.get(key).push(f)
    }
    for(const g of groups.values()){
      const {side,h}=g[0]
      const hostile=flights.filter(f=>f.side!==side&&battlefield(f.h)&&remaining(f)>0)
      if(sum(g,remaining)<3||hostile.some(f=>f.h===h))continue
      const adjacent=hostile.find(f=>direct(f.h,h)===1)
      if(adjacent){for(const f of g)f.h=adjacent.h;continue}
      // One interception per patrol. Transfers fly before all other missions.
      const inbound=hostile.filter(f=>f.mission!=='cap'&&f.mission!=='scramble'&&
        pathOf(f).some(hex=>direct(h,hex)<=1))
        .sort((a,b)=>Number(b.mission==='transfer')-Number(a.mission==='transfer'))
      if(!inbound.length)continue
      const target=inbound[0].h,passing=inbound.filter(f=>f.h===target)
      const participants=[...g,...passing]
      const previous=sum(participants,f=>f.lost.length)
      wave(c,participants)
      log(c,h+' · '+names[side]+' CAP intercepted flights to '+target+' · '+
        (sum(participants,f=>f.lost.length)-previous)+' down en route (§40.27)')
    }
  }
  const front=(c,side)=>[['C4020','C4021'],['A1816','A4829'],['C4414','C4807'],['D3329','E3109']][c.group-1][side==='cw'?1:0]
  const slots=(a,h)=>a.squadrons.filter(q=>q.base===h&&q.qty>0).length
  const Malta='Malta'
  // Fixed symbols and maximum levels from vendor/cna/data/tables/fixed-air-facilities.json.
  // Hal Far's symbol is at M0505, one hex east of its printed place label.
  const inset=[['M0802','Takali',6],['M0704','Luqa',6],['M0604','Safi',6],['M0505','Hal Far',6],
    ['M0506','Kalafrana',3],['M0805','Valletta',1]]
  const maltese=h=>h===Malta||/^M\d{4}$/.test(h)
  const islandFields=a=>Object.values(a.bases).filter(b=>maltese(b.hex))
  const onField=(a,h)=>sum(a.squadrons,q=>q.base===h?q.qty:0)
  function openIsland(a){
    const pool=a.bases[Malta]
    if(!pool)return
    const roster=a.squadrons.filter(q=>q.base===Malta)
    const total=pool.capacity,sea=Math.min(total,4,Math.max(roster.some(boat)?1:0,Math.floor(total/7)))
    const levels=[0,0,0,0,Math.min(3,sea),Math.max(0,sea-3)]
    for(let i=0;i<total-sea;i++)levels[i%4]++
    delete a.bases[Malta]
    let allocated=0,prev=0
    for(const [i,[h,name,max]] of inset.entries()){
      base(a,h,max,i>=4,levels[i])
      allocated+=levels[i]
      const current=total?Math.round(allocated*a.aa/total):i===0?0:a.aa
      Object.assign(a.bases[h],{name,aa:current-prev})
      prev=current
    }
    for(const q of roster.sort((x,y)=>y.qty-x.qty)){
      const fields=islandFields(a).filter(b=>b.water===boat(q))
      const room=b=>b.capacity*18-onField(a,b.hex)
      q.base=fields.sort((x,y)=>room(y)-room(x))[0].hex
    }
  }
  const monthOf=turn=>Math.floor((turn+1)/4)
  function islandOrders(c,a,offer){
    const fields=islandFields(a)
    if(a.orders.length||!fields.length||c.phase!=='air')return
    const month=monthOf(c.turn)
    if(c.production&&a.aaMonth!==month&&a.aa<48&&globalThis.SandProduction?.maltaAA){
      for(const stock of SandProduction.maltaAA(c))for(const b of fields){
        if(a.aa+stock.points>48)continue
        offer('defend.'+stock.uid+'.'+b.hex,'Send AA to '+b.name,stock.name+' · +'+stock.points+' AA · once per month',b.hex,()=>{
          const points=SandProduction.sendMaltaAA(c,stock.uid)
          if(points!==stock.points)throw Error('AA replacement unavailable')
          a.aaMonth=month;a.aa+=points;b.aa+=points
          log(c,b.name+' · +'+points+' AA · Malta '+a.aa+'/48 (§44.18)')
        })
      }
    }
    if(a.intake?.stage===stamp(c)){
      const remaining=a.intake.quota-a.intake.sent
      for(const [id,number] of Object.entries(a.intake.planes)){
        const q=findSquad(c,'cw',id)
        for(const b of fields){
          if(b.water!==boat(q))continue
          const max=Math.min(remaining,number,q.qty-q.ready,q.armed,q.fuelled,18*b.capacity-onField(a,b.hex))
          if(max<1)continue
          for(const n of new Set([max,1]))offer('arrival.'+q.id+'.'+b.hex+'.'+n,
            'Base '+n+'× '+label(q)+' at '+b.name,'New arrivals · '+remaining+' aircraft allowed this month',b.hex,()=>{
              q.qty-=n;q.armed-=n;q.fuelled-=n
              a.intake.sent+=n;a.intake.planes[id]-=n
              const group=a.squadrons.find(t=>t.model===q.model&&t.base===b.hex&&
                t.qty+n+a.queue.filter(x=>x.id===t.id&&x.plane).length<=limits(t,c.turn).total)
              if(group){group.qty+=n;group.fuelled+=n;group.armed+=n}
              else a.squadrons.push({id:'C'+(++a.serial),model:q.model,nation:'cw',qty:n,base:b.hex,
                fuelled:n,armed:n,ready:0,flying:0,strategic:0,tactical:0,fuelDebt:[],armDebt:0,pilots:[]})
              log(c,n+'× '+label(q)+' sent to '+b.name+' (§34.81)')
            })
        }
      }
    }
    for(const q of a.squadrons){
      if(!maltese(q.base)||!q.qty||q.relocated===stamp(c))continue
      for(const b of fields){
        if(b.hex===q.base||b.water!==boat(q)||onField(a,b.hex)+q.qty>18*b.capacity)continue
        offer('move.'+q.id+'.'+b.hex,'Rebase · '+q.id+' to '+b.name,
          q.qty+'× '+label(q)+' · from '+a.bases[q.base].name+' · no sortie',b.hex,()=>{
            q.base=b.hex;q.relocated=stamp(c)
          })
      }
    }
    for(const from of fields)if(from.aa&&from.aaMoved!==stamp(c))for(const dest of fields)if(dest!==from){
      for(const n of new Set([1,Math.min(from.aa,4),from.aa])){
        offer('aa.'+from.hex+'.'+dest.hex+'.'+n,'Move '+n+' AA to '+dest.name,
          from.name+' · '+from.aa+' AA available',dest.hex,()=>{
            from.aa-=n;dest.aa+=n;from.aaMoved=stamp(c)
          })
      }
    }
  }
  function maltaStrength(c,q,fit){
    const a=c.air.axis,[share,additional]=a.commitment.row
    const med=h=>['Sicily','Italy'].includes(h)
    const roster=a.squadrons.filter(t=>t.model===q.model&&t.nation===q.nation)
    const size=sum(roster,t=>med(t.base)?t.qty:0)
    const real=Math.floor(size*share/100),extra=Math.floor(size*additional/100)
    const sent=a.orders.filter(o=>roster.some(t=>t.id===o.id&&med(q.base)===med(t.base)))
    const used=sum(sent,o=>o.count)
    if(!med(q.base))return [Math.min(fit,Math.max(0,real+extra-used)),0]
    const count=Math.min(fit,Math.max(0,real-used))
    const attached=count?Math.floor((used+count)*extra/real)-Math.floor(used*extra/real):0
    return [count,attached]
  }
  const sites=b=>!b?[]:b.second?[b,b.second]:[b]
  const facility=(a,h,water)=>sites(a.bases[h]).find(b=>b.water===water)
  const station=(a,q)=>facility(a,q.base,boat(q))||a.bases[q.base]
  const open=b=>!!b?.capacity&&!b.upgrading
  function base(a,h,maximum=6,water=false,initial=maximum){
    if(facility(a,h,water))return
    const b={hex:h,capacity:initial,maximum,offmap:!battlefield(h),water}
    if(a.bases[h])a.bases[h].second=b
    else a.bases[h]=b
  }
  const airProjects={
    field:['Airfield',6,false,50,100,3],
    strip:['Landing strip',1,false,10,20,1],
    basin:['Flying boat basin',3,true,25,50,3],
    water:['Alighting area',1,true,10,10,1],
    repair:['Repair airfield',6,false,10,20,1]
  }
  function builders(c){
    return (c.air?.[c.side]?.construction||[]).filter(t=>!t.crew).map(t=>t.builder)
  }
  function projectOrders(c){
    const a=c.air[c.side],jobs=a.construction||[],out=[]
    const offer=(id,title,detail,h,run)=>out.push({id:'airworks.'+id,title,detail,hex:h,section:'Air facilities',priority:0,run})
    for(const job of jobs){
      offer('cancel.'+job.builder+'.'+job.type,'Stop · '+airProjects[job.type][0],
        job.hex+' · '+job.left+' stages remaining · supplies spent',job.hex,()=>{
          jobs.splice(jobs.indexOf(job),1)
          const field=facility(a,job.hex,airProjects[job.type][2])
          if(field)delete field.upgrading
          log(c,job.hex+' · air construction stopped')
        })
    }
    if(!c.worksAllowed||!c.logistics||!globalThis.SandLogistics)return out
    const seen=new Set([...(c.busy||[]),...jobs.map(t=>t.builder)])
    const candidates=[]
    for(const p of pieces(c))if(p.side===c.side&&p.engineer&&p.location?.hex&&!p.cp_spent&&!p.attached_to&&
        !(p.kind==='hq'&&p.side!=='cw')&&!/^unit:cw:(?:10-nz-rr|13-nz-rr|1-sarc)$/.test(p.id)&&
        (p.kind==='hq'||p.toe>0)&&!p.engaged&&!(c.pins||[]).includes(p.id))
      candidates.push({id:p.id,h:p.location.hex,large:p.equivalent==='battalion'||p.kind==='hq'&&p.side==='cw',
        label:p.name||p.id,crew:false})
    const offeredSites=new Set()
    for(const q of a.squadrons)if(q.qty&&battlefield(q.base)&&!seen.has(q.id)&&!offeredSites.has(q.base)){
      candidates.push({id:q.id,h:q.base,large:a.side==='cw',label:q.id+' ground crew',crew:true})
      offeredSites.add(q.base)
    }
    for(const worker of candidates){
      const {id,h,large,label,crew}=worker,cell=geography(c)?.cells.get(h)
      if(seen.has(id)||!cell||storm(c,h)||!c.worksAllowed(h,c.side))continue
      const ids=crew?[]:[id]
      for(const [type,[name,maximum,water,fuel,stores,time]] of Object.entries(airProjects)){
        if(!large&&time===3||jobs.some(j=>j.hex===h&&airProjects[j.type][2]===water))continue
        const old=facility(a,h,water)
        if(type==='repair'){
          if(!old||old.maximum!==6||old.capacity>=old.maximum)continue
        }else{
          if(old?.maximum===6&&!water||old?.capacity&&old.maximum>=maximum&&
            !(water&&old.maximum===3&&maximum===3&&old.capacity<3))continue
          if(water?!cell.coastal:!['clear','rough','gravel','major-city','desert'].includes(cell.terrain))continue
        }
        const upgrade=old?.capacity>0&&time===3
        const cost={fuel,stores,water:c.view.weather==='hot'?10:0}
        if(Object.entries(cost).some(([k,v])=>v>0&&SandLogistics.available(c,h,k,ids)<v))continue
        const detail=label+' · '+time+' stage'+(time===1?'':'s')+' · '+fuel+' fuel, '+stores+' stores'+(cost.water?', 10 water':'')
        offer(type+'.'+id,(upgrade?old.maximum===1?'Upgrade to ':'Rebuild ':'')+name+' · '+h,detail,h,()=>{
          for(const [k,v] of Object.entries(cost))if(v)SandLogistics.consume(c,h,k,v,ids)
          if(upgrade)old.upgrading=true
          ;(a.construction??=[]).push({builder:id,crew,hex:h,type,left:time,checked:stamp(c)})
          log(c,h+' · '+label+' started work on '+name+' (§24.7)')
        })
      }
    }
    return out
  }
  function completeWorks(c,before,pins=[]){
    const a=c.air?.[c.side]
    if(!a?.construction)return
    const clock=stamp(c),rest=new Set(c.view.workers_rested||[])
    a.construction=a.construction.filter(job=>{
      if(job.checked>=clock)return true
      job.checked=clock
      const [name,max,water]=airProjects[job.type]
      const {hex:h,builder:id}=job,b=facility(a,h,water)
      const q=job.crew&&a.squadrons.find(x=>x.id===id)
      if((job.crew?(!q?.qty||q.base!==h):c.view.pieces[id]?.location?.hex!==h)||
          c.worksAllowed&&!c.worksAllowed(h,c.side)){
        if(b)delete b.upgrading
        log(c,h+' · '+name+' abandoned, builder unavailable')
        return false
      }
      if(pins.includes(id)||storm({...c,view:before||c.view},h)||!job.crew&&!rest.has(id)){
        log(c,h+' · '+name+' delayed this stage')
        return true
      }
      job.left--
      if(job.left)return true
      if(!b)base(a,h,max,water)
      else{
        b.maximum=max;b.capacity=job.type==='repair'?Math.min(max,b.capacity+1):max
        delete b.upgrading
      }
      log(c,h+' · '+name+' complete · level '+facility(a,h,water).capacity+' (§24.7)')
      return false
    })
  }
  function fields(c,side,a){
    const g=data().scenarios.groups[c.group-1],cw=side==='cw'
    if(cw){
      for(const [,name,,max] of chart('36.53').rows)if(name!=='Ethiopia'||c.turn>=35)
        base(a,name.split(' (')[0],Number.isInteger(max)?max:999,name.startsWith('Port Said'))
      const m=g.commonwealth.malta,level=m.capacity_sgsu||m.capacity_squadrons||(m.capacity==='full'?28:m.capacity)
      if(c.scenario!=='the-last-chance')base(a,Malta,28,false,level)
      a.aa=m.aa_points
    }else{
      base(a,'Sicily basin',999,true)
      for(const port of ['Tripolitania','Tripoli','Gabes','Tunis'])base(a,port)
      for(const port of ['Italy','Sicily','Crete'])if(port!=='Crete'||c.turn>=35)base(a,port,999)
    }
    const spec=g.air_facilities||g[cw?'commonwealth':'axis'].air_facilities
    for(const [kind,max,sea] of [['airfields',6,false],['landing_strips',1,false],['flying_boat_basins',3,true],['alighting_areas',1,true]]){
      if(!Array.isArray(spec[kind]))continue
      for(const entry of spec[kind]){
        const h=entry.match(/[A-E]\d{4}/)?.[0]
        if(!h||entry.includes('off-map'))continue
        const egypt=/^[DE]/.test(h)||['C3926','C4131','C4021','C0127'].includes(h)
        if(c.group===1&&cw!==egypt)continue
        base(a,h,max,sea)
      }
    }
    // Place free-choice fields once, deterministically, on their allowed sheets.
    if(c.group===2&&cw)for(const h of ['A4130','C4108','C4021'])base(a,h,1)
    if(c.group===2&&!cw){base(a,'A1715');base(a,'A1714',1)}
    if(c.group===3&&!cw){
      for(const h of ['C4108','C4218','C4419'])base(a,h,1)
      base(a,'B5331',3,true)
    }
    if(c.group===3&&cw)base(a,'E3614',3,true)
    if(c.group===4){
      const fields=cw?['E3212','E3211','E3213','E3312','E3313','E3112','E3109','E3613','E1730','E3817']:
        ['D3329','D3227','D3323','D3418','D3714','C4414','C4507','B5526','A4829']
      for(const h of fields)base(a,h)
      const strips=cw?['E2418','E2024','E2025','E2132']:['D3416','D3516','D3520','D3903','D3231','C4020','C3926','C4131']
      for(const h of strips)base(a,h,1)
      base(a,cw?'E3614':'B5331',3,true)
      base(a,cw?'E3815':'B5925',1,true)
    }
  }
  function chooseBase(c,a,q,pref){
    const candidate=h=>a.bases[h]&&(h===Malta||boat(q)===a.bases[h].water)&&slots(a,h)<a.bases[h].capacity
    if(pref&&candidate(pref))return pref
    const dest=battlefield(pref)?pref:front(c,a.side)
    const ordered=Object.keys(a.bases).filter(h=>h!==Malta&&candidate(h))
      .sort((h,k)=>(battlefield(h)?direct(h,dest):300)-(battlefield(k)?direct(k,dest):300))
    return ordered[0]
  }
  function addAircraft(c,a,nation,name,total,fit,prefer,reinforcement=false){
    const model=modelId(name)
    const proto={nation,model},cap=limits(proto,c.turn)
    const med=(!prefer&&strategic(proto))?Math.ceil(total*0.75):0
    const assign=(q,n)=>{
      if(!reinforcement||a.side!=='cw'||!a.intake)return
      a.intake.planes[q.id]=(a.intake.planes[q.id]||0)+n
    }
    let remaining=total
    while(remaining>0){
      const added=total-remaining
      let dest=prefer
      if(added<med)dest=c.turn>=35&&added<Math.ceil(total*0.5)?'Crete':'Sicily'
      if(reinforcement&&!dest)dest=a.side==='cw'?(boat(proto)?'Port Said':'E3613'):(boat(proto)?'B5331':'Sicily')
      const eligible=h=>a.side==='cw'
        ?maltese(h)?false:['E3613','E3714','E1730','E1829','E1830','E1930','E1931'].includes(h)||a.bases[h].offmap&&h!=='Ethiopia'
        :a.bases[h].offmap
      const maxAt=h=>south(h)&&strategic(proto)?12:cap.total
      if(reinforcement){
        const room=q=>maxAt(q.base)-q.qty-a.queue.filter(x=>x.id===q.id&&x.plane).length
        const existing=a.squadrons.find(q=>q.qty&&q.model===model&&q.nation===nation&&eligible(q.base)&&
          room(q)>0&&q.strategic!==c.turn&&(!strategic(proto)||q.base===dest))
        if(existing){
          const n=Math.min(room(existing),remaining)
          existing.qty+=n;existing.fuelled+=n;existing.armed+=n;existing.ready+=Math.min(fit,n)
          assign(existing,n)
          fit=Math.max(0,fit-n);remaining-=n
          continue
        }
      }
      const h=reinforcement?[dest,...Object.keys(a.bases)].find(h=>a.bases[h]&&eligible(h)&&a.bases[h].water===boat(proto)&&slots(a,h)<a.bases[h].capacity)
        :chooseBase(c,a,proto,dest)
      if(!h){
        if(!reinforcement)throw Error('No air base for '+name)
        // Arrivals cannot force an off-map airfield beyond its printed limit.
        const held=a.waiting.find(row=>row.name===name&&row.nation===nation)
        if(held)held.qty+=remaining
        else a.waiting.push({name,nation,qty:remaining})
        return
      }
      const maxSize=maxAt(h)
      const count=Math.min(remaining,maxSize,added<med?med-added:remaining)
      const ready=Math.min(fit,count)
      const q={id:(a.side==='cw'?'C':'A')+(++a.serial),nation,model,base:h,
        qty:count,ready,fuelled:count,armed:count,pilots:[],flying:0,strategic:0,tactical:0,fuelDebt:[],armDebt:0}
      a.squadrons.push(q)
      assign(q,count)
      remaining-=count
      fit-=ready
    }
  }
  function pilots(a,nation,byRating,malta=false){
    const squadrons=a.squadrons.filter(q=>fighter(q)&&q.nation===nation&&(q.base===Malta)===malta&&q.qty)
    if(!squadrons.length)return
    for(const rating of Object.keys(byRating).sort((x,y)=>y-x)){
      for(let i=0;i<byRating[rating];i++){
        const eligible=squadrons.filter(q=>q.pilots.length<q.qty)
        eligible.sort((x,y)=>x.pilots.length-y.pilots.length||y.ready-x.ready)
        if(!eligible.length)break
        eligible[0].pilots.push(+rating)
        eligible[0].pilots.sort((x,y)=>y-x)
      }
    }
  }
  function rollPilots(c,a,nation){
    const table=nation==='cw'?chart('34.88'):chart('34.89')[nation==='it'?'italian':'german']
    const [one,two,three,four]=table.rows[die(c)+die(c)]
    pilots(a,nation,{1:one,2:two,3:three,4:four})
  }
  function initial(c,side){
    const g=data().scenarios.groups[c.group-1],cw=side==='cw'
    const a={side,bases:{},squadrons:[],serial:0,orders:[],target:null,queue:[],waiting:[],deliveries:[],
      losses:0,sorties:0,levels:[0,0,0,0],commitment:null,lastArrival:c.turn,lastMaintenance:0}
    fields(c,side,a)
    const roster=(spec,nation,h)=>{
      for(const [name,[total,fit]] of Object.entries(spec.planes_total_refitted||{}))
        addAircraft(c,a,nation,name,total,fit,h)
      for(const [name,count] of Object.entries(spec.planes_refitted||{}))
        addAircraft(c,a,nation,name,count,count,h)
      for(const [name,[total,fit]] of Object.entries(spec.crete_total_refitted||{}))
        addAircraft(c,a,nation,name,total,fit,'Crete')
      for(const line of spec.squadrons||spec.bases||[]){
        const home=line.at==='Amiriya complex'?'E3212':line.at.match(/[A-E]\d{4}/)?.[0]||line.at
        for(const [name,count] of Object.entries(line.planes))addAircraft(c,a,nation,name,count,count,home==='C4907'?'C4807':home)
      }
      pilots(a,nation,spec.pilots||spec.pilots_italian||{},h===Malta)
    }
    if(cw){
      roster(g.commonwealth.air,'cw')
      if(a.bases[Malta]){
        roster(g.commonwealth.malta,'cw',Malta)
        openIsland(a)
      }
    }else{
      roster(g.axis.air.italian||g.axis.air,'it')
      if(g.axis.air.german)roster(g.axis.air.german,'de')
      if(c.group===2){
        for(const row of chart('34.87').arrivals.filter(r=>r.turns[1]<=26))
          for(const [name,n] of Object.entries(row.german||{}))addAircraft(c,a,'de',name,n,n)
        rollPilots(c,a,'de')
      }
    }
    return a
  }
  function create(c){
    return {start:stamp(c),axis:initial(c,'axis'),cw:initial(c,'cw')}
  }

  // The printed ranges are inclusive, including cells with a single reading.
  function column(cols,value){
    return cols.findIndex(entry=>{
      if(entry==null)return false
      const [n,m]=entry.split('-').map(Number)
      return entry.endsWith('+')?value>=parseInt(entry):value>=n&&value<=(m??n)
    })
  }
  function result(rows,col,roll){
    if(col<0)return 0
    for(const [k,entries] of Object.entries(rows)){
      if(column([entries[col]],roll)===0)return ({'no effect':0,destroyed:1,'reduced to track':1,'reduced one level':1})[k]??parseInt(k)
    }
    return 0
  }
  function flak(c,aa,n,fighters=false,night=false){
    const t=chart('46.3')
    // The 1979 correction replaces 46.4 with the notes on 46.3.
    const ix=Math.min(t.columns.length-1,column(t.columns,aa)+(fighters?0:Math.max(0,Math.floor(n/12)-1))-(night?1:0))
    if(!n||aa<=0||ix<0)return {destroyed:0,aborted:0}
    const rows=fighters?t.fighter_missions:t.other_missions
    const destroyed=Math.min(n,result(rows.destroyed,ix,d66(c)))
    const aborted=fighters?0:Math.min(n-destroyed,result(rows.aborted,ix,d66(c)))
    return {destroyed,aborted}
  }
  function killLimit(diff){
    const i=diff<=-13?0:diff<=-5?1:diff<=-2?2:Math.min(diff+4,16)
    return chart('45.5').kill[i]||0
  }
  function matchup(a,b){
    const diff=a.maneuver-b.maneuver,m=chart('45.4')
    return a.tacair-b.tacair+a.pilot-b.pilot+Math.sign(diff)*m.adjustment[column(m.maneuver_difference,Math.abs(diff))]
  }
  function aircraft(f,index,bonus){
    const q=f.q,s=f.cfg,day=!f.night
    let maneuver=s.maneuver
    if(day&&[2,68,69].includes(q.model))maneuver=plane(q).erratum?.maneuver_day??maneuver-4
    return {f,maneuver,tacair:s.tacair+bonus,pilot:f.pilots?.[index]||0}
  }
  function shoot(c,attacker,defender,mode,firstInGroup){
    if(defender.dead)return
    const diff=matchup(attacker,defender)
    const fires=(a,b,d)=>{
      if(!a.dead&&!b.dead&&d66(c)<=killLimit(d)){
        b.dead=true
        b.f.lost.push(b.pilot)
      }
    }
    const counter=firstInGroup||(mode==='bombers'&&!dive(defender.f.q))
    const defenderFirst=mode!=='single'||diff>0||(!diff&&attacker.pilot<defender.pilot)
    if(counter&&defenderFirst)fires(defender,attacker,-diff)
    fires(attacker,defender,diff)
    if(counter&&!defenderFirst)fires(defender,attacker,-diff)
  }
  const patrol=f=>['escort','cap','scramble'].includes(f.mission)
  // A sealed contingency is evaluated at the first combat opportunity, including
  // any interception along the route. Neither force sees the other's plan.
  const remaining=f=>Math.max(0,f.count-f.lost.length-(f.recalled||0))
  const mayRecall=o=>o.mission!=='cap'&&o.mission!=='scramble'
  const wholeFlight=o=>!!(o.extra||o.personnel||o.mission==='transfer')
  function withdraw(c,flights){
    if(!flights.some(f=>f.abort&&!f.checked))return
    const withdrawing=new Map()
    for(const side of sides){
      const own=flights.filter(f=>f.side===side&&remaining(f))
      const opponents=flights.filter(f=>f.side!==side&&patrol(f)&&remaining(f))
      const hostile=sum(opponents,remaining),best=Math.max(-Infinity,...opponents.map(f=>aircraft(f,0,0).maneuver))
      const candidates=own.filter(f=>f.abort&&!f.checked&&mayRecall(f)&&(hostile||f.abort.condition==='now'))
      const fighters=own.filter(f=>fighter(f.q)).sort((a,b)=>Number(candidates.includes(a))-Number(candidates.includes(b)))
      const needed=Math.ceil(hostile/4),available=sum(fighters,remaining),locked=new Map()
      for(const f of candidates.filter(f=>!fighter(f.q))){
        let n=remaining(f)
        if(aircraft(f,0,0).maneuver<=best){
          if(available<needed)n=0
          else if(!locked.size){
            let left=needed
            for(const escort of fighters){
              const n=Math.min(left,remaining(escort))
              locked.set(escort,n)
              left-=n
              if(!left)break
            }
          }
        }
        withdrawing.set(f,n)
      }
      for(const f of candidates.filter(f=>fighter(f.q))){
        const n=aircraft(f,0,0).maneuver>=best-10?remaining(f)-(locked.get(f)||0):0
        withdrawing.set(f,n)
      }
    }
    for(const f of flights)f.checked=true
    for(const [f,n] of withdrawing){
      const requested=f.abort.count+f.extra
      f.recalled=wholeFlight(f)&&n<requested?0:Math.min(n,requested)
      log(c,f.q.id+' · '+f.h+' · '+f.recalled+' of '+requested+' recalled before combat (§39.3)')
    }
  }
  function wave(c,flights){
    withdraw(c,flights)
    const forces={},prior=new Map(flights.map(f=>[f,f.lost.length]))
    for(const side of sides){
      const own=flights.filter(f=>f.side===side)
      const bombers=sum(own,f=>!fighter(f.q)&&!f.night&&!dive(f.q)&&f.cfg.bombload?remaining(f):0)
      const n=bombers>=18?2:bombers>=6?1:0
      forces[side]={cap:[],mission:[]}
      for(const f of own){
        const bonus=fighter(f.q)||f.night||dive(f.q)||!f.cfg.bombload||f.mission==='transfer'?0:n
        for(let i=0;i<remaining(f);i++)forces[side][patrol(f)?'cap':'mission'].push(aircraft(f,i,bonus))
      }
    }
    const first=forces.axis.cap.length===forces.cw.cap.length?(c.view?.initiative||'axis'):
      forces.axis.cap.length>forces.cw.cap.length?'axis':'cw'
    const a=forces[first].cap,b=forces[other(first)].cap
    if(b.length)for(let i=0;i<a.length;i++)shoot(c,a[i],b[i%b.length],i%b.length+b.length<a.length?'several':'single',i<b.length)
    for(const s of sides){
      const own=forces[s].cap.filter(x=>!x.dead),en=forces[other(s)],targets=en.mission
      const excess=own.length-en.cap.filter(x=>!x.dead).length
      if(targets.length)for(let i=0;i<excess;i++)shoot(c,own[i],targets[i%targets.length],'bombers',i<targets.length)
    }
    for(const f of flights){
      f.survivors=remaining(f)
      for(const p of f.lost.slice(prior.get(f))){const i=f.pilots.indexOf(p);if(i>=0)f.pilots.splice(i,1)}
    }
  }
  function recover(c,a,q,pilot,ground=false){
    const roll=die(c),survives=ground?roll<=2:fighter(q)&&roll===1
    const alive=!ground&&fighter(q)&&pilot&&roll<=2?pilot:0
    if(survives||alive)a.queue.push({id:q.id,plane:!!survives,pilot:alive,due:stamp(c)+3})
    if(!survives)a.losses++
  }
  function casualty(c,a,q,pilot,ground=false){
    if(!q.qty)return
    q.qty--
    q.ready=Math.min(q.ready,q.qty)
    q.fuelled=Math.min(q.fuelled,q.qty)
    q.armed=Math.min(q.armed,q.qty)
    if(pilot){const i=q.pilots.indexOf(pilot);if(i>=0)q.pilots.splice(i,1)}
    if(ground==='bombed')a.losses++
    else recover(c,a,q,pilot,ground)
  }
  function findSquad(c,side,id){
    const q=c.air[side].squadrons.find(q=>q.id===id)
    if(!q)throw Error('Unknown squadron '+id)
    return q
  }
  function canUse(c,side,q,strategicOnly=false){
    const a=c.air[side],b=station(a,q)
    if(!open(b)||a.construction?.some(job=>job.crew&&job.builder===q.id)||!q.qty||q.rebased===stamp(c)||q.strategic===c.turn||(strategicOnly&&q.tactical===c.turn))return false
    if(q.flying&&(strategicOnly||!aircraftReady(q,c)))return false
    if(storm(c,q.base)||threat(c,side,q.base))return false
    if(maltese(q.base)){
      const used=sum(a.squadrons,t=>t.base===q.base?t.flying:0)
      return used<b.capacity*18
    }
    if(!q.flying&&a.orders.length&&b.capacity<b.maximum&&
      a.squadrons.filter(x=>x.base===q.base&&station(a,x)===b&&x.flying).length>=b.capacity)return false
    return true
  }
  function aircraftReady(q,c){
    let n=Math.max(0,Math.min(q.ready,q.fuelled,q.armed,limits(q,c.turn).ready)-q.flying)
    if(maltese(q.base)&&c.air.cw.bases[q.base]){
      const a=c.air.cw,b=a.bases[q.base]
      n=Math.min(n,Math.max(0,b.capacity*18-sum(a.squadrons,t=>t.base===q.base?t.flying:0)))
    }
    return n
  }
  function ready(c,q){
    return canUse(c,c.side,q,c.phase==='strategic-air')?aircraftReady(q,c):0
  }
  function navalLoadout(q,mission){
    const cap=mission==='cap'||mission==='suppress',search=mission==='recon'
    return configurations(q).filter(x=>!x.range_use&&x.range>0&&
      (cap?fighter(q)&&x.may_initiate_air_combat&&x.missions.cap_or_strafe&&x.missions.cap_or_strafe!=='night_only':
      search?x.missions.reconnaissance:true)).sort((a,b)=>cap||search?b.range-a.range:
        Math.max(b.bombload||0,b.torpedo||0)-Math.max(a.bombload||0,a.torpedo||0))[0]
  }
  function convoyPlanes(c){
    const a=c.air[c.side],options=[]
    for(const q of a.squadrons){
      if(!canUse(c,c.side,q,true)||!aircraftReady(q,c))continue
      if(c.side==='axis'&&(!fighter(q)||!south(q.base)))continue
      const cap=c.side==='axis'||maltese(q.base)?navalLoadout(q,'cap'):null,capRange=cap?.range||0
      const reconRange=navalLoadout(q,'recon')?.range||0
      const cfg=c.side==='axis'?cap:navalLoadout(q,'bomb')
      if(!cfg||!(capRange||reconRange||cfg.bombload||cfg.torpedo))continue
      options.push({id:q.id,base:q.base,name:label(q),quantity:aircraftReady(q,c),recon:!!reconRange,reconRange,capRange,
        bomb:cfg.bombload||0,torpedo:cfg.torpedo||0,range:cfg.range,fighter:fighter(q),maneuver:cfg.maneuver,tacair:cfg.tacair})
    }
    return options
  }
  function intercept(c,fighters,bombers){
    const roles=[['axis',fighters],['cw',bombers]]
    const flights=roles.flatMap(([side,units])=>units.map(({id,count,mission='bomb'})=>{
      const q=findSquad(c,side,id)
      if(side==='axis')mission='cap'
      const cfg=navalLoadout(q,mission)
      if(!cfg)throw Error('Unsupported convoy mission')
      return {side,q,cfg,mission,count,pilots:q.pilots.slice(0,count),lost:[]}
    }))
    wave(c,flights)
    const tally=s=>Object.fromEntries(flights.filter(f=>f.side===s).map(f=>[f.q.id,f.lost.length]))
    return {fighters:tally('axis'),bombers:tally('cw')}
  }
  function expend(q,cfg,count,losses,bombs){
    q.fuelled-=count
    q.ready=Math.max(0,q.ready-count)
    q.armed=Math.max(0,q.armed-count)
    for(let i=0;i<count-losses;i++)q.fuelDebt.push(cfg.fuel)
    // 38.45: even if the attack aborts, a carried bombload is expended.
    if(bombs||cfg.bombload)q.armDebt+=count-losses
  }
  function flyConvoy(c,id,count,losses=0,recon=false,mission='bomb'){
    const a=c.air[c.side],q=findSquad(c,c.side,id),offer=convoyPlanes(c).find(x=>x.id===id)
    if(!offer||!Number.isInteger(count)||count<1||count>offer.quantity||!Number.isInteger(losses)||losses<0||losses>count)
      throw Error('Convoy flight exceeds available aircraft')
    mission=c.side==='axis'?'cap':recon?'recon':mission
    const cfg=navalLoadout(q,mission)
    if(!cfg||['cap','suppress'].includes(mission)&&!offer.capRange||!['bomb','cap','suppress','recon'].includes(mission)||mission==='bomb'&&!(cfg.bombload||cfg.torpedo))
      throw Error('No matching aircraft configuration')
    q.strategic=c.turn
    expend(q,cfg,count,losses,mission==='bomb')
    a.sorties+=count
    for(let i=0;i<losses;i++)casualty(c,a,q,q.pilots[0]||0)
  }
  const pieces=c=>Object.values(c.view.pieces)
  const land=p=>p.kind==='combat'&&p.toe>0&&p.location?.hex
  const at=(c,side,h)=>pieces(c).filter(p=>p.side===side&&land(p)===h)
  const mapCache=new WeakMap()
  function geography(c){
    const hexes=c.map?.hexes
    if(!Array.isArray(hexes))return null
    if(mapCache.has(hexes))return mapCache.get(hexes)
    const geo={cells:new Map(),roads:new Set(),railroads:new Set(),features:new Set(),grid:new Map()}
    for(const x of hexes){
      if(!battlefield(x.id))continue
      geo.cells.set(x.id,x)
      if(['village','major-city','oasis'].includes(x.settlement))geo.features.add(x.id)
      for(const n of [0,1,3]){
        const part=x.id.slice(0,n),next=x.id.slice(0,n===0?1:n+2)
        if(!geo.grid.has(part))geo.grid.set(part,new Set())
        geo.grid.get(part).add(next)
      }
    }
    for(const e of c.map?.edges||[])for(const kind of e.features||[]){
      if(!/^(unfinished-)?(road|railroad)$/.test(kind))continue
      for(const h of [e.a,e.b]){
        geo.features.add(h)
        geo[kind+'s']?.add(h)
      }
    }
    mapCache.set(hexes,geo)
    return geo
  }
  const major=(c,h)=>geography(c)?.cells.get(h)?.terrain==='major-city'
  function terrainTags(c,h,tags=new Set()){
    const geo=geography(c)
    if(!geo?.cells.has(h))return tags
    for(const kind of ['road','railroad']){
      const line=kind+'s'
      if((geo[line].has(h)||c.view.built_hexsides?.[line]?.some(edge=>edge.includes(h)))&&
          !c.view['destroyed_'+line]?.includes(h))tags.add(kind)
    }
    if(level(c,h)>0&&!tags.has('friendly'))tags.add('fort')
    return tags
  }
  const storm=(c,h)=>{
    const sheets=(c.view.weather?.sandstorm||c.view.weather?.rainstorm)?.sheets
    if(!sheets)return false
    if(battlefield(h))return sheets.includes(h[0])
    return sheets.includes('E')&&chart('36.53').rows.some(r=>r[1].startsWith(h))
  }
  const threat=(c,s,h)=>battlefield(h)&&pieces(c).some(p=>p.side!==s&&land(p)&&direct(p.location.hex,h)<=1)
  // Native roster names can be shorter than their entries on the rating chart.
  const weaponAliases={pzjg1:'pzjgi',pzjg1sp:'pzjgisp','7518gun':'7518spgun',semovente7518spgun:'7518spgun',
    grant:'grantm3',stuart:'stuartm3',bishop:'sp25pounder',priest:'105mmsphowitzer',deacon:'sp6pounder'}
  const byNation=new Map()
  function ratings(p,w){
    const key=p.nation+'/'+(w?.weapon||'code:'+p.id_code)
    if(!byNation.has(key)){
      const match=x=>x.nation===names[p.nation]
      let result
      if(w){
        const n=norm(w.weapon)
        const aa=p.nation==='it'?{lightaa:'light20mm',heavyaa:'heavy7546','7546aagun':'heavy7546','9053aagun':'heavy9053'}:
          p.nation==='de'?{lightaa:'light20mm',heavyaa:'heavy88mm','88mm':'heavy88mm'}:{}
        const token=aa[n]||weaponAliases[n]||n
        result=data().weapons.weapons.find(x=>match(x)&&norm(x.name)===token)||
          data().weapons.weapons.find(x=>match(x)&&norm(x.name).startsWith(token))
      }else result=data().unit_types.unit_types.find(x=>match(x)&&x.id_code===p.id_code)
      byNation.set(key,result||{})
    }
    return byNation.get(key)
  }
  const numberOf=n=>Number(n?.value??n)||0
  function armor(p){
    const pool=[],ws=p.weapons||[]
    const append=(w,points)=>{
      const protection=numberOf(ratings(p,w).armor_protection)
      if(protection>0&&points>0)pool.push({piece:p.id,weapon:w?.weapon,points,protection})
    }
    for(const w of ws)append(w,w.points)
    append(null,p.toe-sum(ws,w=>w.points))
    return pool
  }
  function armorDamage(c,units,minimum){
    const pool=units.flatMap(armor)
    let removed=0,guns=0
    // The defender meets the minimum with the fewest TOE, avoiding overkill at the last point.
    while(removed<minimum&&pool.length){
      const need=minimum-removed
      pool.sort((a,b)=>Math.min(b.protection,need)-Math.min(a.protection,need)||a.protection-b.protection)
      const choice=pool[0]
      choice.loss=(choice.loss||0)+1
      removed+=choice.protection;guns++
      if(choice.loss===choice.points){
        pool.shift()
        apply(choice)
      }
    }
    for(const entry of pool)if(entry.loss)apply(entry)
    function apply({piece,weapon,loss:amount}){
      c.effect(weapon?{kind:'weapon',piece,weapon,amount}:{kind:'loss',piece,amount})
    }
    return {removed,guns}
  }
  function shipHex(p){
    if(p.kind!=='ship'||p.side!=='cw')return null
    if(p.location?.hex)return p.location.hex
    if(p.location?.port==='alexandria')return 'E3613'
    if(['valletta','valetta','malta'].includes(p.location?.port))return 'M0805'
    return null
  }
  function ships(c,h){
    return pieces(c).filter(p=>shipHex(p)===h).map(p=>({piece:p.id,
      guns:c.view.fleet?.[p.id]?.guns||0,aa:c.view.fleet?.[p.id]?.aa||0})).filter(x=>x.guns>0)
  }
  const largeCities=new Set(['E3613','E3714','E1730','E1829','E1830','E1930','E1931'])
  const level=(c,h)=>c.view.fortifications?.[h]??(largeCities.has(h)?3:major(c,h)?2:0)
  function aaOf(p,low){
    if(!low&&/infantry|recce|reconnaissance|^tank/i.test(p.unit_type))return 0
    let n=numberOf(ratings(p).anti_air)*Math.max(0,p.toe-sum(p.weapons||[],w=>w.points))
    for(const w of p.weapons||[])n+=numberOf(ratings(p,w).anti_air)*w.points
    return n
  }
  function stock(c,side,h,kind){
    if(!battlefield(h))return Infinity
    if(!c.logistics||!globalThis.SandLogistics)return 0
    return SandLogistics.available({...c,side},h,kind)
  }
  function spend(c,side,h,cost){
    if(!battlefield(h))return true
    if(Object.keys(cost).some(k=>cost[k]>stock(c,side,h,k)))return false
    for(const [k,n] of Object.entries(cost))if(n)SandLogistics.consume({...c,side},h,k,n)
    return true
  }
  function reactionFlak(c,flights,h,side,night){
    const own=flights.filter(f=>f.side===side&&f.survivors)
    const enemy=other(side),def=c.air[enemy],units=at(c,enemy,h)
    const suppress=Math.floor(sum(own.filter(f=>f.mission==='suppress'),f=>f.survivors)/3)
    const groups=new Map()
    for(const f of own)if(f.mission!=='suppress'){
      const key=patrol(f)?'fighter':f.strafe||f.mission.startsWith('strafe')||dive(f.q)?'low':f.mission==='torpedo'?'fleet':f.mission
      if(!groups.has(key))groups.set(key,[])
      groups.get(key).push(f)
    }
    for(const [key,group] of groups){
      const low=key==='low',base=def.bases[h]
      let points=maltese(h)?base?.aa??def.aa??0:low?sites(base).filter(open).length:0
      if(enemy==='cw')points+=sum(ships(c,h),x=>x.aa)
      let heavy=0
      for(const p of units){
        const n=aaOf(p,low)
        if(n&&c.logistics&&globalThis.SandLogistics){
          const gunner={...c,side:enemy}
          const cost=p.toe*chart('50.2').logistics_played['anti-aircraft fire at one target group']
          if(SandLogistics.available(gunner,h,'ammo',[p.id])<cost)continue
          SandLogistics.consume(gunner,h,'ammo',cost,[p.id])
        }
        const heavyWeapon=sum(p.weapons||[],w=>{
          const type=ratings(p,w)
          return /heavy|88mm|90mm/i.test(type.name)?numberOf(type.anti_air)*w.points:0
        })
        const hm=/heavy|88mm|90mm/i.test(p.name)?n:Math.min(n,heavyWeapon)
        heavy+=hm
        points+=n-hm
      }
      const aa=heavy+Math.max(0,points-suppress)
      if(!aa)continue
      const targets=[]
      for(const f of group)for(let i=0;i<f.survivors;i++)targets.push({f,pilot:f.pilots[i]||0})
      const result=flak(c,aa,targets.length,key==='fighter'||low,night)
      for(let i=0;i<result.destroyed+result.aborted;i++){
        const index=Math.floor((c.roll(targets.length)-1))
        const {f,pilot}=targets.splice(index,1)[0]
        f.survivors--
        if(i<result.destroyed)f.lost.push(pilot)
      }
      log(c,h+' · '+aa+' AA vs '+names[side]+' '+key+' · '+result.destroyed+' down, '+result.aborted+' aborted (§46.3)')
    }
  }

  const targetRow=kind=>({dump:'supply dump',base:'airfield, air landing strip, port',
    port:'airfield, air landing strip, port',secondary:'airfield, air landing strip, port',
    fort:'fortification',workshop:'fortification',road:'road',railroad:'railroad'})[kind]||
    'trucks, flak suppression, combat units, Commonwealth Fleet'
  function bombard(c,points,target,shift=0,torpedoes=false){
    if(points<=0)return 0
    const t=chart('41.5')
    return result(t.targets[targetRow(target)],column(torpedoes?t.torpedo_points_columns:t.columns,points)+shift,d66(c))
  }
  const barrageSites=b=>sites(b).filter(site=>site.capacity&&(!site.water||site.maximum>1))
  function facilityTargets(c,side,kind){
    if(kind==='base')return Object.values(c.air[side].bases)
      .filter(b=>battlefield(b.hex)&&barrageSites(b).length).map(b=>b.hex)
    if(kind!=='workshop')return []
    const supply=c.logistics?.[side]
    const entries=new Set([...Object.keys(c.view.repair_sites?.[side]||{}),...(supply?.temporarySites||[])])
    for(const h of [...(supply?.closedSites||[]),...(supply?.removedSites||[])])entries.delete(h)
    return [...entries].filter(h=>battlefield(h)&&(!major(c,h)||level(c,h)>0))
  }
  function strikeWorks(c,side,h,task){
    if(c.air.worksHit?.stage!==stamp(c))c.air.worksHit={stage:stamp(c),hexes:[]}
    const marked=c.air.worksHit.hexes
    if(marked.includes(h)){log(c,task+'one level already lost this stage');return false}
    const fort=level(c,h)
    const damaged=!major(c,h)&&c.logistics&&globalThis.SandLogistics?.facilityHit?.(c,side,h)
    if(fort){
      c.effect({kind:'fortification',hex:h,amount:1})
      log(c,task+'level '+fort+' → '+(fort-1)+' (§41.37)')
    }else if(damaged)log(c,task+'workshop neutralized for this stage (§22.34)')
    if(fort||damaged)marked.push(h)
    return !!(fort||damaged)
  }
  function hitField(c,a,base,hits,strafe,task){
    const h=base.hex
    const ground=a.squadrons.filter(q=>q.base===h&&q.qty>q.flying&&(strafe||station(a,q)===base))
    if(!strafe)hits=Math.min(hits,base.capacity)
    let losses=strafe?sum(Array.from({length:hits},()=>die(c))):Math.floor(sum(ground,q=>q.qty-q.flying)*hits/10)
    if(!strafe)base.capacity-=hits
    let n=0
    for(const q of ground)while(losses>0&&q.qty>q.flying){
      casualty(c,a,q,0,strafe?'strafed':'bombed');losses--;n++
    }
    log(c,task+n+' aircraft hit, capacity '+base.capacity+'/'+base.maximum)
    return hits
  }
  // §§27.53–54 and 27.86. A raid on a runway causes no aircraft
  // casualties. Group grounded aircraft by model across all squadrons.
  function raidTargets(c,side,h,sas=false){
    const a=c.air[side],field=facility(a,h,false),models=[]
    for(const q of a.squadrons){
      if(q.base!==h||q.qty<=q.flying||!station(a,q)||!sas&&(boat(q)||!field))continue
      let type=models.find(x=>x.model===q.model)
      if(!type){type={model:q.model,name:label(q),count:0};models.push(type)}
      type.count+=q.qty-q.flying
    }
    return {field:field?.maximum>1&&field.capacity>0,models}
  }
  function raidDamage(c,side,h,kind,model,pct=10){
    const a=c.air[side],sas=kind==='sas'
    const {field,models}=raidTargets(c,side,h,sas)
    if(kind==='field'){
      if(!field)throw Error('No airfield to raid (§27.53)')
      return --facility(a,h,false).capacity
    }
    if(!sas&&(kind!=='planes'||!models.some(t=>t.model===model)))throw Error('No planes to raid (§27.54)')
    const byModel=models.sort((a,b)=>Number(b.model===model)-Number(a.model===model))
    let left=Math.ceil(sum(models,t=>t.count)*pct/100),destroyed=0
    for(const t of byModel){
      if(sas)left=Math.ceil(t.count*pct/100)
      for(const q of a.squadrons){
        if(q.base!==h||q.model!==t.model)continue
        while(left&&q.qty>q.flying){
          casualty(c,a,q,0,'bombed')
          left--;destroyed++
        }
      }
    }
    return destroyed
  }
  function artillery(c,side,h,kind,points,shift=0){
    if(!sides.includes(side)||!battlefield(h)||!['fort','road','railroad','workshop','dump','base'].includes(kind)||
       !Number.isFinite(points)||points<0||!Number.isInteger(shift))throw Error('Invalid barrage (§12.5)')
    const field=kind==='base'?barrageSites(c.air[side].bases[h]).sort((a,b)=>b.capacity-a.capacity)[0]:null
    if(kind==='base'&&!field||kind==='workshop'&&!facilityTargets(c,side,kind).includes(h))throw Error('Unavailable facility (§12.51)')
    const t=chart('41.5'),columns=['base','dump'].includes(kind)?t.columns:t.barrage_points_columns
    const index=column(columns,Math.floor(points))-Math.abs(shift)
    const task=h+' · barrage on '+kind+' · '+points+' pts · '
    if(index<0){log(c,task+'no effect after terrain (§12.34)');return 0}
    const roll=d66(c),hits=result(t.targets[targetRow(kind)],index,roll),label=task+'roll '+roll+' · '
    if(!hits){log(c,label+'no effect');return 0}
    if(kind==='fort'||kind==='workshop')return Number(strikeWorks(c,side,h,label))
    if(field)return hitField(c,c.air[side],field,hits,false,label)
    if(kind==='dump'){
      const lost=SandLogistics.damage(c,side,h,hits)
      SandLogistics.truckLoss(c,side,h,Math.floor(hits/10),'unattached')
      log(c,label+hits+'% lost, '+lost+' supply points')
    }else{
      c.effect({kind,hex:h,amount:1})
      log(c,label+(kind==='road'?'reduced to track':'railway closed'))
    }
    return hits
  }
  const carriesTroops=k=>k==='airdrop'||k==='airlift'
  function airborne(c,p){
    // The OA exceptions are Folgore, Ramcke and the SAS. The Libyan
    // Parachute Regiment is specifically barred despite its title.
    for(let unit=p,i=0;i<4&&unit;i++,unit=c.view.pieces[unit.parent]){
      const description=[unit.name,unit.parent,unit.abbreviation,unit.id].join(' ')
      if(/Libyan.*parachute/i.test(description))return false
      if(/Folgore|Ramcke|Special Air Service|\bSAS\b/i.test(description))return true
    }
    return p.nation==='it'&&p.id_code==='v'||p.nation==='de'&&p.id_code==='h'
  }
  function loadable(c,p){
    if(p.side!==c.side||!land(p)||p.attached_to||p.engaged||p.contact||p.cp_spent||p.status==='broken-down')return false
    const cycle=/motorcycle|motor cycle|motor-cycle/i.test(p.name+' '+p.unit_type)
    if(!cycle&&!/infantry/i.test(p.unit_type)&&!airborne(c,p))return false
    if(!cycle&&(p.motorised||!p.carriable&&/motorised|motorized|motor infantry|\bmtr\b/i.test(p.name)))return false
    if(!airborne(c,p)&&p.weapons?.some(w=>w.points))return false
    return !c.logistics?.[c.side]?.trucks?.some(t=>t.attached===p.id&&t.count)
  }
  function dropZone(c,h){
    const geo=geography(c),cell=geo?.cells.get(h)
    if(!cell||!['clear','gravel','desert'].includes(cell.terrain)||at(c,other(c.side),h).length)return false
    if(c.view.to_act===c.side&&c.view.zoc?.[h])return false
    const [x,y]=axial(h)
    for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++){
      if(Math.abs(i+j)>2)continue
      const near=atAxial(x+i,y+j)
      if(geo.features.has(near)||sides.some(s=>sites(c.air[s].bases[near]).some(open)))return true
    }
    return false
  }
  function disembark(c,f){
    const p=c.view.pieces[f.personnel],drop=f.mission==='airdrop',rate=f.cfg.transport.toe_points
    if(!p?.toe)return
    const lost=Math.min(p.toe,Math.ceil(rate*f.lost.length)),remaining=p.toe-lost
    if(lost)c.effect({kind:'loss',piece:p.id,amount:lost})
    const landed=remaining>0&&remaining<=Math.floor(f.survivors*rate)
    if(landed){
      c.effect({kind:f.mission,piece:p.id,hex:f.h,amount:1})
      if(drop)(c.air[f.side].lastDrop??={})[p.id]=stamp(c)
    }
    const note=landed?remaining+' TOE landed at '+f.h:remaining?'surviving lift returned to base':'no survivors'
    log(c,titles[f.mission]+' · '+(p.name||p.id)+' · '+note+(lost?' · '+lost+' TOE lost':'')+' (§42)')
  }
  const cargoMission=k=>k.startsWith('drop-')||k.startsWith('carry-')
  function shipment(c,q,cfg,count,kind){
    if(!cfg.transport?.supply_tons||!battlefield(q.base)||!c.logistics||!globalThis.SandLogistics)return 0
    const good=kind.split('-')[1]
    const tons={ammo:4,stores:1,fuel:0.125,water:1/6}[good]
    return Math.min(Math.floor(count*cfg.transport.supply_tons/tons),stock(c,c.side,q.base,good))
  }
  function deliver(c){
    const a=c.air[c.side]
    for(const x of a.deliveries){
      if(!at(c,other(c.side),x.h).length){
        SandLogistics.deposit(c,x.h,{[x.good]:x.amount})
        log(c,x.h+' · '+x.amount+' '+x.good+' distributed from airlift (§42.35)')
      }else log(c,x.h+' · airlift lost to enemy occupation')
    }
    a.deliveries=[]
  }
  function strike(c,flights,side,h,night,worksHit){
    const enemy=other(side),a=c.air[enemy],units=at(c,enemy,h)
    const targets=new Set(flights.filter(f=>f.side===side&&f.survivors&&!patrol(f)).map(f=>f.mission))
    const fort=level(c,h)
    for(const mission of targets){
      if(carriesTroops(mission)||mission==='suppress'||mission==='transfer'||mission==='strafe-port'||
        mission==='torpedo'&&targets.has('fleet'))continue
      const group=flights.filter(f=>f.side===side&&f.mission===mission&&f.survivors)
      const size=sum(group,x=>x.survivors)
      let pts=sum(group,f=>f.survivors*(f.cfg.bombload||f.cfg.torpedo||0))
      if(mission==='port')pts+=Math.floor(sum(flights.filter(f=>f.side===side&&f.mission==='strafe-port'),f=>f.survivors*f.cfg.tacair)/2)
      if(night)pts=Math.floor(pts/2)
      const strafe=mission.startsWith('strafe'),type=mission.replace(/^strafe-/,'')
      const base=type==='secondary'?a.bases[h]?.second:a.bases[h]
      const task=h+' · '+names[side]+' '+titles[mission]+' · '
      if(type==='fleet'||type==='torpedo'){
        const bombs=type==='fleet'?pts:0
        const torps=sum(flights.filter(f=>f.side===side&&f.mission==='torpedo'),f=>f.survivors*f.cfg.torpedo)
        let damage=bombard(c,bombs,'fleet')+bombard(c,torps,'fleet',0,true)
        const shipsHere=ships(c,h).sort((x,y)=>x.guns-y.guns)
        let applied=0
        for(const {piece,guns} of shipsHere){
          const amount=Math.min(damage,guns)
          if(!amount)break
          c.effect({kind:'ship',piece,amount})
          damage-=amount;applied+=amount
        }
        log(c,task+bombs+' bomb pts, '+torps+' torpedo pts · '+applied+' gun points lost (§41.72)')
        continue
      }
      if(cargoMission(type)){
        const good=type.split('-')[1]
        const amount=sum(group,f=>Math.floor(f.cargo*f.survivors/f.count))
        if(type.startsWith('drop-')){
          SandLogistics.deposit({...c,side},h,{[good]:amount})
          log(c,task+amount+' '+good+' landed (§42.46)')
        }else{
          c.air[side].deliveries.push({good,h,amount})
          log(c,task+amount+' '+good+' awaiting distribution (§42.35)')
        }
        continue
      }
      if(type==='recon'){
        const t=chart('42.27'),roll=die(c)+Math.floor(size/4)
        const n=t.battalion_equivalents_revealed[column(t.roll,roll)]
        const order=p=>/^tank/i.test(p.unit_type)?0:/infantry/i.test(p.unit_type)?1:2
        const contact=units.sort((x,y)=>order(x)-order(y)).slice(0,n==='all'?units.length:n)
        log(c,task+(contact.map(p=>p.unit_type+' '+p.toe).join(', ')||'No identification')+' (§42.27)')
        continue
      }
      let hits
      if(strafe){
        const t=chart('40.8'),power=sum(group,f=>f.survivors*f.cfg.tacair)
        const shift=type==='infantry'?(fort>=2?-2:-1):type==='armor'&&fort>=2?-1:['dump','trucks'].includes(type)?1:0
        hits=result(t.results,Math.min(t.columns.length-1,column(t.columns,power)+shift),d66(c))
        if(type==='dump')hits=Math.min(100,10*hits)
      }else if(type==='mine'){
        const t=chart('41.52'),threshold=t.mined[column(t.average_bombload_of_six_planes,Math.floor(pts/size))]
        hits=0
        for(let i=6;i<=size;i+=6)if(die(c)<=threshold)hits++
      }else hits=bombard(c,pts,type,type==='pin'&&fort>=2?-1:0)
      if(type==='armor'){
        const minimum=sum(Array.from({length:hits},()=>die(c)))
        const {removed,guns}=armorDamage(c,units,minimum)
        c.effect({kind:'dummy',hex:h,side:enemy,amount:1})
        log(c,task+guns+' TOE · '+removed+' armor protection removed against '+minimum+' (§40.65)')
      }else if(type==='pipe'){
        const broken=hits>=2&&SandLogistics.breakPipe(c,enemy,h)
        log(c,task+(broken?'pipeline destroyed':'no effect')+' (§40.67)')
      }else if(type==='road'||type==='railroad'){
        const key=type+h
        if(hits&&!worksHit.has(key)){
          worksHit.add(key)
          c.effect({kind:type,hex:h,amount:1})
          log(c,task+(type==='road'?'reduced to track':'railway closed')+' (§41.38)')
        }else log(c,task+'no additional damage')
      }else if(type==='fort'||type==='workshop'){
        if(hits)strikeWorks(c,enemy,h,task)
        else log(c,task+'no effect')
      }else if(type==='pin'){
        let pinned=0
        for(const p of units.sort((x,y)=>Number(x.equivalent==='company')-Number(y.equivalent==='company'))){
          const cost=/tank|artillery|gun/i.test(p.unit_type)?2:1
          if(hits<cost)continue
          c.effect({kind:'pin',piece:p.id,amount:1})
          hits-=cost;pinned++
        }
        log(c,task+pts+' bomb points, '+pinned+' pinned (§41.91)')
      }else if(type==='infantry'||type==='flak'){
        const pool=units.filter(p=>type==='infantry'?/infantry|engineer/i.test(p.unit_type):aaOf(p,true)>0)
        let losses=0
        for(const p of pool){
          const n=Math.min(hits,p.toe)
          if(n){
            if(type==='infantry')SandLogistics.riderLoss?.(c,enemy,p.id,n)
            c.effect({kind:'loss',piece:p.id,amount:n});losses+=n;hits-=n
          }
        }
        log(c,task+losses+' TOE lost')
      }else if(type==='dump'&&c.logistics){
        const lost=SandLogistics.damage(c,enemy,h,hits)
        if(!strafe)SandLogistics.truckLoss(c,enemy,h,Math.floor(hits/10),'unattached')
        log(c,task+hits+'% lost, '+lost+' supply points')
      }else if(type==='trucks'&&c.logistics){
        log(c,task+SandLogistics.truckLoss(c,enemy,h,hits)+' truck points lost')
      }else if(type==='port'||type==='mine'){
        if(hits)SandConvoys.damage(c,h,hits,type==='mine'?'mine':'bomb')
        log(c,task+hits+(type==='mine'?' mines':' levels lost'))
      }else if((type==='base'||type==='secondary')&&base){
        hitField(c,a,base,hits,strafe,task)
      }
    }
  }
  const titles={airlift:'Airlift troops',airdrop:'Drop airborne troops',pin:'Bomb troops',flak:'Bomb AA',base:'Bomb airfield',trucks:'Bomb trucks',dump:'Bomb dump',
    workshop:'Bomb workshop',secondary:'Bomb second air facility',road:'Bomb road',railroad:'Bomb railway',fort:'Bomb fortifications',fleet:'Bomb fleet',torpedo:'Torpedo fleet','strafe-armor':'Strafe armor','strafe-pipe':'Strafe water pipeline',
    'strafe-infantry':'Strafe infantry','strafe-base':'Strafe airfield','strafe-trucks':'Strafe trucks',
    'strafe-dump':'Strafe dump','strafe-port':'Strafe port',port:'Bomb port',mine:'Mine harbour',scramble:'Scramble',escort:'Defensive CAP',
    cap:'Offensive CAP',suppress:'Suppress flak',recon:'Reconnaissance',transfer:'Transfer',
    'drop-stores':'Airdrop stores','drop-ammo':'Airdrop ammunition',
    'carry-water':'Airlift water','carry-fuel':'Airlift fuel','carry-ammo':'Airlift ammunition','carry-stores':'Airlift stores'}
  const combinedTarget=k=>({pin:'strafe-infantry',base:'strafe-base',trucks:'strafe-trucks',dump:'strafe-dump',port:'strafe-port'})[k]
  const bomb=m=>['pin','flak','base','secondary','dump','trucks','port','mine','fleet','torpedo','fort','workshop','road','railroad'].includes(m)
  function loadout(q,mission,range,night){
    const capable=(value)=>night?/night/.test(value):value&&value!=='night_only'
    const configs=configurations(q).filter(cfg=>{
      if(mission==='transfer')return range<=cfg.range*2
      if(range>cfg.range||cfg.range_use)return false
      const m=cfg.missions
      if(mission==='scramble')return fighter(q)&&capable(m.scramble)&&range<=15
      if(carriesTroops(mission))return !!cfg.transport?.toe_points&&(mission==='airdrop'||!cfg.transport.troops)
      if(cargoMission(mission))return !!cfg.transport?.supply_tons
      if(mission==='recon')return !!m.reconnaissance
      if(mission==='torpedo')return !night&&cfg.torpedo&&capable(m.bomb)
      if(mission==='strafe-armor')return /strafe armor/.test(m.cap_or_strafe)
      if(bomb(mission))return !!(cfg.bombload||!night&&mission==='port'&&cfg.torpedo)&&
        (capable(m.bomb)||capable(m.strafe_or_bomb))
      if(mission.startsWith('strafe'))return !!(m.cap_or_strafe||m.strafe_or_bomb)
      return fighter(q)&&!!cfg.may_initiate_air_combat&&(capable(m.cap_or_strafe)||
        mission==='cap'&&night&&!!m.cap_or_strafe)
    })
    return configs.sort((a,b)=>bomb(mission)?b.bombload-a.bombload:b.maneuver-a.maneuver)[0]
  }
  function military(c){
    const targets=new Map(),side=c.side,enemy=other(side)
    const add=(h,k)=>{
      if(!h||storm(c,h))return
      if(!targets.has(h))targets.set(h,new Set())
      targets.get(h).add(k)
    }
    for(const p of pieces(c)){
      const ship=shipHex(p)
      if(ship&&!maltese(ship)&&c.view.fleet?.[p.id]?.guns)add(ship,side==='axis'?'fleet':'friendly')
      const h=land(p)
      if(!h)continue
      if(p.side===side)add(h,'friendly')
      else{
        add(h,'enemy')
        if(/infantry|engineer/i.test(p.unit_type))add(h,'infantry')
        if(aaOf(p,true))add(h,'aa')
        if(armor(p).length)add(h,'armor')
      }
    }
    for(const h of c.view.dummy_tanks?.[enemy]||[]){add(h,'armor');add(h,'enemy')}
    for(const b of Object.values(c.air[enemy].bases))if(battlefield(b.hex)){
      if(b.capacity)add(b.hex,'base')
      if(b.second?.capacity)add(b.hex,'secondary')
    }
    for(const b of Object.values(c.air[side].bases))if(sites(b).some(open)&&(battlefield(b.hex)||maltese(b.hex)))add(b.hex,'friendlyBase')
    for(const h of facilityTargets(c,enemy,'workshop'))add(h,'workshop')
    if(c.logistics){
      for(const h of Object.keys(c.logistics[enemy].pipeline||{}))if(battlefield(h))add(h,'pipe')
      for(const [h,d] of Object.entries(c.logistics[enemy].dumps))
        if(battlefield(h)&&Object.values(d).some(x=>+x>0))add(h,'dump')
      for(const t of c.logistics[enemy].trucks)if(t.count&&battlefield(t.hex)&&!t.transit)add(t.hex,'trucks')
    }
    if(c.convoys&&globalThis.SandConvoys)for(const p of SandConvoys.ports(c))if(p.level&&p.owner===enemy)add(p.hex,'port')
    return targets
  }
  function missions(c,h,tags){
    if(maltese(h))return ['transfer']
    const list=['cap','escort','scramble']
    const m=major(c,h),lev=level(c,h)
    if(tags.has('workshop'))list.push('workshop')
    if(tags.has('secondary')){
      list.push('secondary')
      if(!tags.has('base')&&!m)list.push('strafe-base')
    }
    if(tags.has('armor')&&!m)list.push('strafe-armor')
    if(tags.has('pipe')&&!m)list.push('strafe-pipe')
    if(tags.has('fleet'))list.push('fleet','torpedo')
    if(tags.has('fort')||lev>0&&['enemy','base','port','dump','trucks','fleet'].some(k=>tags.has(k)))list.push('fort')
    for(const type of ['road','railroad'])if(tags.has(type))list.push(type)
    if(tags.has('friendlyBase'))list.push('transfer','carry-fuel','carry-water','carry-stores','carry-ammo')
    if(tags.has('friendly')&&!tags.has('enemy'))list.push('drop-stores','drop-ammo')
    if(tags.has('enemy')){
      if(!m||lev<=1)list.push('pin')
      if(!m)list.push('recon')
      if(tags.has('infantry')&&!m)list.push('strafe-infantry')
      if(tags.has('aa'))list.push('flak')
    }
    if(tags.has('port')){
      list.push('port','mine')
      if(!m&&c.air[c.side].orders.some(o=>o.h===h&&o.mission==='port'&&!o.night))list.push('strafe-port')
    }
    for(const type of ['base','dump','trucks'])if(tags.has(type)){
      if(type!=='trucks'||!m||!lev)list.push(type)
      if(!m)list.push('strafe-'+type)
    }
    if(tags.has('enemy')||tags.has('base')||tags.has('fleet'))list.push('suppress')
    return list
  }
  function transferRoom(a,q,h){
    const orders=a.orders.filter(o=>o.mission==='transfer'&&o.h===h)
    const b=facility(a,h,boat(q))
    if(!open(b))return false
    return maltese(h)?onField(a,h)+sum(orders,o=>o.count)+q.qty<=b.capacity*18:
      a.squadrons.filter(x=>x.base===h&&x.qty&&station(a,x)===b).length+
        orders.filter(o=>boat(a.squadrons.find(x=>x.id===o.id))===b.water).length<b.capacity
  }
  const italy=h=>h==='Sicily'||h==='Italy'
  function mediterranean(a,q,destination){
    let total=0,based=0,crete=0,strength=0,north=0
    for(const x of a.squadrons){
      const h=x===q?destination:x.base
      strength+=x.qty
      if(italy(h))north+=x.qty
      if(!strategic(x))continue
      total+=x.qty
      if(south(h))based+=x.qty
      if(h==='Crete')crete+=x.qty
    }
    return {total,based,crete,strength,north}
  }
  function mayPost(c,a,q,h){
    if(a.side!=='axis')return true
    const counts=mediterranean(a,q,h)
    if(c.group===4&&italy(h)&&!italy(q.base)&&10*counts.north>counts.strength)return false
    if(!strategic(q))return true
    return 4*counts.based>=3*counts.total&&(c.turn<35||2*counts.crete>=counts.total)
  }
  function suez(c,a){
    if(c.turn<35||a.side!=='axis')return null
    const month=Math.floor((c.turn-35)/4),index=(c.turn-35)%4*3+c.stage-1
    const previous=a.suez?.month===month?a.suez.used:Math.min(index,4)
    const required=4-previous
    const block=required>0&&(12-index<=required||a.suez?.decision===stamp(c)&&a.suez.reserve||
      a.suez?.decision!==stamp(c)&&index<4)
    return {month,index,previous,required,block}
  }
  function enforceBases(c,a){
    if(a.side!=='axis')return
    if(c.turn>=35)base(a,'Crete',999)
    let moved=0
    for(const q of a.squadrons.filter(q=>strategic(q)&&q.qty&&q.base!=='Crete'&&!q.flying)
        .sort((x,y)=>Number(south(x.base))-Number(south(y.base))||y.qty-x.qty)){
      const {total,based,crete}=mediterranean(a)
      if(4*based>=3*total&&(c.turn<35||2*crete>=total))break
      if(c.turn<35&&south(q.base))continue
      q.base=c.turn<35?'Sicily':'Crete'
      q.rebased=stamp(c);moved+=q.qty
    }
    if(moved)log(c,moved+' German bombers in transit to '+(c.turn<35?'Sicily':'Crete')+' (§43.1)')
  }
  function mediterraneanOrders(c,a,offer){
    const plan=suez(c,a)
    if(plan?.required>0&&plan.required<12-plan.index&&a.suez?.decision!==stamp(c)){
      offer('suez',plan.block?'Defer Suez commitment':'Assign this stage to Suez',
        plan.required+' of '+(12-plan.index)+' stages still required · §43.23',()=>{
          a.suez={month:plan.month,used:plan.previous,decision:stamp(c),reserve:!plan.block}
        })
    }
    for(const q of a.squadrons)if(south(q.base)&&q.qty&&q.rebased!==stamp(c)&&q.strategic!==c.turn){
      for(const h of ['Italy','Sicily','Crete']){
        if(h===q.base||!a.bases[h]||!mayPost(c,a,q,h))continue
        offer('post.'+q.id+'.'+h,q.id+' · '+q.base+' → '+h,q.qty+'× '+label(q)+' · spends this stage',()=>{
          q.base=h;q.rebased=stamp(c)
          log(c,q.id+' transferred to '+h+' (§43.14)')
        })
      }
    }
  }
  function levelRows(c){
    const index=c.scenario.includes('campaign')&&c.scenario!=='italian-campaign'?0:
      c.group===4?(c.scenario==='the-last-chance'?4:5):c.group
    return Object.values(chart('44.41').rows)[index]
  }
  function pilotChoices(a,from){
    return a.squadrons.filter(q=>q!==from&&q.nation===from.nation&&fighter(q)&&
      q.qty>q.pilots.length+(a.training||[]).filter(t=>t.to===q.id).length)
  }
  function crewOrders(c,a,add){
    const pilots=a.pilotMenu,index=a.abortMenu
    const offer=(section,...args)=>add(...args,section)
    if(index!=null){
      const o=a.orders[index],q=findSquad(c,a.side,o.id)
      const detail=o.id+' · '+label(q)+' → '+o.h+' · fuel and bomb load spent'
      const close=()=>{delete a.abortMenu}
      offer('Recall','back','Back to flight plans','Keep existing orders',close)
      if(o.abort)offer('Recall','abort.cancel','Continue mission',detail,()=>{delete o.abort;close()})
      for(let n=o.count;n>=(wholeFlight(o)?o.count:1);n--){
        for(const condition of ['contact','now']){
          const label=condition==='contact'?'If enemy CAP appears':'Before combat'
          offer(label,'abort.'+condition+'.'+n,'Recall '+(n+o.extra)+' · '+label,detail,()=>{
            o.abort={condition,count:n};close()
          })
        }
      }
      return true
    }
    if(pilots){
      const close=()=>{delete a.pilotMenu}
      offer('Pilots','back','Back to flight plans','Leave pilots in place',close)
      if(!pilots.from){
        for(const q of a.squadrons){
          if(!fighter(q)||!q.pilots.length||q.flying||!pilotChoices(a,q).length)continue
          for(const rating of new Set(q.pilots)){
            const count=q.pilots.filter(r=>r===rating).length
            offer(names[q.nation],'pilot.'+q.id+'.'+rating,q.id+' · '+label(q)+' · rating +'+rating,
              q.base+' · '+count+' available · select one pilot',()=>{a.pilotMenu={from:q.id,rating}})
          }
        }
      }else{
        const from=findSquad(c,a.side,pilots.from),rating=pilots.rating
        for(const q of pilotChoices(a,from)){
          const conversion=from.model!==q.model,strategic=c.phase==='strategic-air'
          const due=stamp(c)+(conversion?3:strategic?0:1)
          const wait=conversion?'3 stages to retrain':strategic?'available after strategic air':'available next stage'
          offer(conversion?'Retrain':'Same type','post.'+q.id,q.id+' · '+label(q)+' · '+q.base,
            from.id+' pilot +'+rating+' · '+wait,()=>{
              from.pilots.splice(from.pilots.indexOf(rating),1)
              ;(a.training??=[]).push({from:from.id,to:q.id,rating,due})
              log(c,names[a.side]+' · pilot +'+rating+' from '+from.id+' to '+q.id+' · '+wait+' (§40.1)')
              close()
            })
        }
      }
      return true
    }
    if(!a.orders.length&&a.squadrons.some(q=>q.pilots.length&&fighter(q)&&pilotChoices(a,q).length))
      offer('Pilots','pilots','Reassign a pilot','Change squadron or retrain on another type',()=>{a.pilotMenu={}})
    a.orders.forEach((o,i)=>{
      if(!mayRecall(o))return
      const status=!o.abort?'Continue mission':(o.abort.count+o.extra)+' recalled '+(o.abort.condition==='contact'?'if intercepted':'before combat')
      offer('Recall','recall.'+i,'Recall orders · '+o.id+' → '+o.h,titles[o.mission]+' · '+status,()=>{a.abortMenu=i})
    })
    return false
  }
  function listOrders(c){
    const s=c.side,a=c.air[s],out=[],n=a.orders.length
    const add=(id,title,detail,hex,priority,run)=>out.push({id,title,detail,...(hex&&(battlefield(hex)||/^M/.test(hex))?{hex}:{}),priority,run})
    if(c.phase==='works')return projectOrders(c)
    if(!['air','strategic-air'].includes(c.phase))return []
    const strategicPhase=c.phase==='strategic-air'
    if(!a.target&&!a.grid&&crewOrders(c,a,(id,title,detail,run,section)=>{
      add(id,title,detail,null,0,run)
      out.at(-1).section=section
    }))return out
    const people=new Map()
    if(!strategicPhase&&c.airLandable)for(const p of pieces(c))if(loadable(c,p)&&!a.orders.some(o=>o.personnel===p.id)){
      const h=land(p)
      if(!people.has(h))people.set(h,[])
      people.get(h).push(p)
    }
    const island=islandFields(c.air.cw)
    if(strategicPhase&&(!island.length||s==='cw'&&!c.air.axis.commitment?.row))return []
    const available=a.squadrons.filter(q=>q.fuelled&&canUse(c,s,q,strategicPhase))
    const heldForSuez=suez(c,a)?.block
    if(strategicPhase&&s==='axis'&&!a.commitment){
      if(!available.some(q=>['Sicily','Italy'].includes(q.base)&&aircraftReady(q,c)))return []
      levelRows(c).forEach((limit,i)=>{
        if(!limit||a.levels[i]>=limit)return
        add('level.'+i,'Malta · level '+chart('44.41').columns[i],limit==='U'?'Unlimited · roll 2d6':(limit-a.levels[i])+' uses left',null,2+i,()=>{
          const roll=die(c)+die(c),row=chart('44.42').rows[roll][i]
          a.levels[i]++
          a.commitment={level:i,roll,row}
          log(c,row?'Malta availability '+row[0]+'% + '+row[1]+'% extra (§44.42)':'Malta raid unavailable (§44.42)')
        })
      })
      return out.every(o=>o.id==='pilots')?[]:out.sort((x,y)=>y.priority-x.priority)
    }
    if(strategicPhase&&s==='axis'&&!a.commitment?.row)return []
    const geo=geography(c),sizes=new Set()
    if(strategicPhase){
      for(const b of island){
        const tags=new Set()
        if(b.capacity)tags.add('base')
        if(b.hex==='M0805'&&ships(c,b.hex).length)tags.add('fleet')
        if(tags.size)matchFlights(b.hex,tags,false)
      }
      return out.every(o=>o.id==='pilots')?[]:out.sort((x,y)=>y.priority-x.priority)
    }
    const targets=military(c),current=a.target
    if(!current&&!a.grid&&s==='axis'&&!a.orders.length)mediterraneanOrders(c,a,(id,title,detail,run)=>{
      add(id,title,detail,null,0,run)
      out.at(-1).section='Mediterranean bases'
    })
    if(!current&&!a.grid&&s==='cw')islandOrders(c,a,(id,title,detail,h,run)=>{
      add(id,title,detail,h,0,run)
      out.at(-1).section='Malta'
    })
    if(!current&&geo&&available.length){
      const key=a.grid||''
      for(const next of geo.grid.get(key)||[]){
        if(next.length===5){
          if(storm(c,next))continue
          const tags=terrainTags(c,next,targets.get(next))
          if(!matchFlights(next,tags,true))continue
          add('sector.'+next,'Plan flight · '+next,[geo.cells.get(next).terrain,...tags].join(' · '),next,0,
            ()=>{a.target=next;a.grid=null})
        }else{
          add('grid.'+next,(next.length===1?'Map sheet ':'Hex row ')+next,'Patrols, routes, transport and strikes',null,0,()=>{a.grid=next})
        }
        out.at(-1).section='Map patrols'
      }
      if(key){
        add('back','Return to sectors','Close map selection',null,0,()=>{a.grid=null})
        return out
      }
    }
    if(!current){
      if(!available.length)return out
      if(a.via)add('direct','Clear waypoint','Resume direct flights',null,0,()=>{a.via=null})
      for(const [h,tags] of targets){
        const count=at(c,other(s),h).length+(c.view.dummy_tanks?.[other(s)]||[]).filter(hex=>h===hex).length
        const summary=[count?count+' enemy units':'',tags.has('trucks')?'Trucks':'',tags.has('dump')?'Supply dump':'',
          tags.has('base')?'Hostile field':'',tags.has('friendlyBase')?'Friendly field':'',tags.has('port')?'Port':'',tags.has('fleet')?'CW fleet':'',
          tags.has('workshop')?'Repair site':'',tags.has('armor')?'Armor':'',tags.has('pipe')?'Water pipeline':''].filter(Boolean)
        const urgency=Math.max(0,1-directOrFar(h,front(c,s))/40)
        const strike=tags.has('enemy')||tags.has('dump')||tags.has('base')||tags.has('fleet')
        const priority=n>=3||a.visited?.includes(h)?0:
          n<2&&strike?5+Math.min(count,5)+urgency:n===2&&tags.has('friendly')?3+urgency:0
        if(matchFlights(h,tags,true)){
          add('sector.'+h,'Plan flight · '+h,summary.join(' · ')||'Friendly troops · patrol',h,priority,()=>{a.target=h})
          out.at(-1).section=tags.has('fleet')?'Fleet':tags.has('enemy')?'Enemy troops':tags.has('port')?'Ports':tags.has('base')?'Enemy airfields':
            tags.has('dump')||tags.has('trucks')||tags.has('pipe')||tags.has('workshop')?'Enemy supply':tags.has('friendlyBase')?'Friendly airfields':'Friendly troops'
        }
      }
      return out
    }
    const tags=terrainTags(c,current,targets.get(current))
    if(!strategicPhase)add('back','Choose another sector','Cancel target selection',current,0,()=>{a.target=null;a.flightSize=0})
    if(!strategicPhase&&battlefield(current)&&!a.via){
      add('via.'+current,'Fly via '+current,'Set a waypoint, then choose a destination',current,0,
        ()=>{a.via=current;a.target=null;a.flightSize=0})
      out.at(-1).section='Route'
    }
    if(tags)matchFlights(current,tags,false)
    if(a.flightSize)sizes.add(0)
    for(const size of sizes){
      if(size===a.flightSize)continue
      add('size.'+size,size?'Send '+size+' aircraft':'Use all available planes',
        'Applies to your next flight at '+current,current,0,()=>{a.flightSize=size})
      out.at(-1).section='Flight size'
    }
    return out.sort((x,y)=>y.priority-x.priority)
    function matchFlights(current,tags,probe){
      const kinds=strategicPhase?s==='cw'?['escort']:[...(tags.has('base')?['base']:[]),'cap','suppress',
        ...(tags.has('fleet')?['fleet','torpedo']:[])]:missions(c,current,tags)
      for(const q of available){
        if(strategicPhase&&(s==='cw'?!maltese(q.base):q.base==='Crete'))continue
        if(!strategicPhase&&maltese(current)&&maltese(q.base))continue
        if(a.via&&(q.base===a.via||current===a.via||!battlefield(current)))continue
        const range=routed(q.base,current,a.via),usable=aircraftReady(q,c)
        if(!Number.isFinite(range)||!configurations(q).some(x=>range<=x.range*(tags.has('friendlyBase')?2:1)))continue
        if(usable&&people.has(q.base)&&current!==q.base&&battlefield(current)&&!tags.has('enemy')&&
            !a.orders.some(o=>o.personnel&&o.h===current)&&configurations(q).some(x=>x.transport?.toe_points)){
          for(const mode of ['airlift','airdrop']){
            const drop=mode==='airdrop'
            const cfg=loadout(q,mode,range,false)
            if(!cfg||(!drop&&!tags.has('friendlyBase')))continue
            for(const person of people.get(q.base)){
              const needed=Math.ceil(person.toe/cfg.transport.toe_points)
              if(needed>usable||a.flightSize&&a.flightSize!==needed)continue
              if(drop&&(!airborne(c,person)||stamp(c)-(a.lastDrop?.[person.id]??-12)<12||!dropZone(c,current)))continue
              if(!c.airLandable(person.id,current,drop))continue
              if(probe)return true
              const id=q.id+'.'+mode+'.'+current+'.'+person.id
              add(id,titles[mode]+' · '+(person.name||person.id),
                q.id+' · '+needed+'× '+label(q)+' · '+person.toe+' TOE · '+q.base+' → '+current,current,0,()=>{
                a.orders.push({id:q.id,h:current,mission:mode,personnel:person.id,count:needed,extra:0,night:false,cargo:0,
                  ...(a.via?{via:a.via}:{})})
                q.flying+=needed;q.tactical=c.turn
                a.target=null;a.via=null;a.flightSize=0
                ;(a.visited??=[]).push(current)
                log(c,names[s]+' · sealed air assignment '+a.orders.length)
              })
              out.at(-1).section='Transport'
            }
          }
        }
        for(const kind of kinds){
          if(kind==='scramble'&&a.orders.some(o=>o.id===q.id&&o.mission==='scramble'))continue
          if(q.base==='Crete'&&bomb(kind)&&(heldForSuez||a.orders.some(o=>o.h===current&&o.mission==='escort'&&
              battlefield(findSquad(c,s,o.id).base))))continue
          if(kind==='escort'&&battlefield(q.base)&&a.orders.some(o=>o.h===current&&bomb(o.mission)&&
              findSquad(c,s,o.id).base==='Crete'))continue
          if(kind==='transfer'&&(q.flying||current===q.base||!a.bases[current]||!mayPost(c,a,q,current)||
            !transferRoom(a,q,current)))continue
          if(kind==='recon'&&a.orders.some(o=>o.h===current&&bomb(o.mission))||
            bomb(kind)&&a.orders.some(o=>o.h===current&&o.mission==='recon'))continue
          for(const night of [false,true]){
            if(night&&!['port','cap','escort','scramble'].includes(kind)&&!(['fort','workshop'].includes(kind)&&major(c,current))&&
              !(kind==='road'&&geo?.cells.get(current)?.coastal))continue
            const cfg=loadout(q,kind,range,night)
            if(!cfg)continue
            let count=kind==='transfer'?Math.min(q.fuelled,q.qty):usable,extra=0
            if(strategicPhase&&s==='axis'){
              ;[count,extra]=maltaStrength(c,q,count)
            }
            if(!strategicPhase&&!probe){
              if(kind!=='transfer')for(let i=kind==='mine'?6:1;i<count;i++){
                if(!sizes.has(i)&&(!cargoMission(kind)||q.base!==current&&shipment(c,q,cfg,i,kind)))sizes.add(i)
              }
              if(a.flightSize){
                if(kind==='transfer'||count<a.flightSize)continue
                count=a.flightSize
              }
            }
            const cargo=cargoMission(kind)?shipment(c,q,cfg,count,kind):0
            if(cargoMission(kind)&&(!cargo||q.base===current))continue
            if(!count||kind==='mine'&&count<6||kind==='transfer'&&count!==q.qty)continue
            if(probe)return true
            const priority=n>=3||night?0:kind==='strafe-armor'?9:kind==='pin'||kind==='torpedo'?8:
              ['fort','fleet'].includes(kind)?7:kind==='strafe-infantry'||kind==='base'?7:
              kind==='dump'?6:kind==='escort'?5:kind==='cap'?4:kind==='recon'?2:0
            const id=q.id+'.'+kind+(night?'.night':'.day')+'.'+current+(a.flightSize?'.'+count:'')
            const strafe=!strategicPhase&&!night&&cfg.missions.strafe_or_bomb&&combinedTarget(kind)&&
              (kind!=='pin'||tags.has('infantry'))&&!major(c,current)?combinedTarget(kind):null
            for(const secondary of strafe?[null,strafe]:[null]){
              add(secondary?id+'.dual':id,titles[kind]+(secondary?' + strafe':'')+(night?' · night':'')+' · '+(count+extra)+'× '+label(q),
                q.id+' · '+q.base+' → '+(c.air.cw.bases[current]?.name||current)+' · '+range+' hexes'+(cargo?' · '+cargo+' '+kind.split('-')[1]:bomb(kind)?' · '+((kind==='torpedo'?cfg.torpedo:cfg.bombload||cfg.torpedo)*(count+extra))+(kind==='torpedo'?' torpedo pts':' bomb pts'):' · TacAir '+cfg.tacair),
                current,priority,()=>{
                  if(cargo)SandLogistics.consume(c,q.base,kind.split('-')[1],cargo)
                  a.orders.push({id:q.id,mission:kind,h:current,count,extra,night,cargo,...(a.via?{via:a.via}:{}),
                    ...(secondary?{strafe:secondary}:{})})
                  a.via=null
                  if(strategicPhase)q.strategic=c.turn
                  else q.tactical=c.turn
                  q.flying+=count
                  a.flightSize=0
                  if(!a.visited)a.visited=[]
                  a.visited.push(current)
                  a.target=null
                  log(c,names[s]+' · sealed air assignment '+a.orders.length)
                })
              out.at(-1).section=strategicPhase?c.air.cw.bases[current].name||Malta:bomb(kind)?'Bombing':kind.startsWith('strafe')?'Strafing':
                cargoMission(kind)||kind==='transfer'?'Transport':kind==='recon'?'Reconnaissance':'Fighters'
            }
          }
        }
      }
      return false
    }
  }
  const directOrFar=(h,b)=>battlefield(h)?direct(h,b):100
  function act(c,id){
    const choice=listOrders(c).find(o=>o.id===id)
    if(!choice)throw Error('Unavailable air order (§37–41)')
    choice.run()
  }
  function options(c){return listOrders(c).map(({run,...o})=>o)}

  function resolve(c){
    const assigned=new Map(),worksHit=new Set()
    const planned=sides.flatMap(s=>c.air[s].orders.map(o=>{
      const q=findSquad(c,s,o.id),cfg=loadout(q,o.mission,routed(q.base,o.h,o.via),o.night)
      const start=assigned.get(q)||0
      assigned.set(q,start+o.count)
      const crew=q.pilots.slice(start,start+o.count)
      return {...o,q,cfg,side:s,real:o.count,count:o.count+o.extra,lost:[],crew,pilots:crew.slice()}
    }))
    for(const night of [false,true]){
      const flights=planned.filter(f=>f.night===night)
      if(!night)interceptRoutes(c,flights)
      for(const h of new Set(flights.map(f=>f.h))){
        const local=flights.filter(f=>f.h===h)
        const active=local.filter(f=>{
          if(f.mission==='scramble'){
            const range=distance(f.q.base,h),tab=chart('40.4')
            const ok=die(c)+(night?2:0)<=tab.scramble[column(tab.distance_hexes,range)]
            log(c,h+' · '+f.id+' scramble '+(ok?'succeeds':'fails')+' (§40.4)')
            if(!ok)return false
          }
          if(night&&f.mission==='cap'){
            const trained=/night/.test(f.cfg.missions.cap_or_strafe)
            if(die(c)>(trained?3:1))return false
          }
          return true
        })
        wave(c,active)
        for(const s of sides)reactionFlak(c,active,h,s,night)
        const missions=active.concat(active.filter(f=>f.strafe).map(f=>({...f,mission:f.strafe})))
        for(const s of sides)strike(c,missions,s,h,night,worksHit)
        for(const f of active)if(f.personnel)disembark(c,f)
      }
    }
    const landed=new Map()
    for(const f of planned){
      const {q,side:s,real}=f,a=c.air[s],hits=Math.ceil(real*f.lost.length/f.count)
      q.flying-=real
      if(f.recalled&&f.cargo){
        const returned=Math.floor(f.cargo*f.recalled/f.count),good=f.mission.split('-')[1]
        if(returned)SandLogistics.deposit({...c,side:s},q.base,{[good]:returned})
      }
      if(f.mission==='transfer'&&!f.recalled)q.base=f.h
      const b=station(a,q),seen=landed.get(b)||new Set(),survived=real-hits
      const divert=survived>0&&!seen.has(q.id)&&(maltese(q.base)?
        sum(a.squadrons,x=>seen.has(x.id)?x.qty:0)+survived>b.capacity*18:seen.size>=b.capacity)
      if(!divert&&survived){seen.add(q.id);landed.set(b,seen)}
      expend(q,f.cfg,divert?hits:real,hits,bomb(f.mission))
      for(let i=0;i<hits;i++){
        const iCrew=f.crew.indexOf(f.lost[i])
        if(iCrew>=0)f.crew.splice(iCrew,1)
        casualty(c,a,q,f.lost[i])
      }
      if(divert){
        const dest=alternate(c,a,q,f.h,f.cfg.range)
        if(dest){
          const unit=relocate(a,q,dest.h,survived,f.crew,f.cfg)
          const field=station(a,unit),used=landed.get(field)||new Set()
          used.add(unit.id);landed.set(field,used)
          log(c,q.id+' · '+survived+' diverted to '+dest.h+' (§37.23)')
        }else crash(c,a,q,f,survived)
      }
      a.sorties+=real
      log(c,names[s]+' · '+q.id+' '+titles[f.mission]+' '+f.h+' · '+real+' flown, '+hits+' down')
    }
    for(const s of sides){const a=c.air[s];a.orders=[];a.target=null;a.visited=[]}
  }
  function refit(c,a,strategicOnly){
    if(stamp(c)===c.air.start)return
    let restored=0,pending=0
    const byBase=new Map()
    for(const q of a.squadrons){
      if(!q.qty||strategicOnly!==(q.strategic===c.turn))continue
      const h=q.base,b=station(a,q),used=byBase.get(b)||0
      if(!open(b)||used>=b.capacity||a.construction?.some(j=>j.crew&&j.builder===q.id))continue
      byBase.set(b,used+(maltese(h)?q.qty/18:1))
      if(q.service!==stamp(c)){
        // 35.14. A squadron may fly fitted aircraft even if its crews have no supplies for repairs.
        if(!spend(c,a.side,h,{stores:q.served===c.turn?0:1,fuel:1,water:1})){
          pending+=q.qty-Math.min(q.ready,q.fuelled,q.armed)
          continue
        }
        q.served=c.turn;q.service=stamp(c)
      }
      const before=aircraftReady(q,c)
      if(q.ready<q.qty){
        if(!spend(c,a.side,h,{stores:1})){pending+=q.qty-q.ready;continue}
        const num=die(c)+(q.nation==='it'?2:q.nation==='de'?1:0)
        const pc=chart('38.37').by_squadron.percent
        const pct=pc[Object.keys(pc).find(k=>column([k],num)===0)]
        q.ready+=Math.ceil((q.qty-q.ready)*pct/100)
      }
      while(q.fuelled<q.qty){
        const fuel=q.fuelDebt[0]||configurations(q)[0].fuel
        if(!spend(c,a.side,h,{fuel}))break
        q.fuelled++
        q.fuelDebt.shift()
      }
      q.fuelDebt.length=Math.min(q.fuelDebt.length,q.qty-q.fuelled)
      q.armDebt=Math.min(q.armDebt,q.qty-q.armed)
      if(q.armed<q.qty){
        const bombs=Math.min(q.armDebt,Math.max(0,stock(c,a.side,h,'ammo')-1))
        const armed=q.qty-q.armed-q.armDebt+bombs
        if(armed&&spend(c,a.side,h,{ammo:1+bombs})){q.armed+=armed;q.armDebt-=bombs}
      }
      restored+=Math.max(0,aircraftReady(q,c)-before)
      pending+=q.qty-Math.min(q.ready,q.fuelled,q.armed)
    }
    if(restored||pending)log(c,names[a.side]+' maintenance · '+restored+' returned to readiness, '+pending+' pending (§38)')
  }
  function reinforce(c,a){
    if(a.lastArrival>=c.turn)return
    a.lastArrival=c.turn
    const cw=a.side==='cw'
    if(c.turn===35)base(a,cw?'Ethiopia':'Crete',999)
    const schedule=chart(cw?'34.86':'34.87').arrivals.find(row=>row.turns[0]<=c.turn&&row.turns[1]>=c.turn)
    if(cw&&islandFields(a).length){
      const month=monthOf(c.turn)
      const total=sum(chart('34.86').arrivals.filter(x=>monthOf(x.turns[0])===month),row=>sum(Object.values(row.planes||{})))
      a.intake={month,stage:stamp(c),quota:Math.floor(total/10),sent:a.intake?.month===month?a.intake.sent:0,planes:{}}
    }
    let added=0,withdrawn=0
    for(const w of a.waiting.splice(0))addAircraft(c,a,w.nation,w.name,w.qty,0,null,true)
    if(schedule){
      const [from,to]=schedule.turns,weeks=1+to-from
      if(c.turn===from)for(const req of schedule.withdraw_squadrons||[]){
        const candidates=a.squadrons.filter(q=>q.qty&&(maltese(q.base)||q.base.startsWith('E'))&&
          (req.type==='combat air patrol'?fighter(q):configurations(q).some(x=>req.type==='bombing'?x.bombload:x.missions.reconnaissance)))
        const prefer=q=>req.condition?.includes('Beaufighter')?+(label(q).includes('Beaufighter')&&q.qty>=12):
          req.condition?.includes('bomb')?+configurations(q).some(x=>x.bombload>=9):0
        for(const q of candidates.sort((x,y)=>prefer(y)-prefer(x)||x.qty-y.qty).slice(0,req.number)){
          withdrawn+=q.qty;q.qty=q.armed=q.fuelled=q.ready=0;q.pilots=[]
          a.queue=a.queue.filter(x=>x.id!==q.id)
        }
      }
      for(const [key,nat] of [['planes','cw'],['italian','it'],['german','de']]){
        for(const [name,n] of Object.entries(schedule[key]||{})){
          const amount=Math.floor(n/weeks)+Number(c.turn-from<n%weeks)
          if(amount){addAircraft(c,a,nat,name,amount,0,null,true);added+=amount}
        }
      }
    }
    if(c.turn>=7&&c.turn<=106&&(c.turn-3)%4===0){
      rollPilots(c,a,cw?'cw':'it')
      if(!cw&&c.turn>=23)rollPilots(c,a,'de')
    }
    if(!cw&&c.turn===29)pilots(a,'de',{6:1})
    if(added||withdrawn)log(c,names[a.side]+' · '+added+' aircraft arrived, '+withdrawn+' withdrawn (§34.8)')
  }
  // A detachment must keep its own aircraft, pilots and servicing bill. No
  // fuel, ammunition or pilot can remain with both halves of a squadron.
  function relocate(a,q,h,n,crew,cfg){
    if(!n)return
    let group=q
    if(n!==q.qty){
      q.qty-=n
      for(const k of ['ready','fuelled','armed'])q[k]=Math.max(0,q[k]-n)
      for(const pilot of crew){
        const i=q.pilots.indexOf(pilot)
        if(i>=0)q.pilots.splice(i,1)
      }
      group={...q,id:(a.side==='axis'?'A':'C')+(++a.serial),qty:n,ready:n,fuelled:n,armed:n,
        pilots:crew.slice(),flying:0,fuelDebt:[],armDebt:0}
      a.squadrons.push(group)
    }
    group.base=h
    expend(group,cfg,n,0,false)
    return group
  }
  function alternate(c,a,q,from,maxRange=Infinity){
    const fields=[]
    for(const b of Object.values(a.bases)){
      const h=b.hex
      if(!battlefield(h)&&!(maltese(h)&&maltese(q.base))||h===q.base||storm(c,h))continue
      const range=distance(from,h)
      if(range>maxRange||!transferRoom(a,q,h)||threat(c,a.side,h))continue
      const cfg=loadout(q,'transfer',range,false)
      if(cfg&&Number.isFinite(range))fields.push({h,range,cfg})
    }
    return fields.sort((x,y)=>x.range-y.range)[0]
  }
  function crash(c,a,q,f,count){
    expend(q,f.cfg,count,count,false)
    q.qty-=count
    let returned=0
    for(let i=0;i<count;i++){
      const pilot=f.crew[i]||0
      if(pilot){
        const idx=q.pilots.indexOf(pilot)
        if(idx>=0)q.pilots.splice(idx,1)
      }
      if(die(c)<=3){
        returned++
        a.queue.push({id:q.id,plane:true,pilot,crash:true,due:stamp(c)+1})
      }else{
        a.losses++
        if(pilot&&die(c)<=2)a.queue.push({id:q.id,plane:false,pilot,due:stamp(c)+3})
      }
    }
    log(c,q.id+' · '+count+' crash-landed, '+returned+' recoverable (§37.23)')
  }
  function occupy(c,a,h){
    const b=a.bases[h]
    if(!sites(b).some(x=>x.capacity))return
    let lost=0
    for(const q of a.squadrons)if(q.base===h){
      lost+=q.qty+a.queue.filter(x=>x.id===q.id&&x.plane).length
      a.queue=a.queue.filter(x=>x.id!==q.id)
      q.ready=q.fuelled=q.qty=q.armed=0;q.pilots=[];q.fuelDebt=[];q.armDebt=0
    }
    a.losses+=lost
    for(const site of sites(b))site.capacity=0
    log(c,h+' · overrun · '+lost+' '+names[a.side]+' aircraft lost (§35.27)')
  }
  function emergency(c,previousView){
    if(!c.air||!previousView?.pieces)return
    const moving=pieces(c).filter(p=>land(p)&&land(p)!==previousView.pieces[p.id]?.location?.hex)
    for(const side of sides){
      const a=c.air[side],enemy=other(side),moves=moving.filter(p=>p.side===enemy)
      if(!moves.length)continue
      for(const b of Object.values(a.bases)){
        const h=b.hex
        if(!sites(b).some(open)||!battlefield(h))continue
        // A lone SAS party can sabotage grounded aircraft and move on.
        // Holding the facility until the next air phase still overruns it.
        if(moves.some(p=>land(p)===h)){
          if(at(c,enemy,h).some(p=>p.id!=='unit:cw:sas'))occupy(c,a,h)
          continue
        }
        if(!moves.some(p=>direct(land(p),h)===1)||storm(c,h)||threat({...c,view:previousView},side,h))continue
        for(const q of a.squadrons.filter(x=>x.base===h&&x.qty&&!x.flying)){
          const attempts=Math.min(q.ready,q.fuelled)
          if(!attempts)continue
          const dest=alternate(c,a,q,h)
          if(!dest){log(c,h+' · '+q.id+' has no safe alternate in range');continue}
          const crew=[]
          let n=0
          for(let i=0;i<attempts;i++)if(die(c)<=(fighter(q)?3:2)){
            n++
            if(q.pilots[i])crew.push(q.pilots[i])
          }
          relocate(a,q,dest.h,n,crew,dest.cfg)
          a.sorties+=n
          log(c,h+' · '+names[side]+' '+q.id+' · '+n+'/'+attempts+' escaped to '+dest.h+' (§37.33)')
        }
      }
    }
  }
  function begin(c){
    const a=c.air[c.side]
    delete a.pilotMenu;delete a.abortMenu
    a.target=null;a.grid=null;a.via=null;a.flightSize=0;a.visited=[]
    if(a.training&&['air','strategic-air'].includes(c.phase)){
      for(const t of a.training)if(t.due<=stamp(c)){
        const q=findSquad(c,a.side,t.to)
        q.pilots.push(t.rating)
        q.pilots.sort((a,b)=>b-a)
        log(c,names[c.side]+' · '+q.id+' receives pilot +'+t.rating+' (§40.1)')
      }
      a.training=a.training.filter(t=>t.due>stamp(c))
    }
    if(c.phase==='strategic-air'){
      enforceBases(c,a)
      if(c.side==='axis'&&c.air.cw.bases[Malta]&&!c.air.axis.orders.length)openIsland(c.air.cw)
      a.commitment=null;return
    }
    if(c.phase!=='air')return
    reinforce(c,a)
    enforceBases(c,a)
    for(const x of a.queue.filter(x=>x.due<=stamp(c))){
      const q=findSquad(c,c.side,x.id)
      if(x.plane&&(x.crash||spend(c,c.side,q.base,{fuel:1,stores:1}))){q.qty++;if(configurations(q).some(x=>x.bombload))q.armDebt++}
      else if(x.plane)a.losses++
      if(x.pilot)q.pilots.push(x.pilot)
    }
    a.queue=a.queue.filter(x=>x.due>stamp(c))
    for(const q of a.squadrons)if(q.qty&&battlefield(q.base)){
      if(at(c,other(c.side),q.base).length)occupy(c,a,q.base)
      else if(c.view.weather?.sandstorm?.sheets?.includes(q.base[0]))q.ready-=Math.ceil(q.ready/5)
    }
  }
  function finish(c){
    const a=c.air[c.side]
    delete a.pilotMenu;delete a.abortMenu
    a.target=null;a.grid=null;a.via=null;a.flightSize=0
    if(c.phase==='maintenance'){
      refit(c,a,true)
      if(c.side==='cw'&&!(c.group===1&&c.turn<3)&&!(c.group===2&&c.turn<27)){
        for(const b of islandFields(a))if(b.capacity<b.maximum){
          const before=b.capacity
          b.capacity=Math.min(b.maximum,b.capacity+chart('44.5').levels_built_or_repaired[die(c)-1])
          if(b.capacity>before)log(c,(b.name||Malta)+' · air capacity '+before+' → '+b.capacity+' (§44.13)')
        }
      }
      return
    }
    if(c.phase==='air'&&c.side==='axis'){
      const plan=suez(c,a)
      if(plan)a.suez={month:plan.month,used:plan.previous+Number(plan.block)}
    }
    if(c.lastSide){
      resolve(c)
      if(c.phase==='air')for(const side of sides)refit(c,c.air[side],false)
    }
  }
  function summary(c){
    const a=c.air[c.side],q=a.squadrons.filter(q=>q.qty)
    const lines=[sum(q,x=>ready(c,x))+' ready · '+sum(q,x=>x.qty)+' aircraft · '+q.length+' squadrons',
      a.sorties+' sorties · '+a.losses+' lost · '+sum(q,x=>x.pilots.length)+' rated pilots']
    if(a.training?.length)lines.push(a.training.length+' pilots transferring · '+a.training.slice(0,3).map(t=>
      '+'+t.rating+' to '+t.to+' · '+(t.due>stamp(c)?(t.due-stamp(c))+' stages':'next phase')).join(', '))
    if(a.waiting.length)lines.push(sum(a.waiting,w=>w.qty)+' awaiting a free airfield slot')
    if(c.phase==='air'&&c.side==='axis'){
      const plan=suez(c,a)
      if(plan)lines.push('Crete · '+(plan.block?'Suez duty':'bombing open')+' · '+plan.required+' Suez stages left')
    }
    if(a.via)lines.push('Next flight via '+a.via)
    if(a.grid)lines.push('Select a sector · '+a.grid)
    if(a.target)lines.push('Flight to '+a.target+' · '+(a.flightSize?a.flightSize+' planes':'all ready')+' · filter by Flight size to change')
    if(a.orders.length)lines.push(a.orders.length+' sealed · '+a.orders.slice(-3).map(o=>o.id+' '+titles[o.mission]+' '+o.h+(o.abort?' · recall '+(o.abort.count+o.extra)+(o.abort.condition==='contact'?' on CAP':''):'')).join(', '))
    if(a.intake?.stage===stamp(c)&&a.intake.sent<a.intake.quota)
      lines.push('Malta · up to '+(a.intake.quota-a.intake.sent)+' new arrivals may be assigned this month')
    if(c.side==='cw'&&islandFields(a).length&&c.phase==='strategic-air')
      lines.push('Malta · levels/AA · '+islandFields(a).map(b=>(b.name||Malta)+' '+b.capacity+'/'+(b.aa||0)).join(' · '))
    if(a.commitment&&c.phase==='strategic-air')lines.push('Malta · '+(a.commitment.row?a.commitment.row[0]+'% + '+a.commitment.row[1]+'% extra':'no raid this turn'))
    const stations=new Map()
    for(const x of q)stations.set(x.base,(stations.get(x.base)||0)+ready(c,x))
    lines.push('Ready by field · '+[...stations.entries()].sort((x,y)=>y[1]-x[1]).slice(0,6).map(([h,n])=>h+' '+n).join(' · '))
    return lines
  }
  function validate(x){
    const check=n=>Number.isSafeInteger(n)&&n>=0
    if(x?.worksHit&&(!check(x.worksHit.stage)||!Array.isArray(x.worksHit.hexes)||!x.worksHit.hexes.every(battlefield)))
      throw Error('Invalid fortification damage')
    if(!x||!check(x.start)||x.start<1||x.start>333)throw Error('Invalid air calendar')
    for(const s of sides){
      const a=x[s]
      if(!a||a.side!==s||!a.bases||!Array.isArray(a.squadrons)||!Array.isArray(a.orders)||!Array.isArray(a.queue))throw Error('Invalid air record')
      if(![a.sorties,a.losses,a.serial,a.lastArrival].every(check)||!Array.isArray(a.deliveries)||!Array.isArray(a.waiting)||
        !Array.isArray(a.levels)||a.levels.length!==4||!a.levels.every(check))throw Error('Invalid air accounting')
      for(const [h,root] of Object.entries(a.bases))for(const b of sites(root))if(b.hex!==h||!check(b.capacity)||!check(b.maximum)||b.capacity>b.maximum||
        b.offmap===battlefield(h)||typeof b.water!=='boolean')throw Error('Invalid airfield')
      if(s==='cw'&&a.bases.M0802&&(!check(a.aa)||a.aa>48||islandFields(a).some(b=>!check(b.aa))||
          sum(islandFields(a),b=>b.aa)!==a.aa))throw Error('Invalid Malta air defence')
      const ids=new Set()
      for(const q of a.squadrons){
        if(ids.has(q.id)||!new RegExp('^'+(s==='cw'?'C':'A')+'[1-9][0-9]*$').test(q.id)||!check(q.model)||!plane(q)||
          !Object.hasOwn(a.bases,q.base)||!check(q.qty)||q.qty>24||!Array.isArray(q.pilots)||!q.pilots.every(n=>[1,2,3,4,6].includes(n))||
          !(s==='cw'?q.nation==='cw':['de','it'].includes(q.nation))||!Array.isArray(q.fuelDebt)||!q.fuelDebt.every(n=>check(n)&&n>0)||
          !check(q.armDebt)||!check(q.strategic)||!check(q.tactical)||
          [q.ready,q.flying,q.fuelled,q.armed].some(n=>!check(n)||n>q.qty))throw Error('Invalid squadron '+q.id)
        ids.add(q.id)
      }
      const crewLink=t=>{
        const from=a.squadrons.find(q=>q.id===t?.from),to=a.squadrons.find(q=>q.id===t?.to)
        return from&&to&&from!==to&&from.nation===to.nation&&fighter(from)&&fighter(to)&&[1,2,3,4,6].includes(t.rating)
      }
      if(a.training!=null&&(!Array.isArray(a.training)||!a.training.every(t=>crewLink(t)&&check(t.due))))
        throw Error('Invalid pilot posting')
      if(a.abortMenu!=null&&(!check(a.abortMenu)||!a.orders[a.abortMenu]||!mayRecall(a.orders[a.abortMenu])||a.pilotMenu))
        throw Error('Invalid recall selection')
      if(a.pilotMenu!=null){
        const m=a.pilotMenu,q=a.squadrons.find(x=>x.id===m.from)
        if(typeof m!=='object'||Array.isArray(m)||a.orders.length||a.grid||a.target||m.from!=null&&
          (!q||!fighter(q)||!q.pilots.includes(m.rating)))throw Error('Invalid pilot selection')
      }
      if(a.via&&!battlefield(a.via)||a.grid&&!/^[A-E](?:[0-9]{2})?$/.test(a.grid))throw Error('Invalid route')
      if(a.flightSize!=null&&(!check(a.flightSize)||a.flightSize>18||a.flightSize&&!a.target))throw Error('Invalid flight size')
      if(a.construction!=null){
        const reserved=new Set()
        if(!Array.isArray(a.construction))throw Error('Invalid construction ledger')
        for(const j of a.construction){
          if(typeof j.builder!=='string'||reserved.has(j.builder)||!battlefield(j.hex)||!check(j.checked)||
             typeof j.crew!=='boolean'||j.crew&&!ids.has(j.builder)||!Object.hasOwn(airProjects,j.type)||
             !check(j.left)||!j.left||j.left>airProjects[j.type][5])throw Error('Invalid air construction')
          reserved.add(j.builder)
        }
      }
      if(a.aaMonth!=null&&!check(a.aaMonth))throw Error('Invalid AA assignment')
      if(a.intake&&(![a.intake.month,a.intake.stage,a.intake.quota,a.intake.sent].every(check)||
        a.intake.sent>a.intake.quota||!Object.entries(a.intake.planes).every(([id,n])=>ids.has(id)&&check(n))))
        throw Error('Invalid Malta reinforcement')
      if(a.suez&&(!check(a.suez.month)||!check(a.suez.used)||a.suez.used>4))throw Error('Invalid Crete calendar')
      if(a.lastDrop&&!Object.values(a.lastDrop).every(check))throw Error('Invalid airborne calendar')
      const assigned=new Map(),scrambled=new Set(),passengers=new Set()
      for(const o of a.orders){
        const q=a.squadrons.find(unit=>unit.id===o.id)
        if(!q||!Object.hasOwn(titles,o.mission)||!check(o.count)||!o.count||o.count>q.flying||
          !check(o.extra)||o.extra>3*q.qty||!check(o.cargo)||typeof o.night!=='boolean'||
          (o.night&&!['port','cap','escort','scramble','fort','workshop','road'].includes(o.mission))||
          o.via&&!battlefield(o.via)||typeof o.h!=='string'||!Number.isFinite(routed(q.base,o.h,o.via))||cargoMission(o.mission)!==(o.cargo>0)||
          (o.mission==='transfer'&&(!Object.hasOwn(a.bases,o.h)||o.count!==q.qty))||
          !loadout(q,o.mission,routed(q.base,o.h,o.via),o.night))throw Error('Invalid flight')
        if(o.abort!=null&&(!mayRecall(o)||!['now','contact'].includes(o.abort.condition)||!check(o.abort.count)||
          !o.abort.count||o.abort.count>o.count||wholeFlight(o)&&o.abort.count!==o.count))throw Error('Invalid recall order')
        if(o.strafe&&(o.night||o.strafe!==combinedTarget(o.mission)||
            !loadout(q,o.mission,routed(q.base,o.h,o.via),false).missions.strafe_or_bomb))throw Error('Invalid combined strike')
        if(carriesTroops(o.mission)!==!!o.personnel||o.personnel&&
          (typeof o.personnel!=='string'||passengers.has(o.personnel)||!battlefield(o.h)||o.night||o.extra))
          throw Error('Invalid personnel flight')
        if(o.personnel)passengers.add(o.personnel)
        if(o.mission==='scramble'){
          if(scrambled.has(o.id))throw Error('Second scramble order')
          scrambled.add(o.id)
        }
        const n=(assigned.get(o.id)||0)+o.count
        if(n>q.fuelled||o.mission!=='transfer'&&n>Math.min(q.armed,q.ready,limits(q,Math.max(q.tactical,q.strategic,1)).ready))
          throw Error('Unavailable flight strength')
        assigned.set(o.id,n)
      }
      if(a.squadrons.some(q=>q.flying!==(assigned.get(q.id)||0)))throw Error('Missing flight')
      for(const x of a.queue)if(!ids.has(x.id)||typeof x.plane!=='boolean'||x.crash!=null&&typeof x.crash!=='boolean'||!check(x.due)||![0,1,2,3,4,6].includes(x.pilot))
        throw Error('Invalid recovery record')
      for(const x of a.deliveries)if(!battlefield(x.h)||!['stores','fuel','ammo','water'].includes(x.good)||!check(x.amount))
        throw Error('Invalid air cargo')
      for(const x of a.waiting)if(!check(x.qty)||!Number.isInteger(modelId(x.name)))throw Error('Invalid arrivals')
    }
    return true
  }
  globalThis.SandAir={create,raidTargets,raidDamage,artillery,targets:facilityTargets,builders,completeWorks,begin,deliver,emergency,ready,options,act,finish,summary,validate,convoyPlanes,flyConvoy,flak,intercept}
})()

