// Campaign production, §20 and §64.74. Orders and training are shared by
// the browser and the CLI. The native engine applies TOE and CP changes.
(() => {
  'use strict'
  const campaigns=['campaign-game','short-campaign-game','desert-fox-campaign']
  const supported=c=>campaigns.includes(c.scenario)
  const tab=id=>SimData.tables_01.tables.find(x=>x.id===id)
  const short=()=>SimData.scenarios.groups.find(g=>g.group===5).short_campaign_adjustments
  const sum=(xs,fn=x=>x)=>xs.reduce((s,x)=>s+fn(x),0)
  const unique=xs=>[...new Set(xs)]
  const values=Object.values,entries=Object.entries,keys=Object.keys
  const integer=n=>Number.isSafeInteger(n)&&n>=0
  const check=(v,m)=>{if(!v)throw Error('Replacement production · '+m)}
  const step=c=>(c.turn-1)*3+c.stage
  const month=t=>Math.floor((t+1)/4)
  const course=i=>tab('17.6').rows[i][1]
  const truckTypes=['light','medium','heavy']
  const army=c=>c.production[c.side]
  const room=(c,p)=>c.view.replacement_room?.[p.id]||0
  // §§19.8, 19.9. The native engine names the units which may take
  // anti-tank guns beyond their own points, and how many.
  const gunRoom=(c,p)=>c.view.gun_room?.[p?.id]
  const active=(c,p)=>p?.side===c.side&&['combat','hq'].includes(p.kind)&&p.location?.hex&&
    (p.toe>0||p.kind==='combat'&&p.toe===0&&(c.view.replacement_room?.[p.id]??army(c).targets?.[p.id])>0||!!gunRoom(c,p))
  const own=c=>values(c.view.pieces).filter(p=>active(c,p))
  const at=p=>p.location?.hex
  const emit=(c,m)=>c.emit?.(m)
  const city=name=>SimData.locations.rows.find(x=>x[0]===name)[1]
  const rear=()=>[...city('Cairo'),...city('Alexandria')]
  const open=(c,h)=>!values(c.view.pieces).some(p=>p.side!==c.side&&p.kind==='combat'&&p.toe>0&&at(p)===h)
  // Row order of the supplied equipment charts, indexed into weapons.json.
  // -1 and -2 represent unlisted personnel and reconnaissance points.
  const models={
    de:[-1,-2,79,80,61,62,67,66,68,71,72,64,75,73,76,78,54,55,56,57,58,59,60],
    it:[-1,-2,48,50,52,47,37,40,38,41,42,39,43,44,45,46,32,33,35,36],
    cw:[-2,30,31,16,17,18,24,26,27,29,28,8,0,1,2,4,5,6,9,12,11,7,10,3]
  }
  const reductions={0:'Armored Car/Armored Recce',1:'Light AA',3:'25-pdr',7:'2-pdr AT',11:'Mk VI Light',12:'A9',13:'A10',14:'A13',18:'Matilda'}
  const nativeNames={29:'SP 6-pounder',32:'CV 33(L3/35)',36:'M14/41',39:'75/18 Gun',46:'155mm Rimhailo(Fr.)',
    57:'Pz III J(Special)',61:'7.5 cm(IG18) Light Infantry Gun',62:'10.5cm(K18) Medium Gun',
    67:'15cm(sFH18) Medium Field Howitzer',68:'15cm(K18) Gun',72:'21cm (mrs18) Howitzer',79:'Light (20mm & 37mm Flak)'}
  // OA spelling is the weapon key in the native combat engine.
  const aliases={cw1:'Light AA',cw2:'Heavy AA',cw3:'25-pounder',cw5:'5.5" Gun-Howitzer',cw15:'Crusader I',
    cw16:'Crusader Mk II',cw18:'Matilda',cw19:'Valentine',cw20:'Stuart',cw21:'Grant',
    de2:'Light AA',de3:'Heavy AA',de4:'7.5cm Lt Gun',de5:'10.5cm Med Gun',de6:'15cm Med Field Howitzer',
    de7:'15cm Med Inf Gun',de8:'15cm Gun',de9:'17cm Gun',de10:'21cm How',de12:'5cm',
    de16:'PzII',de17:'PzIIIE',de18:'PzIIIH',de20:'PzIVD',de21:'PzIVE',
    it2:'Light AA',it3:'75/46 AA Gun',it5:'47/32',it11:'75/18 SP Gun',it14:'149mm Vichy French Gun',it16:'CV 33',it17:'L6/40'}
  let catalogue
  function items(){
    if(catalogue)return catalogue
    const rows={cwInf:{id:'cwInf',nation:'cw',side:'cw',name:'Infantry',kind:'infantry',train:course(0)}}
    const pool=tab('20.66')
    for(const [nation,list] of entries({de:pool.german,it:pool.italian,cw:tab('20.78').C_equipment})){
      check(list.length===models[nation].length,'Production table length changed.')
      list.forEach((x,i)=>{
        const id=nation+i,idx=models[nation][i],w=SimData.weapons.weapons[idx]
        const kind=idx===-1?'infantry':idx===-2?'recce':w.class==='tank'?'tank':'gun'
        const name=idx===-2?'Armoured recce':x.item
        const total=sum(x.periods,p=>integer(p.number)?p.number:0)
        let reduced=total
        if(nation==='cw'&&reductions[i])reduced=short().commonwealth_production_reduced_to[reductions[i]]
        if(nation==='it'&&x.periods[0].first_turn<=24)reduced=i===16?60:total-Math.ceil(x.periods[0].number/2)
        rows[id]={id,nation,side:nation==='cw'?'cw':'axis',name,total,reduced,periods:x.periods,kind,
          tons:x.tons||0,train:course(kind==='gun'?2:kind==='infantry'?0:1),
          weapon:aliases[id]||nativeNames[idx]||w?.name,stats:w,local:nation==='it'&&(i===14||i===15)}
      })
    }
    return catalogue=rows
  }
  const product=k=>Object.hasOwn(items(),k)?items()[k]:null
  const limit=(scenario,row)=>scenario==='campaign-game'?row.total:row.reduced
  const category=id=>product(id)?.kind
  const charged=(a,id)=>sum(values(a.orders[id]||{}))
  function allowance(s,r,t){
    const a=s[r.side],p=r.periods.find(p=>t>=p.first_turn&&t<=(p.last_turn||111))
    if(!p||t+(r.local?0:r.side==='axis'?2:4)>111||r.side==='axis'&&!r.local&&t>108)return 0
    let cap=limit(s.scenario,r)
    if(p.last_turn&&r.periods.length>1&&p!==r.periods.at(-1))cap=Math.min(cap,r.periods[0].number)
    const same=u=>p.max_per==='month'?month(u)===month(t):p.max_per==='two_weeks'?u===t||u===t-1:u===t
    const booked=sum(entries(a.orders[r.id]||{}),([u,v])=>same(+u)?v:0)
    return Math.max(0,Math.min(cap-charged(a,r.id),(p.max??cap)-booked))
  }
  function score(c){
    if(!supported(c)||!c.production)return 0
    return sum(values(items()).filter(r=>r.side===c.side&&r.total),r=>limit(c.scenario,r)-charged(army(c),r.id))
  }
  function create(c){
    const side=()=>({orders:{},incoming:[],stocks:[],stamps:{},serial:0,menu:null,need:{},lane:2,stage:1,hex:city('Cairo')[0],split:false})
    return {scenario:c.scenario,axis:side(),cw:side()}
  }
  function intake(c,id,n,hex,ready=step(c)+product(id).train,source=null){
    if(!n)return
    const a=army(c),recipient=source?.recipient||chooseRecipient(c,product(id),hex),fed=source?c.turn:0
    const drills=source?.drills||0
    const lot=a.stocks.find(x=>x.id===id&&x.hex===hex&&x.ready===ready&&x.recipient===recipient&&!!x.transit===!!source&&x.fed===fed&&(x.drills||0)===drills)
    if(lot)lot.n+=n
    else a.stocks.push({uid:++a.serial,id,n,hex,ready,recipient,transit:!!source,fed,drills})
  }
  function land(c,hex,cargo){
    for(const [id,n] of entries(cargo))if(n){
      intake(c,id,n,hex)
      emit(c,hex+' · '+n+' '+product(id).name+' begin training ('+product(id).train+' stages).')
    }
  }
  // Called by SandConvoys after its capacity roll, before the supply manifest.
  function reserve(c,plan){
    const a=c.production.axis,orders=[]
    let tons=plan.tons
    for(const order of a.incoming.filter(x=>x.due===plan.turn)){
      const r=product(order.id)
      const n=Math.min(order.n,Math.floor(tons/r.tons))
      if(n)orders.push({lane:order.lane,stage:order.stage,cargo:{[r.id]:n}})
      tons-=n*r.tons
      if(n<order.n)emit(c,'Insufficient lift for '+(order.n-n)+' '+r.name+' points.')
    }
    a.incoming=a.incoming.filter(x=>x.due!==plan.turn)
    return orders
  }
  function rollAutomatic(c){
    const a=army(c),t=c.turn
    if(t>107)return
    const {A_trucks:tr,B_infantry:inf}=tab('20.78')
    const row=t<=30?tr.turns_1_30:tr.turns_31_107
    const band=t<3?null:t<=30?inf.turns_3_30:t<=46?inf.turns_31_46:t<=102?inf.turns_47_102:inf.turns_103_107
    const draws=truckTypes.map((_,i)=>row[c.roll(6)-1][i])
    const infantry=band?band[c.roll(6)+c.roll(6)-2]:0
    a.roll={draws,infantry,due:t+tr.delay_turns}
    emit(c,'Turn '+a.roll.due+' · '+infantry+' infantry · '+draws.join('/')+' light, medium, heavy trucks.')
  }
  function distribute(c){
    const a=army(c),roll=a.roll
    if(!roll)return
    const list=a.incoming.filter(x=>x.due===roll.due&&!x.stage)
    a.incoming=a.incoming.filter(x=>!list.includes(x))
    if(roll.infantry)list.push({id:'cwInf',n:roll.infantry,hex:a.hex,due:roll.due})
    const share=tab('20.78').A_trucks.max_share_arriving_at_alexandria
    for(const [i,n] of roll.draws.entries()){
      const sent=a.split?Math.floor(n*share):0
      if(sent)list.push({id:truckTypes[i],n:sent,hex:city('Alexandria')[0],due:roll.due})
      if(n>sent)list.push({id:truckTypes[i],n:n-sent,hex:city('Cairo')[0],due:roll.due})
    }
    let next=0
    for(const order of list){
      const counts=[0,0,0]
      for(let i=0;i<order.n;i++)counts[next++%3]++
      counts.forEach((n,i)=>{if(n)a.incoming.push({...order,n,stage:i+1})})
    }
    delete a.roll
  }
  const once=(c,name)=>{
    const marks=army(c).stamps,k=step(c)
    if(marks[name]===k)return false
    marks[name]=k
    return true
  }
  function arrivals(c){
    scheduled(c)
    if(!c.production||!supported(c)||!once(c,'arrivals'))return
    const a=army(c)
    if(c.side==='cw'){
      const now=a.incoming.filter(x=>x.due===c.turn&&x.stage===c.stage)
      for(const x of now){
        if(!open(c,x.hex)){emit(c,x.hex+' held by the enemy · '+x.n+' arrivals lost.');continue}
        if(truckTypes.includes(x.id))SandLogistics.deposit(c,x.hex,{trucks:{[x.id]:x.n}})
        else intake(c,x.id,x.n,x.hex)
      }
      if(now.length)emit(c,'Commonwealth arrivals · '+now.map(x=>x.n+' '+(product(x.id)?.name||x.id+' trucks')+' at '+x.hex).join(' · '))
      a.incoming=a.incoming.filter(x=>!now.includes(x))
    }
  }
  // These track arrivals have no standalone land counters. Unlike pool
  // requests they do not consume production, lift, port capacity or VP.
  const tiger={cw11:4,cw15:13,cw18:27,cw14:3}
  function scheduled(c){
    if(!c.training||c.scenario==='the-last-chance')return
    const mark='arrivals_'+c.side
    if(c.training[mark]===step(c))return
    c.training[mark]=step(c)
    const row=SimData.reinforcements[c.side==='axis'?'axis':'commonwealth']
    const due=row.filter(t=>t.turn===c.turn&&t.stage===c.stage&&t.action!=='withdraw')
    for(const t of due)if(t.trucks){
      const h=c.side==='axis'?'Tripoli':city('Cairo').find(x=>open(c,x))
      if(!h){emit(c,'Cairo occupied · scheduled truck park unavailable.');continue}
      SandLogistics.deposit(c,h,{trucks:{...t.trucks}})
      emit(c,h+' · reinforcement track · '+truckTypes.map(k=>t.trucks[k]).join('/')+' light, medium, heavy trucks.')
    }
    if(c.side==='cw'&&c.production&&due.some(x=>x.units.some(u=>u.unit==='Tiger Convoy'))){
      const h=city('Alexandria').find(x=>open(c,x))
      if(!h){emit(c,'Alexandria occupied · Tiger convoy cannot unload.');return}
      const a=army(c)
      if(a.tiger)return
      a.tiger=true
      land(c,h,tiger)
      emit(c,'Tiger convoy · 47 tank points landed at Alexandria. Six stages of training.')
    }
  }
  function laneOptions(c){
    return SandConvoys.lanes(c,c.turn+2).filter(x=>{
      const p=c.convoys.ports.find(y=>y.hex===x.hex)
      return p.owner==='axis'&&p.max>p.blocked+p.mines+p.damage&&['Tripoli','Benghazi','Tobruk'].includes(p.name)
    })
  }
  function booking(c,add){
    const a=army(c),axis=c.side==='axis',due=c.turn+(axis?2:4)
    if(a.menu==='destination'){
      if(axis)for(const lane of laneOptions(c))for(const stage of [1,2,3]){
        add('port-'+lane.lane+'-'+stage,lane.port+' · stage '+stage,'Lane '+lane.lane+' · '+lane.origin,()=>{
          a.lane=lane.lane;a.stage=stage;a.menu=null
        },0,lane.hex)
      }else for(const h of rear().filter(h=>open(c,h)))add('city-'+h,(city('Cairo').includes(h)?'Cairo':'Alexandria')+' · '+h,
        'Infantry and new equipment orders',()=>{a.hex=h;a.menu=null},0,h)
      return
    }
    const canDeliver=a.roll?.infantry||values(items()).some(r=>r.side===c.side&&r.total&&!r.local&&allowance(c.production,r,c.turn)>0)
    if(canDeliver)add('destination',axis?'Change landing port':'Change training city',axis?'Lane '+a.lane+' · stage '+a.stage:a.hex,()=>{a.menu='destination'})
    if(!axis&&a.roll)add('trucks',a.split?'Route trucks to Cairo':'Split truck arrivals',a.split?'Cancel the Alexandria share.':'Up to a quarter of each type to Alexandria.',()=>{a.split=!a.split})
    // Recommendations use at most six points per turn, including manual
    // purchases. Keep half the minimum Axis lift free for general supplies.
    const budget=Math.max(0,6-sum(values(a.orders),rows=>rows[c.turn]||0))
    const estimate=axis?SandConvoys.forecast(c,due):null
    const free=axis?estimate.minimum/2-estimate.truckTons-
      sum(a.incoming.filter(x=>x.due===due),x=>x.n*product(x.id).tons):Infinity
    for(const r of values(items())){
      if(!r.total||r.side!==c.side)continue
      let max=allowance(c.production,r,c.turn)
      if(max<=0)continue
      let staff=budget
      const destination=r.local?'Tunisia':axis?'lane '+a.lane+' · stage '+a.stage:a.hex
      if(axis&&!r.local){
        const lane=laneOptions(c).find(x=>x.lane===a.lane)
        if(!lane)continue
        const p=c.convoys.ports.find(y=>y.hex===lane.hex)
        const capacity=Math.ceil(tab('55.3').rows[p.name][1]*(p.max-p.blocked-p.mines-p.damage)/p.max)*5
        const same=a.incoming.filter(x=>x.due===due&&x.stage===a.stage&&laneOptions(c).find(z=>z.lane===x.lane)?.port===p.name)
        max=Math.min(max,capacity-sum(same,x=>x.n))
        const truckSpace=p.name==='Tripoli'&&a.stage===1?Math.ceil(estimate.truckCount/2):0
        staff=Math.min(staff,max-truckSpace,Math.floor(free/r.tons))
      }
      const need=Math.min(max,(a.need[r.id]||0)-sum(a.incoming.filter(x=>x.id===r.id),x=>x.n))
      const ready=(due-1)*3+(axis?a.stage:3)+r.train
      const suggest=!r.local&&ready<=333&&(axis||open(c,a.hex))?Math.min(staff,need):0
      for(const n of unique([suggest,need,max,1]).filter(n=>n>0&&n<=max)){
        add('buy-'+r.id+'-'+n,n+' × '+(axis?r.nation==='de'?'German ':'Italian ':'')+r.name,
          (r.local?'Now':'Turn '+due)+' · '+destination+' · '+(axis&&!r.local?n*r.tons+' t · ':'')+n+' VP · '+(limit(c.scenario,r)-charged(a,r.id))+' left'+(n===suggest?' · requested for losses':''),()=>{
            const log=a.orders[r.id]??={}
            log[c.turn]=(log[c.turn]||0)+n
            if(r.local)intake(c,r.id,n,'Tunisia')
            else a.incoming.push(axis?{id:r.id,n,due,lane:a.lane,stage:a.stage}:{id:r.id,n,due,hex:a.hex})
            emit(c,n+' × '+r.name+' committed · '+destination+' · '+n+' fewer unused replacement VP.')
          },n===suggest?2:0)
      }
    }
  }
  const norm=s=>String(s).toLowerCase().replace(/\bcruisers?\b/g,'').replace(/[^a-z0-9]/g,'').replace(/s$/,'')
  const sameModel=(p,r)=>r.weapon&&p.weapons?.find(w=>[r.weapon,r.name].some(n=>norm(w.weapon)===norm(n)))
  const stats=p=>SimData.unit_types.unit_types.find(x=>
    x.nation===({it:'Italian',de:'German',cw:'Commonwealth'})[p.nation]&&x.id_code===p.id_code)
  const upgrade=(c,p)=>c.view.campaign_upgrades?.[p.id]||{}
  const isRecce=p=>/recce|reconnaissance|armou?red car/i.test(p.unit_type||'')
  const armoured=p=>isRecce(p)&&!['none','truck'].includes(p.vehicle)&&
    !(p.nation==='it'&&['xx','yy','zz','aaa'].includes(p.id_code))
  // Most airborne battalion counters name their commanders or regiments.
  // Their printed formation is identified by the parent HQ.
  const airborne=p=>p.nation==='it'?/folgore|18[67]th[- ]airborne/i.test([p.name,p.parent].join(' ')):
    p.nation==='de'&&/ramcke/i.test([p.name,p.parent].join(' '))
  const heavyWeapons=p=>/heavy (?:weapons|wpns?)/i.test(p.name)&&!airborne(p)
  const commando=p=>p?.nation==='cw'&&/commando|lay ?force|special air service|\bSAS\b/i.test([p.name,p.abbreviation].join(' '))
  const drilling=(c,x)=>x.id==='cwInf'&&commando(c.view.pieces[x.recipient])&&(x.drills||0)<course(3)
  function infantryTarget(c,p){
    if(!p.toe||c.turn<87||p.nation!=='cw'||commando(p)||!/^infantry/i.test(p.unit_type)||upgrade(c,p).infantry)return false
    const row=stats(p)
    return row?.close_assault_attack===1&&row.close_assault_defense===2
  }
  function infantryDivision(c,p){
    const seen=new Set()
    let id=p.attached_to||p.parent
    while(id&&!seen.has(id)){
      seen.add(id)
      const hq=c.view.pieces[id]
      const text=[id,hq?.name,hq?.abbreviation].join(' ')
      if(/18(?:th)?[ -]*(?:aus|australian)|18(?:th)?[ -]*(?:infantry[ -]*)?(?:bde|brigade).*aus/i.test(text))return true
      if(/div(?:ision)?\b/i.test(text))return !/armou?red|armd|ar[m]?[- ]div/i.test(text)
      id=hq?.attached_to||hq?.parent
    }
    return false
  }
  function recceTarget(c,p,r){
    if(!armoured(p)||p.nation!==r.nation||(upgrade(c,p).recce||0)>=p.toe+room(c,p))return false
    // The supplied German code gg is an engineer. ff is the actual zero-AT
    // reconnaissance unit in both the scenario roster and characteristics row.
    const eligible=p.nation==='cw'?r.id==='cw20'&&/^(hh|jj|kk|ll|mm|nn|pp|qq|rr|ss|tt)$/.test(p.id_code):
      p.nation==='de'?r.id==='de16'&&p.id_code==='ff':p.id_code==='ww'&&['it1','it17'].includes(r.id)
    if(!eligible||p.nation==='cw'&&infantryDivision(c,p))return false
    const row=stats(p)
    return !!row&&!row.anti_armor
  }
  function compatible(p,r){
    if(!p||!r||p.nation!==r.nation||!at(p))return false
    const u=p.unit_type||''
    if(r.kind==='infantry')return p.kind==='hq'||/infantry|engineer|motorcycle|camel/i.test(u)||isRecce(p)&&!armoured(p)
    if(r.kind==='recce')return armoured(p)
    if(r.kind==='gun'&&airborne(p)){
      if(p.kind==='hq')return r.id===(p.nation==='de'?'de13':'it5')
      if(p.nation==='it'&&/artillery/i.test(u))return r.id==='it13'||r.id==='it3'
      if(p.nation==='de'&&/infantry/i.test(u))return r.id==='de4'&&
        !p.weapons?.some(w=>w.points>0&&/7\.5.*gun/i.test(w.weapon))
    }
    if(p.kind==='hq')return false
    if(r.kind==='tank')return /^tank/i.test(u)
    if(r.stats.class==='anti-air')return /anti-air/i.test(u)&&
      (!/heavy/i.test(u)||/heavy/i.test(r.name))&&(!/light/i.test(u)||/light/i.test(r.name))
    if(r.stats.class==='anti-tank')return /anti-tank/i.test(u)
    return /artillery/i.test(u)
  }
  function conversion(c,p,r){
    const text=[p.name,p.unit_type,p.abbreviation].join(' ')
    if(r.kind==='recce')return p.vehicle==='armoured-car'||/armou?red car|\bAC\b/i.test(text)?2:1
    if(r.kind!=='infantry')return 1
    if(upgrade(c,p).infantry)return 1
    if(commando(p))return 3
    if(p.kind==='hq'||isRecce(p)||airborne(p)||/bersaglieri|machine.?gun|\bMG\b|motorcycle|camel/i.test(text)||
      (p.equivalent==='battalion'&&/engineer|pioneer/i.test(text)))return 2
    return 1
  }
  function augments(c,p,r){
    const g=gunRoom(c,p)
    return !!g&&r.kind==='gun'&&r.stats.class==='anti-tank'&&p.nation===r.nation&&(!g.weapon||g.weapon===matchingWeapon(p,r))
  }
  const fits=(c,p,r)=>augments(c,p,r)||compatible(p,r)||recceTarget(c,p,r)||r.kind==='gun'&&p.nation===r.nation&&heavyWeapons(p)
  function chooseRecipient(c,r,h){
    const a=army(c)
    let best=null,rating=-1
    for(const p of own(c))if(fits(c,p,r)){
      const priority=(room(c,p)||a.targets?.[p.id]?16:0)+(at(p)===h?4:0)+(sameModel(p,r)?8:0)+
        (r.kind==='infantry'&&p.kind==='hq'?0:2)+(compatible(p,r)?1:0)
      if(priority>rating){rating=priority;best=p.id}
    }
    return best
  }
  function matchingWeapon(p,r){
    if(!r.weapon)return
    return sameModel(p,r)?.weapon||r.weapon
  }
  const canIssue=(x,id,p,now,waive=false)=>x.id===id&&x.hex===at(p)&&x.recipient===p.id&&
    (x.ready<=now||waive&&!x.transit)&&(!commando(p)||id!=='cwInf'||x.drills===course(3))
  const stockAt=(a,id,p,now,waive=false)=>sum(a.stocks.filter(x=>canIssue(x,id,p,now,waive)),x=>x.n)
  function issue(a,id,p,n,now,waive=false){
    for(const x of a.stocks)if(canIssue(x,id,p,now,waive)){
      const take=Math.min(n,x.n)
      n-=take;x.n-=take
    }
    check(n===0,'Insufficient trained personnel.')
    a.stocks=a.stocks.filter(x=>x.n)
  }
  function earmarks(c,add){
    const a=army(c),now=step(c),units=own(c)
    for(const x of a.stocks){
      if(x.transit&&x.ready>now)continue
      const r=product(x.id),assigned=c.view.pieces[x.recipient]
      // Only recommend a transfer which can be absorbed here immediately.
      // Once the new recipient is in place, the actual rebuild takes priority.
      const useNow=p=>p&&at(p)===x.hex&&room(c,p)>0&&compatible(p,r)&&!heavyWeapons(p)&&!commando(p)&&
        x.ready<=now&&conversion(c,p,r)<=x.n
      const transfer=!commando(assigned)&&!useNow(assigned)&&units.find(useNow)
      if(!a.menu){
        if(units.some(p=>p.id!==x.recipient&&fits(c,p,r)))
          add('assign-'+x.uid,'Earmark '+x.n+' '+r.name+' · '+x.hex,
            (assigned?.abbreviation||assigned?.name||'Awaiting unit')+' · '+(drilling(c,x)?(x.drills||0)+'/12 commando stages':x.ready<=now?'trained':(x.ready-now)+' stages left'),()=>{
              a.menu=x.uid
            },transfer?2:0,x.hex)
        continue
      }
      if(x.uid!==a.menu)continue
      for(const p of units){
        if(p.id===x.recipient||!fits(c,p,r))continue
        const normal=compatible(p,r),upgradeOnly=!normal&&recceTarget(c,p,r)
        const guns=!normal&&augments(c,p,r)
        const wanted=guns?gunRoom(c,p).most:infantryTarget(c,p)&&x.id==='cwInf'?p.toe:upgradeOnly?1:Math.max(1,room(c,p))*conversion(c,p,r)
        for(const n of unique([Math.min(wanted,x.n),x.n,1])){
          add('assign-'+x.uid+'-'+p.id+'-'+n,n+' → '+(p.abbreviation||p.name),
            at(p)+' · '+(guns?'anti-tank guns, '+gunRoom(c,p).least+' to '+gunRoom(c,p).most+' points':upgradeOnly?'recce upgrade':room(c,p)+' TOE below strength')+(at(p)===x.hex?' · same hex':''),()=>{
              if(n===x.n){x.recipient=p.id;x.drills=0}
              else{x.n-=n;a.stocks.push({...x,n,uid:++a.serial,recipient:p.id,drills:0})}
              a.menu=null
              emit(c,n+' '+r.name+' points assigned to '+p.name+' at '+at(p)+'.')
            },transfer===p&&n===Math.min(wanted,x.n)?3:0,at(p))
        }
      }
    }
  }
  function replacements(c,add){
    const a=army(c),now=step(c)
    if(!a.stocks.length)return
    if(a.menu)return earmarks(c,add)
    for(const p of own(c)){
      const h=at(p),space=room(c,p)
      if(infantryTarget(c,p)&&stockAt(a,'cwInf',p,now,true)>=p.toe){
        add('upgrade-infantry-'+p.id,'Upgrade '+(p.abbreviation||p.name)+' · 2/2',
          h+' · '+p.toe+' infantry points · all TOE · no training required',()=>{
            c.effect({kind:'infantry-upgrade',piece:p.id,amount:p.toe})
            issue(a,'cwInf',p,p.toe,now,true)
            emit(c,p.name+' now fights at 2/2. Strength unchanged.')
          },0,h)
      }
      for(const id of unique(a.stocks.filter(x=>x.hex===h&&x.ready<=now&&x.recipient===p.id).map(x=>x.id))){
        const r=product(id)
        if(recceTarget(c,p,r))add('upgrade-recce-'+id+'-'+p.id,'Upgrade '+(p.abbreviation||p.name)+' · '+r.name,
          h+' · 1 point · anti-armour 1 · assault 3 · '+(space?'+1 TOE':'full strength'),()=>{
            c.effect({kind:'recce-upgrade',piece:p.id,amount:1})
            issue(a,id,p,1,now)
            emit(c,p.name+' received one upgraded recce point from '+r.name+'.')
          },0,h)
        if(augments(c,p,r)){
          const g=gunRoom(c,p),most=Math.min(g.most,stockAt(a,id,p,now))
          for(const n of unique([most,g.least]).filter(n=>n>=g.least&&n<=most))
            add('guns-'+id+'-'+p.id+'-'+n,'Add guns to '+(p.abbreviation||p.name)+' · +'+n,
              h+' · '+n+' '+r.name+' · '+Math.ceil(n/2)+' CP',()=>{
                c.effect({kind:'anti-tank-guns',piece:p.id,amount:n,weapon:matchingWeapon(p,r)})
                issue(a,id,p,n,now)
                emit(c,(p.abbreviation||p.name)+' received '+n+' points of '+r.name+'.')
              },0,h)
        }
        if(!space||!compatible(p,r))continue
        const cost=conversion(c,p,r),extra=r.kind==='infantry'&&heavyWeapons(p)
        const gun=extra?a.stocks.find(x=>x.hex===h&&x.recipient===p.id&&x.ready<=now&&category(x.id)==='gun'&&product(x.id).nation===p.nation):null
        const max=Math.min(space,Math.floor(stockAt(a,id,p,now)/cost),extra?(gun?.n||0):Infinity)
        for(const n of unique([max,1]).filter(n=>n>0&&n<=max)){
          add('attach-'+id+'-'+p.id+'-'+n,'Rebuild '+(p.abbreviation||p.name)+' · +'+n+' TOE',
            h+' · '+(n*cost)+' '+r.name+(gun?' + '+n+' gun':'')+' · '+Math.ceil(n/2)+' CP',()=>{
              c.effect({kind:'replacement',piece:p.id,amount:n,weapon:matchingWeapon(p,r)})
              issue(a,id,p,n*cost,now)
              if(gun)issue(a,gun.id,p,n,now)
              emit(c,(p.abbreviation||p.name)+' · '+n+' TOE restored from trained '+r.name+'.')
            },n===max?6:0,h)
        }
      }
    }
    earmarks(c,add)
  }
  function needs(c){
    const a=army(c)
    a.need={};a.targets={}
    for(const p of own(c)){
      const n=room(c,p)
      if(!n)continue
      a.targets[p.id]=n
      const fits=values(items()).filter(r=>compatible(p,r))
      const r=fits.find(r=>sameModel(p,r))||
        fits.find(r=>r.total&&allowance(c.production,r,c.turn)>0)||fits[0]
      if(r)a.need[r.id]=(a.need[r.id]||0)+n*conversion(c,p,r)
    }
    for(const x of a.stocks)if(a.need[x.id])a.need[x.id]=Math.max(0,a.need[x.id]-x.n)
    if(c.side==='axis')for(const plan of values(c.convoys.scheduled))for(const o of plan.orders)
      for(const [id,n] of entries(o.cargo))if(a.need[id])a.need[id]=Math.max(0,a.need[id]-n)
  }
  // Actual stock and truck capacity are checked again when executing the
  // order. A leg consumes its whole stage, even when a shorter path exists.
  function drafts(c,add){
    const a=army(c),now=step(c),s=c.logistics[c.side],log=SandLogistics
    const units=own(c),byHex=new Set([...keys(s.dumps),...units.map(at)])
    const targets=units.filter(p=>a.targets?.[p.id])
    // §§10.26, 10.29, 20.42. The native campaign projection lists hexes
    // affected by a declaration. The raw zoc map lists its sources instead.
    const friendly=new Set(units.filter(p=>p.kind==='combat'&&p.toe>0).map(at))
    const zones=c.view.campaign_zoc?.[c.side]||[]
    const blocked=new Set(zones.filter(h=>!friendly.has(h)))
    if(blocked.size!==zones.length)c={...c,view:{...c.view,
      campaign_zoc:{...c.view.campaign_zoc,[c.side]:[...blocked]}}}
    for(const lot of a.stocks){
      if(lot.ready>now||a.menu&&a.menu!==lot.uid)continue
      const r=product(lot.id),h=lot.hex,off=h==='Tripoli'||h==='Tunisia'
      const receiver=c.view.pieces[lot.recipient]
      if(!receiver||!at(receiver))continue
      const receivers=new Set(targets.filter(p=>p.id===receiver.id&&fits(c,p,r)).map(at))
      if(augments(c,receiver,r))receivers.add(at(receiver))
      const inf=r.kind==='infantry'
      const carriers=inf?s.trucks.filter(t=>t.hex===h&&!t.attached&&!t.transit&&t.count):[null]
      if(!carriers.length)continue
      const list=(off?['A2703']:[...byHex]).filter(k=>k!==h&&!blocked.has(k)&&/^[A-E]\d{4}$/.test(k))
      const ration=lot.fed===c.turn?0:4
      const provisioned=ration?Math.floor(log.available(c,h,'stores')/ration):Infinity
      if(provisioned<1)continue
      // The nearest intermediate stop must shorten the remaining march
      // and hold stocks for an onward leg. A unit that has recovered no
      // longer generates staff orders, even if its old draft is still here.
      const goal=at(receiver),distance=SandConvoys.distance
      const via=new Set()
      if(!a.menu&&receivers.has(goal)&&h!==goal){
        const remaining=off?Infinity:distance(h,goal)
        for(const to of list){
          if(receivers.has(to)||distance(to,goal)>=remaining)continue
          if(log.available(c,to,'stores')>=4&&log.available(c,to,'fuel')>0&&log.available(c,to,'water')>0)via.add(to)
        }
        list.sort((a,b)=>distance(a,goal)-distance(b,goal))
      }
      // §20.44 uses the Commonwealth troop train. The logistics ledger
      // checks closures, destroyed track, traffic direction and enemy cuts.
      if(!inf&&c.side==='cw'&&s.pipe?.[h]&&log.railHop){
        const n=Math.min(lot.n,10,provisioned)
        for(const to of list){
          if(!s.pipe[to]||!a.menu&&!receivers.has(to)||!open(c,to))continue
          const fare=log.railHop(c,h,to,n)
          if(!fare)continue
          add('train-'+lot.uid+'-'+to,'Rail · '+n+' '+r.name+' → '+to,
            h+' · '+fare.stacking+' stacking · '+ration*n+' stores',()=>{
              check(log.railHop(c,h,to,n,true),'Rail route is unavailable.')
              if(ration)log.consume(c,h,'stores',ration*n)
              lot.n-=n
              a.stocks=a.stocks.filter(x=>x.n)
              intake(c,lot.id,n,to,now+1,lot)
              a.menu=null
            },receivers.has(to)?5:0,to)
        }
      }
      const shown=new Set()
      let staged=false
      for(const t of carriers){
        const type=t?.type||'medium'
        const reach=off?null:log.reachDraft(c,h,type)
        for(const to of list){
          const intermediate=!a.menu&&via.has(to)
          if(!a.menu&&!receivers.has(to)&&(!intermediate||staged)||!off&&!reach.has(to)||shown.has(to)||!open(c,to))continue
          const cp=off?(h==='Tripoli'?50:100):reach.get(to).cp
          const cpa=parseFloat(receiver.cpa)
          if(!off&&cp>Math.min(Number(inf?tab('54.2').rows[type][0]:r.stats?.cpa||30),Number.isFinite(cpa)?cpa:Infinity))continue
          const seats=inf?tab('54.2').rows[type][3]:1
          const fuel=inf?0:Math.ceil(cp/5)*(Number(r.stats?.fuel_rate)||1)
          const n=Math.min(lot.n,provisioned,
            inf?Math.floor(t.count*seats):Math.floor(log.available(c,h,'fuel')/fuel),
            inf||off?Infinity:log.available(c,h,'water'))
          if(!integer(n)||!n)continue
          const count=Math.ceil(n/seats)
          const q=inf?log.truckHop(c,t.id,to,count):null
          if(inf&&(!q||!off&&Number.isFinite(cpa)&&q.cp>cpa))continue
          shown.add(to)
          if(intermediate)staged=true
          const delay=off?(q?.stages||(h==='Tripoli'?2:4)):0
          add('move-'+lot.uid+'-'+to,n+' '+r.name+' · '+h+' → '+to,
            (delay?delay+' stages':(q?.cp||cp)+' CP')+' · '+(inf?count+' '+type+' trucks · ':'')+
            (q?.cost??n*fuel)+' fuel · '+ration*n+' stores'+(intermediate?' · onward to '+goal:''),()=>{
              let delivered=n
              if(inf){
                const move=log.truckHop(c,t.id,to,count,true)
                check(move,'Truck park is no longer available.')
                delivered=Math.min(n,Math.floor(move.arrived*seats))
              }else{
                log.consume(c,h,'fuel',n*fuel)
                if(!off)log.consume(c,h,'water',n)
              }
              if(ration&&delivered)log.consume(c,h,'stores',ration*delivered)
              lot.n-=delivered
              a.stocks=a.stocks.filter(x=>x.n)
              intake(c,lot.id,delivered,to,now+Math.max(1,delay),lot)
              a.menu=null
              emit(c,delivered+' '+r.name+' dispatched to '+to+'.')
            },receivers.has(to)?4:intermediate?2:0,to)
        }
      }
      if(!a.menu&&carriers.length&&(!off||!shown.size))add('route-'+lot.uid,lot.n+' '+r.name+' · '+h,
        'For '+(receiver.abbreviation||receiver.name)+' · '+at(receiver)+' · select a friendly stop.',()=>{a.menu=lot.uid},0,h)
    }
  }
  function begin(c){
    if(!supported(c)||!once(c,c.phase))return
    const a=army(c)
    a.menu=null
    if(c.phase==='production'){
      // New campaigns have had no previous organisation phase. Use the
      // native ceiling, which already excludes points awaiting repair.
      if(keys(c.view.replacement_room||{}).length)needs(c)
      if(c.side==='cw')rollAutomatic(c)
      else if(!laneOptions(c).some(l=>l.lane===a.lane))a.lane=2
    }
    if(c.phase==='replacement'||c.phase==='drafts'){
      const merged=new Map()
      for(const x of a.stocks){
        const p=c.view.pieces[x.recipient]
        if(!active(c,p)||!fits(c,p,product(x.id))){
          const next=chooseRecipient(c,product(x.id),x.hex)
          if(next&&x.recipient!==next)emit(c,x.n+' '+product(x.id).name+' points assigned to '+c.view.pieces[next].name+'.')
          x.recipient=next;x.drills=0
        }
        if(x.transit&&x.ready>step(c))continue
        x.transit=false
        if(!open(c,x.hex)){emit(c,x.hex+' · '+x.n+' replacement points captured.');x.n=0;continue}
        if(x.ready>step(c))continue
        const key=x.id+'/'+x.hex+'/'+x.recipient+'/'+(x.fed===c.turn)+'/'+(x.drills||0)
        if(merged.has(key)){merged.get(key).n+=x.n;x.n=0}
        else merged.set(key,x)
      }
      a.stocks=a.stocks.filter(x=>x.n)
    }
  }
  function finish(c){
    if(!supported(c)||!once(c,'end-'+c.phase))return
    army(c).menu=null
    if(c.phase==='production'&&c.side==='cw')distribute(c)
    if(c.phase==='replacement')needs(c)
  }
  function actions(c){
    const all=new Map()
    if(!supported(c)||!c.production)return all
    const a=army(c)
    const add=(id,title,detail,run,priority=0,h)=>{
      const item={id,title,detail,priority}
      if(/^[A-E]\d{4}$/.test(h))item.hex=h
      if(id.startsWith('buy-'))item.section=({it:'Italy',de:'Germany',cw:'Commonwealth'})[id.slice(4,6)]
      if(id.startsWith('upgrade-'))item.section='Upgrades'
      if(id.startsWith('assign-'))item.section='Earmarking'
      if(id.startsWith('train-'))item.section='Rail transport'
      all.set(id,{item,run})
    }
    if(a.menu)add('back','Back','Keep all confirmed orders.',()=>{a.menu=null})
    if(c.phase==='production')booking(c,add)
    if(c.phase==='replacement')replacements(c,add)
    if(c.phase==='drafts'&&a.stocks.length)drafts(c,add)
    return all
  }
  function options(c){return Array.from(actions(c).values(),x=>x.item)}
  function act(c,id){
    const o=actions(c).get(id)
    check(o,'Choose a currently legal replacement order.')
    o.run()
  }
  function summary(c){
    const a=army(c),now=step(c)
    const lines=[score(c)+' unused production points · 1 VP each at campaign end']
    if(a.roll)lines.push('Turn '+a.roll.due+' · '+a.roll.infantry+' infantry at '+a.hex+' · '+a.roll.draws.join('/')+' light/medium/heavy trucks')
    const ready=sum(a.stocks.filter(x=>x.ready<=now&&!drilling(c,x)),x=>x.n)
    lines.push(sum(a.incoming,x=>x.n)+' scheduled · '+(sum(a.stocks,x=>x.n)-ready)+' in training or transit · '+ready+' trained')
    if(c.phase==='drafts'&&a.menu)lines.push('A landing needs a clear route, stores, water and fuel. Infantry also needs empty trucks.')
    if(c.phase==='replacement'&&a.menu){
      const x=a.stocks.find(x=>x.uid===a.menu)
      if(x)lines.push(x.n+' '+product(x.id).name+' · '+x.hex+' · split or assign the whole group')
    }
    return lines
  }
  function validate(s){
    check(s&&supported(s),'Unsupported campaign.')
    for(const side of ['axis','cw']){
      const a=s[side]
      check(a&&a.orders&&a.stamps&&Array.isArray(a.incoming)&&Array.isArray(a.stocks)&&integer(a.serial),'Invalid production state.')
      check(rear().includes(a.hex)&&[2,3,4,5,6].includes(a.lane)&&[1,2,3].includes(a.stage)&&typeof a.split==='boolean','Invalid destination.')
      const replay={scenario:s.scenario,[side]:{orders:{}}}
      for(const [id,orders] of entries(a.orders)){
        const r=product(id)
        check(r?.side===side&&r.total,'Invalid production row.')
        const log=replay[side].orders[id]={}
        for(const [t,n] of entries(orders)){
          check(integer(+t)&&+t>0&&+t<=111&&String(+t)===t&&integer(n)&&n>0&&n<=allowance(replay,r,+t),'Invalid production order.')
          log[t]=n
        }
      }
      const held={}
      for(const x of a.incoming){
        check(integer(x.due)&&x.due>0&&x.due<=111&&integer(x.n)&&x.n>0,'Invalid arrival.')
        check(side==='axis'?product(x.id)?.side==='axis'&&[2,3,4,5,6].includes(x.lane)&&[1,2,3].includes(x.stage):
          (product(x.id)?.side==='cw'||truckTypes.includes(x.id))&&rear().includes(x.hex)&&(!x.stage||[1,2,3].includes(x.stage)),'Invalid arrival type.')
        held[x.id]=(held[x.id]||0)+x.n
      }
      const tags=new Set()
      for(const x of a.stocks){
        check(product(x.id)?.side===side&&integer(x.n)&&x.n>0&&integer(x.ready)&&integer(x.uid)&&x.uid<=a.serial&&!tags.has(x.uid)&&
          (x.recipient==null||typeof x.recipient==='string')&&(x.transit===undefined||typeof x.transit==='boolean')&&
          (x.drills===undefined||integer(x.drills)&&x.drills<=course(3))&&
          (x.fed===undefined||integer(x.fed)&&x.fed<=111)&&
          /^(?:[A-E]\d{4}|Tripoli|Tunisia)$/.test(x.hex),'Invalid training stock.')
        tags.add(x.uid);held[x.id]=(held[x.id]||0)+x.n
      }
      check(a.tiger===undefined||side==='cw'&&a.tiger===true,'Invalid Tiger convoy.')
      for(const [id,n] of entries(held))if(product(id)?.total)check(n<=charged(a,id)+(a.tiger?tiger[id]||0:0),'Unpaid replacement stock.')
      check(!a.menu||a.menu==='destination'||tags.has(a.menu),'Invalid production selection.')
      if(a.roll)check(side==='cw'&&integer(a.roll.infantry)&&integer(a.roll.due)&&a.roll.draws?.length===3&&a.roll.draws.every(integer),'Invalid production roll.')
    }
    return true
  }
  // §44.18. The air module owns the monthly shipment and island limits.
  function maltaAA(c){
    const stocks=c.production?.cw?.stocks||[]
    return stocks.filter(x=>['cw1','cw2'].includes(x.id)&&x.n>0&&x.ready<=step(c)&&open({...c,side:'cw'},x.hex))
      .map(x=>({uid:x.uid,id:x.id,name:product(x.id).name,points:x.id==='cw1'?1:4}))
  }
  function sendMaltaAA(c,uid){
    const choice=maltaAA(c).find(x=>x.uid===uid)
    check(choice,'No trained anti-aircraft replacements available.')
    const a=c.production.cw,lot=a.stocks.find(x=>x.uid===uid)
    lot.n--
    if(!lot.n){
      a.stocks=a.stocks.filter(x=>x!==lot)
      if(a.menu===uid)a.menu=null
    }
    return choice.points
  }
  // §17.3 is formation morale training. It never consumes or creates the
  // separately tracked replacement points of §20.43.
  const schools=()=>new Set([...rear(),'E1430','E3212','E3815','E3512'])
  const schoolUnits=c=>values(c.view.pieces).filter(p=>p.side==='cw'&&at(p)&&
    (p.kind==='hq'||p.kind==='combat'&&p.toe>0)&&typeof p.morale==='number'&&typeof p.max_morale==='number')
  const tanks=p=>/^tank/i.test(p.unit_type)||p.weapons?.some(w=>/Matilda|Stuart|Grant|Sherman|Crusader|Valentine|Churchill|^A(?:9|10|13)\b|Mk VI Light|Mark VI Light/i.test(w.weapon))
  const instructor=(u,p)=>u&&p&&u.id!==p.id&&at(u)===at(p)&&u.kind==='combat'&&u.equivalent==='battalion'&&
    u.status!=='in-training'&&u.morale>=u.max_morale&&u.toe>0&&2*u.toe>=(u.toe_max||u.toe)&&
    !Number(u.cp_spent||0)&&(tanks(p)?/^tank/i.test(u.unit_type):/^infantry/i.test(u.unit_type))
  function lessons(c){
    const list=new Map(),state=c.training
    if(c.side!=='cw'||!state)return list
    const add=(id,title,detail,run,priority=0,hex)=>{
      const item={id,title,detail,priority,section:'Morale training'}
      if(hex)item.hex=hex
      list.set(id,{item,run})
    }
    const schoolsHere=schools(),units=schoolUnits(c),roster=state.roster||{}
    const learn=[],release=[]
    for(const p of units){
      const h=at(p),label=p.abbreviation||p.name,record=roster[p.id]
      const chosen=record?.stage===step(c)
      const teacher=p.morale<p.max_morale&&schoolsHere.has(h)&&units.find(u=>instructor(u,p))
      if(p.status==='in-training'){
        const leave=()=>{
          if(record){delete record.stage;delete record.teacher;delete record.hex}
          c.effect({kind:'release-training',piece:p.id,amount:1})
          emit(c,label+' released at morale '+p.morale+'.')
        }
        release.push(leave)
        add('release-'+p.id,'Release '+label,h+' · retain morale '+p.morale+' and allow deployment.',leave,
          p.morale>=p.max_morale?4:!teacher&&!chosen?1:0,h)
      }
      if(chosen||!teacher||Number(p.cp_spent||0))continue
      const study=()=>{
        const slot=(state.roster??={})[p.id]??={completed:0}
        Object.assign(slot,{stage:step(c),teacher:teacher.id,hex:h})
      }
      learn.push(study)
      add('study-'+p.id,'Train '+label+' · '+p.morale+' → '+(p.morale+1),
        h+' · '+(record?.completed||0)+'/6 stages · instructor '+(teacher.abbreviation||teacher.name),
        ()=>{study();emit(c,label+' assigned to train at '+h+'.')},learn.length===1?3:0,h)
    }
    if(learn.length>1)add('study-all','Train all eligible units','Assign '+learn.length+' units for this stage. Keep instructors and trainees at zero CP.',()=>{
      learn.forEach(f=>f());emit(c,learn.length+' units assigned to morale training.')
    },5)
    if(release.length>1)add('release-all','Release all trainees','Allow '+release.length+' units to deploy at their present morale.',()=>release.forEach(f=>f()))
    return list
  }
  function trainingOptions(c){return Array.from(lessons(c).values(),x=>x.item)}
  function trainingAct(c,id){
    const o=lessons(c).get(id)
    check(o,'Choose an available training order.')
    o.run()
  }
  function trainingSummary(c){
    const count=values(c.training?.roster||{}).filter(x=>x.stage===step(c)).length
    return [count+' studying this stage · six completed stages per morale point',
      'Keep trainees and instructors together at zero CP. Release permits movement at current morale.']
  }
  function closeStage(c){
    if(!c.training||c.side!=='cw'||c.training.closed===step(c))return
    const now=step(c),records=c.training.roster||{}
    c.training.closed=now
    for(const x of c.production?.cw?.stocks||[]){
      if(x.transit||!drilling(c,x))continue
      const trainer=c.view.pieces[x.recipient]
      if(at(trainer)!==x.hex||!schools().has(x.hex)||Number(trainer.cp_spent||0)||trainer.toe<=0)continue
      x.drills=(x.drills||0)+1
      if(x.drills===course(3))emit(c,x.n+' replacements completed commando training with '+trainer.name+'.')
    }
    for(const [id,r] of entries(records)){
      const p=c.view.pieces[id]
      if(!p||!at(p)||p.morale>=p.max_morale){delete records[id];continue}
      if(r.stage!==now)continue
      const teacher=c.view.pieces[r.teacher]
      const ok=at(p)===r.hex&&!Number(p.cp_spent||0)&&instructor(teacher,p)
      delete r.teacher;delete r.stage;delete r.hex
      const label=p.abbreviation||p.name
      if(!ok){emit(c,label+' training interrupted. '+r.completed+'/6 completed stages retained.');continue}
      if(++r.completed<course(4))continue
      r.completed=0
      c.effect({kind:'morale',piece:id,amount:1})
      emit(c,label+' completed six stages · morale '+(p.morale+1)+'.')
      if(p.morale+1>=p.max_morale){
        if(p.status==='in-training')c.effect({kind:'release-training',piece:id,amount:1})
        delete records[id]
      }
    }
  }
  function validateTraining(s){
    if(s===undefined)return true
    check(s&&typeof s==='object'&&!Array.isArray(s),'Invalid training state.')
    for(const k of ['arrivals_axis','arrivals_cw','closed'])if(s[k]!=null)check(integer(s[k])&&s[k]<=333,'Invalid track receipt.')
    if(s.roster!==undefined){
      check(s.roster&&typeof s.roster==='object'&&!Array.isArray(s.roster),'Invalid training roster.')
      for(const [id,r] of entries(s.roster))check(id&&r&&integer(r.completed)&&r.completed<6&&
        (r.stage===undefined||integer(r.stage)&&r.stage>0&&r.stage<=333&&schools().has(r.hex)&&
          typeof r.teacher==='string'&&r.teacher&&r.teacher!==id),'Invalid training assignment.')
    }
    return true
  }
  globalThis.SandProduction=Object.freeze({create,begin,options,act,finish,summary,validate,score,arrivals,product,reserve,land,maltaAA,sendMaltaAA,
    trainingOptions,trainingAct,trainingSummary,closeStage,validateTraining})
})()
