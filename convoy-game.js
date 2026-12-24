// Sandfront: detailed ports and shipping. Calendar and weight calculations
// are shared by the browser and the terminal. 24ths of a ton keep fuel
// eighths and water sixths exact, including after partial deliveries.
(() => {
  'use strict'
  const table=id=>globalThis.SimData.tables_01.tables.find(t=>t.id===id)
  const supplies=['ammo','fuel','stores'], loads=[...supplies,'water']
  const trucks=['light','medium','heavy'], goods=[...supplies,...trucks]
  const int=n=>Number.isSafeInteger(n)&&n>=0
  const check=(ok,msg)=>{if(!ok)throw Error('Naval supply · '+msg)}
  const stageKey=c=>3*c.turn+c.stage
  const dice=c=>10*c.roll(6)+c.roll(6)
  const uniq=values=>[...new Set(values)]
  const sum=(a,fn=x=>x)=>a.reduce((n,x)=>n+fn(x),0)
  const men=(ctx)=>Object.values(ctx.view?.pieces||{})
  const mine=(ctx,side)=>({...ctx,side})
  const last={ 'grazianis-offensive':6,'italian-campaign':20,'rommels-arrival':38,
    'operation-crusader':65,'the-last-chance':102,'the-long-retreat':110 }
  const seaBox={Tripoli:'Tripoli',Bizerta:'Tunisia'}
  const shipTons={A:1000,B:1000,C:1000,D:2000} // vendor/cna/data/tables/axis-coastal-ships.json
  const monthNames='Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')
  // calendar.json starts in week III of September 1940, four weeks per month.
  // The chart ends in December 1942. No extrapolated January capacity.
  const month=turn=>Math.floor((turn+1)/4)
  const monthName=i=>monthNames[(i+8)%12]+' '+(1940+Math.floor((i+8)/12))
  function printedRates(){
    const rows=table('56.4').months
    return Object.keys(rows).sort().flatMap(year=>monthNames.map(m=>rows[year][m]).filter(Boolean))
  }
  const level=(turn,s)=>(s?.rates||printedRates())[month(turn)]||null
  const separated=rates=>rates.every((r,i)=>r<='B'||r!==rates[i-1])
  function swapped(rates,i,j){
    const copy=rates.slice()
    copy[i]=rates[j];copy[j]=rates[i]
    return copy
  }
  // Optional §56.29. Keep every assigned month locked, including the one
  // for which a die has just been rolled. Swaps never change an existing roll.
  function calendar(c,add){
    const s=c.convoys,m=s.menu
    if(m&&!m.calendar)return
    const rates=s.rates||printedRates()
    const first=month(Math.max(c.turn,...Object.keys(s.scheduled).map(Number)))+1
    const end=Math.min(rates.length-1,month(last[c.scenario]||111))
    const slots=rates.map((_,i)=>i).slice(first,end+1)
    const possible=(i,j)=>rates[i]!==rates[j]&&separated(swapped(rates,i,j))
    if(!m){
      if(slots.some(i=>slots.some(j=>possible(i,j))))
        add('calendar','Arrange convoy rates','Optional §56.29 · exchange two future months before rolling.',()=>{s.menu={calendar:true}})
      return
    }
    for(const i of slots){
      const r=rates[i]
      const tons=tonnage(r,1)+'–'+tonnage(r,6)+' t per turn'
      if(m.month===undefined){
        if(slots.some(j=>possible(i,j)))add('calendar-'+i,monthName(i)+' · level '+r,tons,()=>{s.menu={calendar:true,month:i}})
      }else if(slots.includes(m.month)&&possible(i,m.month)){
        const j=m.month
        add('swap-'+j+'-'+i,monthName(j)+' gets '+r+' · '+monthName(i)+' gets '+rates[j],monthName(j)+' · '+tons,()=>{
          s.rates=swapped(rates,i,j)
          s.menu=null
          report(c,'Convoy calendar · '+monthName(j)+' level '+r+' · '+monthName(i)+' level '+rates[j]+'.')
        })
      }
    }
  }
  function tonnage(rate,die){
    const [base,per]=table('56.5').levels[rate]
    return 1000*Math.ceil((base+die*per)/1000)
  }
  // Planning aid for replacement orders. Do not roll the convoy die early.
  function forecast(c,turn){
    const s=c.convoys,rate=level(turn,s)
    const trucks=s.production.filter(x=>x.due===turn)
    return {minimum:!rate||s.scheduled[turn]?0:tonnage(rate,1),
      truckTons:sum(trucks,x=>x.count*weight(x.kind)/24),truckCount:sum(trucks,x=>x.count)}
  }
  let factors
  const replacement=k=>globalThis.SandProduction?.product(k)
  const drafts=cargo=>Object.keys(cargo).filter(k=>!goods.includes(k)&&replacement(k)?.side==='axis')
  function weight(k){
    if(!factors){
      const t=table('54.5').tons
      factors={ammo:t['ammunition point']*24,fuel:t['fuel point']*24,stores:t['stores point']*24,water:4}
      for(const r of table('20.66').trucks)factors[r.item.toLowerCase()]=r.tons*24
    }
    return factors[k]??replacement(k)?.tons*24
  }
  const mass=cargo=>sum(Object.keys(cargo),k=>(cargo[k]||0)*weight(k))
  const freight=cargo=>sum(supplies,k=>(cargo[k]||0)*weight(k))
  const format=m=>Number((m/24).toFixed(3))+' t'
  const describe=cargo=>[...goods,...drafts(cargo)].filter(k=>cargo[k]).map(k=>cargo[k]+' '+(goods.includes(k)?k:replacement(k).name)+(trucks.includes(k)?' trucks':'')).join(', ')
  const report=(c,msg)=>c.emit?.(msg)
  const portAt=(s,h)=>s.ports.find(p=>p.hexes.includes(h)||p.name===h)
  const onMap=h=>/^[A-E]\d{4}$/.test(h)
  function create(c){
    const rows=globalThis.SimData.locations.rows.filter(r=>r[3])
    const ports=[...rows,['Tripoli',[]]].map(([name,hexes])=>{
      const [max,,,tons]=table('55.3').rows[name]||table('55.3').rows['all others']
      const hex=hexes[0]||seaBox[name]
      const axis=hex==='Tripoli'||hex==='Tunisia'||(
        c.group===1 ? /[AB]/.test(hex[0])||['C4321','C4807'].includes(hex) :
        c.group===2 ? ['A2703','A2010'].includes(hex) :
        c.group===3 ? /^[ABC]/.test(hex)&&hex!=='C4807' :
        /^[ABCD]/.test(hex))
      const blocked=name==='Tobruk'&&c.group<=2?3:0
      const damage=name==='Benghazi'?(c.group===2?3:c.group===4?2:0):0
      return {name,hex,hexes:hexes.length?[...hexes]:[hex],owner:axis?'axis':'cw',max,tons,blocked,mines:0,damage,
        hit:0,worked:0,used:0,usageStage:0}
    })
    const setups=c.group===3?['A4827','B5925','C4321','A4827']:c.group===4?['A4827','B5925','C4807','Tripoli']:['Tripoli','Tripoli','Tripoli','Tripoli']
    const s={ports,ships:Object.keys(shipTons).map((id,i)=>({id,hex:setups[i],cp:50,kind:null,amount:0})),
      bizerta:false,bizertaRoll:0,scheduled:{},sailing:[],stamps:{},reports:{},patrols:{},escorts:{},raids:{},
      production:[],truckTotal:{light:0,medium:0,heavy:0},menu:null,lastUnloaded:[]}
    ownership(c,s)
    return s
  }
  function ownership(c,s){
    const combatants=men(c).filter(p=>p.kind==='combat'&&p.location?.hex&&p.toe!==0)
    for(const p of s.ports){
      const occ=uniq(combatants.filter(x=>p.hexes.includes(x.location.hex)).map(x=>x.side))
      if(occ.length===1)p.owner=occ[0]
    }
  }
  const efficiency=p=>Math.max(0,p.max-p.damage-p.blocked-p.mines)
  const capacity=p=>24*Math.ceil(p.tons*efficiency(p)/p.max)
  const space=p=>Math.max(0,capacity(p)-p.used)
  function ports(c){
    return c.convoys.ports.map(p=>({name:p.name,hex:p.hex,owner:p.owner,level:efficiency(p),max:p.max}))
  }
  function damage(c,hex,levels,kind='bomb'){
    const p=portAt(c.convoys,hex)
    check(p&&int(levels)&&['mine','bomb'].includes(kind),'Invalid damage target.')
    const lost=Math.min(efficiency(p),levels)
    if(kind==='mine')p.mines+=lost
    else if(lost){p.damage+=lost;p.hit=stageKey(c)}
    if(lost)report(c,p.name+' lost '+lost+' port level'+(lost===1?'':'s')+' to '+(kind==='mine'?'mines':'bombing')+'.')
    return lost
  }
  function lanes(c,turn=c.turn){
    return table('56.18').rows.flatMap(([lane,route])=>{
      if((lane===1&&(!c.convoys.bizerta||turn<35))||([4,5].includes(lane)&&turn<32))return []
      const [origin,port]=route.split(' to ')
      const p=portAt(c.convoys,port)
      return [{lane,origin,port,hex:p.hex}]
    })
  }
  const dest=(s,lane)=>portAt(s,table('56.18').rows[lane-1][1].split(' to ')[1])
  function room(s,plan,n,stage){
    const p=dest(s,n)
    if(p.owner!=='axis'||!efficiency(p))return 0
    const left=plan.tons*24-sum(plan.orders,x=>mass(x.cargo))
    if(plan.rate==='G'&&n===2)return left
    const filled=sum(plan.orders.filter(x=>x.stage===stage&&dest(s,x.lane)===p),x=>freight(x.cargo))
    return Math.max(0,Math.min(left,capacity(p)-filled))
  }
  function addOrder(plan,lane,stage,cargo){
    let order=plan.orders.find(x=>x.lane===lane&&x.stage===stage)
    if(!order){order={lane,stage,cargo:{}};plan.orders.push(order)}
    for(const [k,v] of Object.entries(cargo))if(v)order.cargo[k]=(order.cargo[k]||0)+v
  }
  // Operation Crusader ends after the first stage of turn 65.
  const stages=(c,t)=>c.scenario==='operation-crusader'&&t===65?[1]:[1,2,3]
  // Systematic parcels: 25% of mass in fuel, 50% in ammunition and
  // the balance in stores. Automatic dispatch is only a suggested order.
  function mixed(total){
    const ammo=Math.floor(total/weight('ammo')/2)
    const stores=Math.floor(total/weight('stores')/4)
    return {ammo,stores,fuel:Math.floor((total-ammo*weight('ammo')-stores*weight('stores'))/weight('fuel'))}
  }
  function autoLoad(c,plan,mode){
    const routes=lanes(c,plan.turn).map(x=>x.lane)
    const preference=mode==='rear'?[2,1,3,4,6,5]:[6,5,3,4,2,1]
    const orders=[]
    const draft={...plan,orders:plan.orders.map(x=>({...x,cargo:{...x.cargo}}))}
    for(const stage of stages(c,plan.turn))for(const lane of preference){
      if(!routes.includes(lane))continue
      const available=room(c.convoys,draft,lane,stage)
      if(available<weight('fuel'))continue
      const cargo=mode==='fuel'?{fuel:Math.floor(available/weight('fuel'))}:mixed(available)
      orders.push({lane,stage,cargo})
      addOrder(draft,lane,stage,cargo)
    }
    return orders
  }
  function planTurn(c,turn){
    const s=c.convoys,rate=level(turn,s)
    if(turn>(last[c.scenario]||111)||s.scheduled[turn]||!rate)return
    const die=c.roll(6),tons=tonnage(rate,die)
    const plan=s.scheduled[turn]={turn,rate,die,tons,orders:[],sealed:false}
    if(c.production)for(const o of SandProduction.reserve(c,plan))addOrder(plan,o.lane,o.stage,o.cargo)
    for(const r of s.production.filter(x=>x.due===turn)){
      // Reserve loading and stacking space ahead of the general tonnage.
      const max=table('55.3').rows.Tripoli[1]*10
      const count=Math.min(r.count,max-sum(plan.orders.filter(x=>x.lane===2&&x.stage===1),x=>sum(trucks,k=>x.cargo[k]||0)+sum(drafts(x.cargo),k=>x.cargo[k]*2)),
        Math.floor((tons*24-sum(plan.orders,x=>mass(x.cargo)))/weight(r.kind)))
      if(count>0)addOrder(plan,2,1,{[r.kind]:count})
      if(count<r.count)report(c,(r.count-count)+' '+r.kind+' trucks held for lack of lift.')
    }
    s.production=s.production.filter(x=>x.due!==turn)
    report(c,'Turn '+turn+' shipping · level '+rate+' · die '+die+' · '+tons+' t available.')
  }
  function sail(c){
    const s=c.convoys, plan=s.scheduled[c.turn]
    s.sailing=[]
    if(!plan)return
    for(const order of plan.orders){
      const p=dest(s,order.lane)
      if(p.owner!=='axis'){report(c,p.name+' captured. Lane '+order.lane+' cancelled.');continue}
      s.sailing.push({...order,cargo:{...order.cargo}})
    }
    delete s.scheduled[c.turn]
  }
  const laneMass=(s,n)=>sum(s.sailing.filter(x=>x.lane===n),x=>mass(x.cargo))
  function recon(c,lane,count){
    const s=c.convoys
    check(int(count)&&count>0&&!s.reports[lane],'Invalid reconnaissance.')
    const t=table('42.53'),roll=dice(c),limit=t.success[Math.min(8,count)-1]
    const ton=laneMass(s,lane)/24
    const result=roll>limit?'missed':!ton?'empty':Object.entries(t.size_answers_tons)
      .find(([, [min,max]])=>ton>=min&&(max==null||ton<=max))[0]
    s.reports[lane]=result
    report(c,'Lane '+lane+' · '+count+' recon · '+roll+' vs '+limit+' · '+result+'.')
    return !['missed','empty'].includes(result)
  }
  function target(c,lane){
    const size=c.convoys.reports[lane]
    return ['small','medium','large'].includes(size)?{size,aa:Math.floor(laneMass(c.convoys,lane)/24000)}:null
  }
  function bomb(c,lane,points){
    const s=c.convoys
    check(target(c,lane)&&!s.raids[lane]&&points>=0,'Only a located, unattacked convoy can be bombed.')
    s.raids[lane]=true
    if(!points){report(c,'Lane '+lane+' defended. No bombs fell.');return 0}
    const t=table('41.5'),roll=dice(c)
    const col=t.columns.findLastIndex(x=>points>=parseInt(x))
    const entry=Object.entries(t.targets['Axis naval convoy']).find(([,bands])=>{
      if(!bands[col])return false
      const [low,high=low]=bands[col].split('-').map(Number)
      return roll>=low&&roll<=high
    })
    check(entry,'Bombardment table gap at '+points+' points, '+roll+'.')
    const pct=parseInt(entry[0]), cargo=s.sailing.filter(x=>x.lane===lane),before=laneMass(s,lane)
    // One convoy per lane even if its cargo is scheduled over three stages.
    // Round up ONCE per type (41.67), apportion by cumulative share.
    const types=new Map()
    for(const k of uniq(cargo.flatMap(o=>drafts(o.cargo)))){
      const r=replacement(k),name=r.nation+r.kind
      if(!types.has(name))types.set(name,[])
      types.get(name).push(k)
    }
    for(const keys of [...supplies.map(x=>[x]),trucks,...types.values()]){
      let seen=0
      for(const o of cargo)for(const k of keys)if(o.cargo[k]){
        const prev=seen
        seen+=o.cargo[k]
        o.cargo[k]-=Math.ceil(seen*pct/100)-Math.ceil(prev*pct/100)
      }
    }
    report(c,'Lane '+lane+' · '+points+' bomb points · roll '+roll+' · '+pct+'% loss ('+format(before-laneMass(s,lane))+').')
    return pct
  }
  function xy(h){
    const row=+h.slice(1,3)
    return [33*(h.charCodeAt(0)-65)+Number(h.slice(3))-Math.ceil(row/2),row]
  }
  function distance(a,b){
    const [x,y]=xy(a),[u,v]=xy(b)
    return Math.max(Math.abs(x-u),Math.abs(y-v),Math.abs(x+y-u-v))
  }
  function airDistance(base,lane){
    const row=table('56.18').rows[lane-1]
    const name=base.toLowerCase()
    if(name==='malta'||/^M\d{4}$/.test(base))return row[5]
    for(const [i,station] of ['sicily','italy','crete'].entries())if(name===station)return row[i+2]??Infinity
    const off=table('36.53').rows.find(x=>x[1].toLowerCase().split(' (')[0]===name.split(' (')[0])
    const h=off?.[0]||base
    if(!onMap(h))return Infinity
    return (off?.[2]||0)+Math.min(...['A4827','B5925','C4807'].map((r,i)=>distance(h,r)+row[6+i]))
  }
  function planes(c,side){
    if(!c.air||!globalThis.SandAir?.convoyPlanes)return []
    return SandAir.convoyPlanes(mine(c,side)).filter(p=>p.quantity>0)
  }
  function flights(c,wing,lane){
    const s=c.convoys
    const assigned=new Set(Object.values(c.side==='axis'?s.patrols:s.escorts||{}).flat().map(x=>x.id))
    return wing.map(p=>{
      const capRange=p.capRange??(p.fighter?p.range:0)
      return {...p,capRange,distance:airDistance(p.base,lane)}
    }).filter(p=>!assigned.has(p.id)&&p.quantity>0&&Math.max(p.range,p.reconRange||0,p.capRange)>=p.distance)
  }
  function launchPatrol(c,lane,losses={}){
    const patrol=c.convoys.patrols[lane]||[]
    for(const f of patrol)SandAir.flyConvoy(mine(c,'axis'),f.id,f.count,losses[f.id]||0,false,'cap')
    delete c.convoys.patrols[lane]
  }
  function strike(c,lane,bombers){
    const s=c.convoys,patrol=s.patrols[lane]||[],support=s.escorts?.[lane]||[]
    const wave=[...support,...bombers.map(p=>({...p,mission:'bomb'}))]
    const losses=patrol.length?SandAir.intercept(c,patrol,wave):{fighters:{},bombers:{}}
    launchPatrol(c,lane,losses.fighters)
    if(s.escorts)delete s.escorts[lane]
    s.menu=null
    const groups=wave.map(w=>({...w,lost:losses.bombers[w.id]||0,aborted:0}))
    const surviving=w=>w.count-w.lost
    const raw=target(c,lane).aa
    const suppressed=Math.min(raw,Math.floor(sum(groups.filter(w=>w.mission==='suppress'),surviving)/3))
    const aa=raw-suppressed
    // §41.65 erratum: only reconnaissance is immune to convoy fire.
    // Surviving suppressors neutralize guns before the remaining guns fire.
    for(const kind of ['cap','suppress','bomb']){
      const group=groups.filter(w=>w.mission===kind),count=sum(group,surviving)
      if(!count||!aa)continue
      let {destroyed,aborted}=SandAir.flak(c,aa,count,kind!=='bomb',false)
      for(const w of group){
        const kills=Math.min(destroyed,surviving(w))
        destroyed-=kills;w.lost+=kills
        w.aborted=Math.min(aborted,surviving(w));aborted-=w.aborted
      }
    }
    let total=0,torps=0,points=0
    for(const w of groups){
      SandAir.flyConvoy(c,w.id,w.count,w.lost,false,w.mission)
      if(w.mission==='bomb'){
        const n=surviving(w)-w.aborted
        total+=n
        torps+=w.useTorpedo?n:0
        points+=n*(w.useTorpedo?w.torpedo:w.bomb)
      }
    }
    report(c,'Lane '+lane+' · '+sum(Object.values(losses.fighters))+' Axis fighters down · '+aa+' AA ('+suppressed+' suppressed) · '+sum(groups,w=>w.lost)+' Commonwealth aircraft lost · '+sum(groups,w=>w.aborted)+' aborted.')
    if(!bombers.length){
      s.raids[lane]=true
      report(c,'Lane '+lane+' fighter sweep complete. No cargo attacked.')
      return
    }
    bomb(c,lane,Math.ceil(points*(total&&2*torps>=total?1.25:1)))
  }
  function fighterOrders(c,add,lane,name,ready,wing){
    const s=c.convoys,assigned=s.escorts?.[lane]||[]
    const fighters=ready.filter(p=>p.fighter&&p.capRange>=p.distance)
    if(!s.menu){
      if(fighters.length||assigned.length)add('support-'+lane,'Fighters · '+name,
        (assigned.length?sum(assigned,p=>p.count)+' assigned · ':'')+'Escort, sweep or suppress flak',()=>{s.menu={support:lane}})
      return
    }
    for(const p of fighters){
      const count=Math.min(p.quantity,18)
      for(const mission of ['cap','suppress']){
        const cap=mission==='cap'
        add((cap?'escort-':'suppress-')+lane+'-'+p.id,(cap?'Escort':'Suppress flak')+' · '+count+' × '+p.name,
          p.base+' · '+p.distance+' hexes · '+(cap?'Fights Axis patrols':'3 surviving fighters suppress 1 AA'),()=>{
            s.escorts??={}
            ;(s.escorts[lane]??=[]).push({id:p.id,count,mission})
          })
      }
    }
    for(const f of assigned)add('release-'+lane+'-'+f.id,'Stand down '+f.count+' × '+(wing.find(p=>p.id===f.id)?.name||f.id),
      f.mission==='cap'?'Unassign escort':'Cancel suppression',()=>{
        assigned.splice(assigned.indexOf(f),1)
        if(!assigned.length)delete s.escorts[lane]
      })
    if(assigned.some(f=>f.mission==='cap'))add('sortie-'+lane,'Launch fighter sweep · lane '+lane,
      'Commit assigned fighters without bombers. Ends this lane’s attack.',()=>strike(c,lane,[]))
  }
  function airOrders(c,add){
    const s=c.convoys,axis=c.side==='axis',wing=planes(c,c.side)
    if(!wing.length||(!axis&&!s.sailing.length))return
    for(const {lane,port,origin} of lanes(c)){
      if(s.menu?.support&&s.menu.support!==lane)continue
      const name='Lane '+lane+' · '+origin+' → '+port,ready=flights(c,wing,lane)
      if(axis){
        if(!laneMass(s,lane)&&!s.scheduled[c.turn]?.orders.some(o=>o.lane===lane))continue
        for(const p of ready.filter(p=>p.fighter&&p.capRange>=p.distance)){
          const count=Math.min(p.quantity,12)
          add('cap-'+lane+'-'+p.id,'Cover '+name,count+' × '+p.name+' from '+p.base,()=>{
            ;(s.patrols[lane]??=[]).push({id:p.id,count})
            report(c,count+' fighters assigned to convoy cover.')
          },s.patrols[lane]?0:1)
        }
        continue
      }
      if(!s.reports[lane]){
        const scouts=ready.filter(x=>x.recon&&(x.reconRange||x.range)>=x.distance)
        if(scouts.length>1&&scouts.every(p=>p.quantity<8)){
          // Eight search aircraft already guarantee detection. Combine smaller
          // squadrons, using as few of them as possible to reach that column.
          const group=[]
          let n=0
          for(const p of scouts.slice().sort((a,b)=>b.quantity-a.quantity)){
            const count=Math.min(8-n,p.quantity)
            group.push({p,count});n+=count
            if(n===8)break
          }
          add('recon-'+lane+'-group','Combined search · '+name,
            group.map(g=>g.count+' × '+g.p.name).join(', ')+' · succeeds on '+table('42.53').success[n-1]+' or less',()=>{
              for(const g of group)SandAir.flyConvoy(c,g.p.id,g.count,0,true)
              recon(c,lane,n)
            })
        }
        for(const p of scouts){
          const attackers=ready.some(x=>x.id!==p.id&&x.distance<=x.range&&(x.bomb||x.torpedo))
          const max=Math.min(8,p.quantity)
          for(const n of uniq([max,1])){
            add('recon-'+lane+'-'+p.id+'-'+n,'Search '+name,n+' × '+p.name+' · '+p.base+' · '+p.distance+' hexes · succeeds on '+table('42.53').success[n-1]+' or less',()=>{
              SandAir.flyConvoy(c,p.id,n,0,true);recon(c,lane,n)
            },n===max?(attackers?4:1)+({6:0.3,3:0.2,2:0.1}[lane]||0):0)
          }
        }
      }
      const sight=target(c,lane)
      if(!sight||s.raids[lane])continue
      fighterOrders(c,add,lane,name,ready,wing)
      const bombers=ready.filter(p=>p.range>=p.distance&&(p.bomb>0||p.torpedo>0)).map(p=>({...p,count:p.quantity,useTorpedo:p.torpedo>0&&p.torpedo*1.25>=p.bomb}))
      if(bombers.length>1)add('strike-all-'+lane,'Massed strike · '+name,sum(bombers,b=>b.count)+' aircraft · '+sight.size+' convoy',()=>strike(c,lane,bombers),8)
      for(const p of bombers)for(const useTorpedo of [false,true]){
        const value=useTorpedo?p.torpedo:p.bomb
        if(!value)continue
        add('strike-'+lane+'-'+p.id+'-'+Number(useTorpedo),'Attack '+name,p.count+' × '+p.name+' · '+sight.size+' convoy · '+Math.ceil(p.count*value*(useTorpedo?1.25:1))+' points'+(useTorpedo?' (torpedoes)':''),()=>strike(c,lane,[{...p,useTorpedo}]),useTorpedo===p.useTorpedo?6:0)
      }
    }
  }
  function unload(c,o){
    const s=c.convoys,p=dest(s,o.lane),x=o.cargo
    if(!mass(x))return
    if(p.owner!=='axis'){
      report(c,'Lane '+o.lane+' cannot land at enemy-held '+p.name+'.')
      return
    }
    let allowed=o.lane===2&&s.currentRate==='G'&&efficiency(p)?freight(x):space(p)
    const cargo={},usedBefore=p.used
    // Trucks use stacking capacity independently of supplies (§55.3).
    const inbound=table('55.3').rows[p.name][1]
    let available=Math.max(0,Math.ceil(inbound*efficiency(p)/p.max)*10-(p.stack||0))
    const points={}
    for(const k of drafts(x)){
      const q=Math.min(Math.floor(available/2),x[k])
      if(q){points[k]=q;x[k]-=q;available-=2*q;p.stack=(p.stack||0)+2*q}
    }
    if(Object.keys(points).length){
      SandProduction.land(mine(c,'axis'),p.hex,points)
      s.lastUnloaded.push(p.name+' · '+describe(points))
    }
    for(const k of trucks)if(x[k]){
      const q=Math.min(available,x[k])
      if(q)(cargo.trucks??={})[k]=q
      available-=q;x[k]-=q;p.stack=(p.stack||0)+q
    }
    for(const k of supplies)if(x[k]){
      const q=Math.min(x[k],Math.floor(allowed/weight(k)))
      if(q)cargo[k]=q
      x[k]-=q;allowed-=q*weight(k);p.used+=q*weight(k)
    }
    if(Object.keys(cargo).length){
      SandLogistics.deposit(mine(c,'axis'),p.hex,{ammo:0,fuel:0,water:0,stores:0,...cargo})
      const line=p.name+' · lane '+o.lane+' · '+format(p.used-usedBefore)+' · '+describe({...cargo,...cargo.trucks})
      report(c,line);s.lastUnloaded.push(line)
    }
    if(mass(x))report(c,p.name+' cannot handle '+format(mass(x))+(c.stage<3?' until the next stage.':' before the final unloading window closes.'))
  }
  function begin(c){
    const s=c.convoys
    ownership(c,s)
    const stamp=c.phase+'-'+c.side,step=stageKey(c)
    if(s.stamps[stamp]===step)return
    s.stamps[stamp]=step;s.menu=null
    if(c.phase==='convoys'&&c.side==='axis'){
      s.reports={};s.patrols={};s.escorts={};s.raids={};s.sailing=[]
      if(!s.bizerta&&c.turn>=35){
        s.bizertaRoll=c.roll(6)+c.roll(6)
        s.bizerta=s.bizertaRoll===12
        report(c,'Bizerta · '+s.bizertaRoll+' · '+(s.bizerta?'port opened':'port closed')+'.')
      }
      if(c.group===1&&c.turn===1)planTurn(c,1)
      planTurn(c,c.turn+1)
      if(c.group===2&&c.turn===26)planTurn(c,28)
      s.currentRate=s.scheduled[c.turn]?.rate||null
      if(s.scheduled[c.turn]?.sealed)sail(c)
    }
    if(c.phase==='arrivals'&&c.side==='axis'){
      s.lastUnloaded=[]
      for(const p of s.ports){p.used=0;p.stack=0;p.usageStage=step}
      for(const ship of s.ships)ship.cp=50
      for(const o of s.sailing)if(o.stage<=c.stage)unload(c,o)
      s.sailing=s.sailing.filter(x=>mass(x.cargo)>0)
    }
  }
  function finish(c){
    const s=c.convoys,stamp='end-'+c.phase+'-'+c.side,step=stageKey(c)
    if(s.stamps[stamp]===step)return
    s.stamps[stamp]=step;s.menu=null
    if(c.phase==='convoys'){
      if(c.side==='axis'){
        for(const plan of Object.values(s.scheduled))plan.sealed=true
        if(s.scheduled[c.turn])sail(c)
      }else{
        // §41.65: no take-off and no readying when a lane was never located.
        for(const n of Object.keys(s.patrols))if(target(c,n))launchPatrol(c,n)
        s.patrols={};s.escorts={}
      }
    }
    if(c.phase==='arrivals'&&c.side==='cw'){
      if(!c.shippingWindows)closeStage(c)
      if(c.stage===3)s.sailing=[]
    }
  }
  // Resolve after air attacks and both land halves. Doing this on arrival
  // could restore a damaged port just before it was bombed in the same stage.
  function closeStage(c){
    if(c.side!=='cw'||!c.convoys)return
    const s=c.convoys,step=stageKey(c)
    if(s.recovered===step)return
    s.recovered=step
    ownership(c,s)
    for(const p of s.ports)if(p.hit!==step&&!p.blocked&&!p.mines&&p.damage>0){
      p.damage--;report(c,p.name+' recovered one efficiency level (§55.18).')
    }
  }
  function planning(c,add){
    const s=c.convoys,m=s.menu
    calendar(c,add)
    if(m?.calendar)return
    for(const plan of Object.values(s.scheduled).filter(x=>!x.sealed)){
      const t=plan.turn
      if(m&&m.turn!==t)continue
      const remaining=plan.tons*24-sum(plan.orders,x=>mass(x.cargo))
      const options=lanes(c,t).filter(r=>dest(s,r.lane).owner==='axis'&&efficiency(dest(s,r.lane))>0)
      if(m?.lane){
        const p=dest(s,m.lane)
        if(m.stage){
          const free=room(s,plan,m.lane,m.stage)
          for(const k of supplies){
            const max=Math.floor(free/weight(k))
            for(const count of uniq([max,1000,100,10,1]).filter(x=>x>0&&x<=max)){
              add('load-'+t+'-'+m.lane+'-'+m.stage+'-'+k+'-'+count,'Load '+count+' '+k,
                p.name+' · stage '+m.stage+' · '+format(weight(k)*count),()=>{
                  addOrder(plan,m.lane,m.stage,{[k]:count})
                  if(!room(s,plan,m.lane,m.stage))s.menu=null
                },0,p.hex)
            }
          }
        }else for(const i of stages(c,t)){
          const space=room(s,plan,m.lane,i)
          if(space>0)add('stage-'+t+'-'+m.lane+'-'+i,p.name+' · stage '+i,format(space)+' available',()=>{s.menu={...m,stage:i}},0,p.hex)
        }
        continue
      }
      if(m?.turn){
        for(const r of options)if(stages(c,t).some(i=>room(s,plan,r.lane,i)>0))
          add('lane-'+t+'-'+r.lane,'Lane '+r.lane+' · '+r.origin+' → '+r.port,
            stages(c,t).map(i=>format(room(s,plan,r.lane,i))).join(' / ')+' remaining per stage',()=>{s.menu={turn:t,lane:r.lane}},0,r.hex)
        continue
      }
      for(const mode of ['front','rear','fuel']){
        const orders=autoLoad(c,plan,mode)
        if(!orders.length)continue
        const label={front:'Forward ports',rear:'Tripoli first',fuel:'Fuel only'}[mode]
        add('dispatch-'+t+'-'+mode,'Turn '+t+' · '+label,orders.map(o=>dest(s,o.lane).name+' '+format(mass(o.cargo))+' ('+o.stage+')').join(' · '),()=>{
          for(const o of orders)addOrder(plan,o.lane,o.stage,o.cargo)
          report(c,'Manifest recorded for turn '+t+'.')
        },mode==='front'?8:0)
      }
      if(remaining>0&&options.length)add('custom-'+t,'Split turn '+t+' cargo',format(remaining)+' left · select lane, stage and load',()=>{s.menu={turn:t}})
      if(plan.orders.some(o=>freight(o.cargo)))add('clear-'+t,'Clear turn '+t+' supplies','Keep previously reserved trucks.',()=>{
        for(const o of plan.orders)for(const k of supplies)delete o.cargo[k]
        plan.orders=plan.orders.filter(o=>mass(o.cargo))
      })
    }
    if(!m)airOrders(c,add)
  }
  function replacements(c,add){
    const s=c.convoys,due=c.turn+2
    if(due>(last[c.scenario]||111)||s.scheduled[due]||!level(due,s)||c.group===4)return
    for(const r of table('20.66').trucks){
      const k=r.item.toLowerCase(),period=r.periods.find(p=>p.first_turn<=c.turn&&(!p.last_turn||p.last_turn>=c.turn))
      if(!period)continue
      const booked=sum(s.production.filter(x=>x.kind===k&&x.due===due),x=>x.count)
      const total=c.production&&c.scenario!=='campaign-game'?
        SimData.scenarios.groups.find(g=>g.group===5).short_campaign_adjustments.axis_trucks[k]:r.periods[0].number
      const max=Math.min(period.max-booked,total-s.truckTotal[k])
      for(const n of uniq([max,1]).filter(q=>q>0&&q<=max))add('order-'+k+'-'+n,
        'Order '+n+' '+k+' trucks','Tripoli · turn '+due+' · reserves '+n*r.tons+' t',()=>{
          s.production.push({kind:k,due,count:n});s.truckTotal[k]+=n
          report(c,n+' '+k+' trucks ordered for turn '+due+'.')
        })
    }
  }
  const hqName=s=>s?.toLowerCase().replace(/armoured/g,'armored').replace(/division/g,'div').replace(/brigade/g,'bde').replace(/[^0-9a-z]/g,'')
  let engineeringHQs
  function builders(c){
    return c.convoys?.ports.filter(p=>p.worked===stageKey(c)).flatMap(p=>p.workers||[])||[]
  }
  function engineering(c,add){
    const s=c.convoys
    const busy=new Set([...(c.busy||[]),...builders(c)])
    engineeringHQs??=new Set(SimData.units.sheets.flatMap(x=>x.units.filter(u=>u.engineering===true).map(u=>hqName(u.name))))
    for(const p of s.ports){
      if(p.owner!==c.side||p.worked===stageKey(c)||['Bizerta','Tripoli','Alexandria','Rosetta','Aboukir'].includes(p.name))continue
      const at=men(c).filter(x=>x.side===c.side&&p.hexes.includes(x.location?.hex)&&!Number(x.cp_spent||0)&&!busy.has(x.id))
      const engineers=at.filter(x=>/engineer/i.test(x.unit_type||x.name)&&x.kind==='combat'&&x.toe!==0)
      const hq=at.find(x=>x.kind==='hq'&&x.side==='cw'&&(x.engineering||engineeringHQs.has(hqName(x.name))||/engineer|\^E/i.test(x.name)))
      if(!engineers.length&&!hq)continue
      if(p.mines&&engineers.length)add('sweep-'+p.hex,'Sweep '+p.name,p.mines+' mines · remove on 1–3',()=>{
        c.effect?.({kind:'pin',piece:engineers[0].id,amount:1})
        const rolls=Array.from({length:p.mines},()=>c.roll(6))
        p.mines-=rolls.filter(x=>x<=3).length;p.worked=stageKey(c);p.workers=[engineers[0].id]
        report(c,p.name+' cleared mines on '+rolls.join(', ')+'. '+p.mines+' remain.')
      },2,p.hex)
      for(const clear of [true,false]){
        const tobruk=p.name==='Tobruk',benghazi=p.name==='Benghazi'
        if(clear?(!p.blocked||engineers.length<(benghazi?2:1)):(!efficiency(p)||(!hq&&!engineers.some(x=>x.equivalent==='battalion'))))continue
        const [ammo,stores]=clear?(tobruk?[25,10]:benghazi?[100,50]:[50,25]):tobruk?[50,25]:[25,10]
        if(SandLogistics.available(c,p.hex,'ammo')<ammo||SandLogistics.available(c,p.hex,'stores')<stores)continue
        add((clear?'unblock-':'block-')+p.hex,(clear?'Reopen ':'Block ')+p.name,ammo+' ammo · '+stores+' stores · one level',()=>{
          SandLogistics.consume(c,p.hex,'ammo',ammo);SandLogistics.consume(c,p.hex,'stores',stores)
          p.blocked+=clear?-1:1;p.worked=stageKey(c)
          p.workers=clear?engineers.slice(0,benghazi?2:1).map(x=>x.id):[(hq||engineers.find(x=>x.equivalent==='battalion')).id]
          report(c,p.name+' efficiency now '+efficiency(p)+'/'+p.max+'.')
        },clear?2:0,p.hex)
      }
    }
  }
  // The theatre crops empty sea north of the coast. Reconstruct sea in
  // those cells only. The six axial steps agree with land/src/geom.ts.
  const networks=new WeakMap()
  const steps=[[1,0],[0,1],[-1,1],[-1,0],[0,-1],[1,-1]]
  function network(c){
    const data=c.map?.hexes
    if(!data?.length)return null
    if(networks.has(data))return networks.get(data)
    const water=new Set(),top=new Map(),cache=new Map()
    const key=(x,y)=>1000*y+x
    for(const h of data){
      if(!onMap(h.id))continue
      const [x,y]=xy(h.id),col=x+Math.ceil(y/2)
      if(h.terrain==='sea')water.add(key(x,y))
      else top.set(col,Math.max(top.get(col)||0,y))
    }
    for(let col=1;col<=165;col++)for(let y=(top.get(col)||0)+1;y<=65;y++)water.add(key(col-Math.ceil(y/2),y))
    function route(start,end){
      if(start===end)return 0
      if(!cache.has(start)){
        const [x,y]=xy(start),queue=[[x,y]],seen=new Map([[key(x,y),0]])
        for(let i=0;i<queue.length;i++){
          const [a,b]=queue[i]
          for(const [u,v] of steps){
            const z=key(a+u,b+v)
            if(!water.has(z)||seen.has(z))continue
            seen.set(z,seen.get(key(a,b))+1);queue.push([a+u,b+v])
          }
        }
        cache.set(start,seen)
      }
      const seen=cache.get(start),[x,y]=xy(end)
      return 1+Math.min(...steps.map(([a,b])=>seen.get(key(x+a,y+b))??Infinity))
    }
    networks.set(data,route)
    return route
  }
  function sailingCost(c,a,b){
    const boxes={Tunisia:4,Tripoli:2}
    if(boxes[a]&&boxes[b])return Math.abs(boxes[a]-boxes[b])*12.5
    const off=(boxes[a]||boxes[b]||0)*12.5
    const from=boxes[a]?'A2703':a,to=boxes[b]?'A2703':b
    const route=network(c)
    return off+(route?route(from,to):distance(from,to))
  }
  function shipCargo(c,add,ship,p,k,unload){
    const s=c.convoys,m=s.menu
    const verb=unload?'Unload':'Load',mode=unload?'discharge':'embark'
    if(m.transfer&&(m.transfer!==mode||m.kind!==k))return
    const portLimit=Math.floor(space(p)/weight(k))
    const n=unload?Math.min(ship.amount,portLimit):Math.min(Math.floor(SandLogistics.available(c,p.hex,k)),
      portLimit,Math.floor(shipTons[ship.id]*24/weight(k))-ship.amount)
    if(n<=0)return
    function apply(amount){
      if(unload)SandLogistics.deposit(c,p.hex,{ammo:0,fuel:0,water:0,stores:0,[k]:amount})
      else SandLogistics.consume(c,p.hex,k,amount)
      p.used+=amount*weight(k)
      ship.cp-=5
      ship.amount+=unload?-amount:amount
      ship.kind=ship.amount?k:null
      s.menu=ship.cp?{ship:ship.id}:null
      report(c,'Ship '+ship.id+' '+(unload?'unloaded ':'loaded ')+amount+' '+k+' at '+p.name+'.')
    }
    if(m.transfer){
      add('hold-cancel','Cancel cargo selection','Return to ship '+ship.id+' without spending CP.',()=>{s.menu={ship:ship.id}})
      for(const increment of uniq([n-m.qty,1000,100,10,1]).filter(x=>x>0&&x<=n-m.qty)){
        add('hold-add-'+increment,'Add '+increment+' '+k,'Selected '+m.qty+' of '+n+' · '+format(weight(k)*increment),()=>{m.qty+=increment})
      }
      if(m.qty){
        add('hold-reset','Clear quantity','Keep the ship at '+p.name+'.',()=>{m.qty=0})
        if(m.qty<=n)add('hold-confirm',verb+' '+m.qty+' '+k,p.name+' · '+format(weight(k)*m.qty)+' · 5 CP',()=>apply(m.qty))
      }
      return
    }
    for(const amount of unload?[n]:uniq([n,Math.ceil(n/2),1]))
      add(unload?'discharge-'+ship.id:'embark-'+ship.id+'-'+k+'-'+amount,verb+' '+amount+' '+k,
        p.name+' · '+format(weight(k)*amount)+' · 5 CP',()=>apply(amount))
    if(n>1)add('hold-'+mode+'-'+ship.id+'-'+k,verb+' a chosen quantity of '+k,
      p.name+' · up to '+n+' points',()=>{s.menu={ship:ship.id,transfer:mode,kind:k,qty:0}})
  }
  function coastal(c,add){
    const s=c.convoys,m=s.menu
    for(const ship of s.ships){
      if(!ship.cp)continue
      const p=portAt(s,ship.hex)
      if(!m){
        add('ship-'+ship.id,'Coastal ship '+ship.id+' · '+(ship.to?'to '+portAt(s,ship.to).name:p.name),
          (ship.amount?ship.amount+' '+ship.kind:'empty')+' · '+shipTons[ship.id]+' t · '+ship.cp+' CP',()=>{s.menu={ship:ship.id}},0,ship.to||ship.hex)
        continue
      }
      if(m.ship!==ship.id)continue
      if(!ship.to&&p.owner==='axis'&&efficiency(p)&&ship.cp>=5){
        if(ship.kind)shipCargo(c,add,ship,p,ship.kind,true)
        if(ship.cp===50)for(const k of ship.kind?[ship.kind]:loads)shipCargo(c,add,ship,p,k,false)
      }
      if(m.transfer)continue
      for(const q of s.ports){
        if(ship.to&&q.hex!==ship.to&&q.hex!==ship.hex)continue
        if(!ship.to&&q===p||q.owner!=='axis'||!efficiency(q)||(q.name==='Bizerta'&&!s.bizerta))continue
        const dist=ship.to?(q.hex===ship.to?ship.remaining:ship.travelled):sailingCost(c,p.hex,q.hex)
        if(!Number.isFinite(dist)||dist<=0)continue
        add('sail-'+ship.id+'-'+q.hex,'Sail to '+q.name,dist+' CP'+(dist>ship.cp?' · continue next stage':''),()=>{
          const cp=Math.min(dist,ship.cp)
          ship.cp-=cp
          if(cp===dist){
            ship.hex=q.hex;delete ship.to;delete ship.remaining;delete ship.travelled
            report(c,'Ship '+ship.id+' reached '+q.name+'.')
          }else{
            if(ship.to&&q.hex===ship.hex){
              ship.hex=ship.to;ship.travelled=ship.remaining
            }
            ship.to=q.hex;ship.travelled=(ship.travelled||0)+cp;ship.remaining=dist-cp
            report(c,'Ship '+ship.id+' at sea for '+q.name+' · '+ship.remaining+' CP to go.')
          }
          if(!ship.cp)s.menu=null
        },0,q.hex)
      }
    }
  }
  function actions(c){
    const orders=new Map(),s=c.convoys
    function add(id,title,detail,run,priority=0,hex){
      const section={cap:'Fighter cover',strike:'Convoy strikes',recon:'Naval reconnaissance',
        support:'Fighter support',escort:'Fighter support',suppress:'Flak suppression',release:'Assigned fighters',sortie:'Fighter sweep',
        calendar:'Convoy calendar',swap:'Convoy calendar',
        dispatch:'Dispatch presets',custom:'Cargo planning',clear:'Cargo planning',order:'Truck production',
        load:'Manifest',ship:'Coastal fleet',sail:'Destinations',embark:'Cargo',discharge:'Cargo',hold:'Cargo',
        block:'Port engineering',unblock:'Port engineering',sweep:'Mines'}[id.split('-')[0]]
      const item={id,title,detail,priority}
      if(section)item.section=section
      if(onMap(hex))item.hex=hex
      orders.set(id,{item,run})
    }
    if(s.menu)add('back','Back to shipping','Retain orders already issued.',()=>{s.menu=null})
    if(c.phase==='convoys'){
      if(c.side==='axis')planning(c,add)
      else airOrders(c,add)
    }
    const shared=c.phase==='arrivals'&&!c.shippingWindows
    if(!s.menu&&(c.phase==='harbour'||shared))engineering(c,add)
    if(c.side==='axis'){
      if(!s.menu&&c.phase==='arrivals')replacements(c,add)
      if(c.phase==='coastal'||shared)coastal(c,add)
    }
    return orders
  }
  function options(c){return Array.from(actions(c).values(),x=>x.item)}
  function act(c,id){
    const action=actions(c).get(id)
    check(action,'Choose a currently available shipping order.')
    action.run()
  }
  function summary(c){
    const s=c.convoys,lines=[]
    if(c.phase==='convoys'){
      if(c.side==='axis'){
        if(s.menu?.calendar)lines.push('Swap unplanned months only. Levels C–G cannot repeat in consecutive months.')
        for(const plan of Object.values(s.scheduled)){
          const left=plan.tons*24-sum(plan.orders,x=>mass(x.cargo))
          lines.push('Turn '+plan.turn+' · '+plan.rate+' · die '+plan.die+' · '+format(left)+' left of '+plan.tons+' t')
          for(const o of plan.orders)lines.push('L'+o.lane+' · '+dest(s,o.lane).name+' · stage '+o.stage+' · '+describe(o.cargo))
        }
        for(const lane of lanes(c))if(laneMass(s,lane.lane))
          lines.push('Sailing · '+lane.port+' · '+format(laneMass(s,lane.lane)))
        if(!lines.length)lines.push('No further convoy capacity in this scenario.')
      }else{
        lines.push(s.menu?.support?'Lane '+s.menu.support+' · Assigned fighters launch with your strike or a separate sweep.':'Search lanes first. Bombers can strike only located convoys.')
        for(const [k,v] of Object.entries(s.reports))lines.push('Lane '+k+' · '+v+(s.raids[k]?' · attacked':''))
        for(const [k,v] of Object.entries(s.escorts||{}))lines.push('Lane '+k+' · '+v.map(f=>f.count+(f.mission==='cap'?' escort':' suppression')).join(' · '))
      }
    }else if(c.phase==='harbour'){
      lines.push('Engineers can change one level at a port this stage or sweep mines.')
    }else if(c.side==='axis'){
      if(c.phase==='coastal')lines.push('Spend 5 CP to load or unload and 1 CP per sea hex. Each ship carries one type.')
      else lines.push(...s.lastUnloaded)
      if(s.menu?.ship){
        const ship=s.ships.find(x=>x.id===s.menu.ship)
        if(ship)lines.push('Ship '+ship.id+' · '+ship.cp+' CP · '+(ship.amount?ship.amount+' '+ship.kind:'empty'))
        if(s.menu.transfer)lines.push('Selected '+s.menu.qty+' '+s.menu.kind+' · '+format(weight(s.menu.kind)*s.menu.qty))
      }
    }else lines.push('Cairo supplies are unlimited. Dispatch trucks in logistics.')
    lines.push(s.ports.filter(p=>p.owner===c.side&&['Tobruk','Benghazi','Tripoli','Alexandria','Mersa Matruh'].includes(p.name))
      .map(p=>p.name+' '+efficiency(p)+'/'+p.max).join(' · ')||'No major supply ports held.')
    return lines
  }
  function validate(s){
    check(s&&Array.isArray(s.ports)&&Array.isArray(s.ships)&&Array.isArray(s.sailing)&&Array.isArray(s.production),'Malformed naval state.')
    const expected=create({group:1})
    check(s.ports.length===expected.ports.length&&s.ships.length===4,'Missing port or ship.')
    check(typeof s.bizerta==='boolean'&&int(s.bizertaRoll)&&s.bizertaRoll<=12,'Invalid activation.')
    if(s.recovered!==undefined)check(int(s.recovered)&&s.recovered<=336,'Invalid port recovery date.')
    for(const [i,p] of s.ports.entries()){
      const template=expected.ports[i]
      check(['axis','cw'].includes(p.owner)&&['hex','name','max','tons'].every(k=>template[k]===p[k])&&
        JSON.stringify(p.hexes)===JSON.stringify(template.hexes),'Invalid port.')
      check(['blocked','mines','damage','hit','worked','usageStage','used'].every(k=>int(p[k]))&&p.blocked+p.damage+p.mines<=p.max,'Invalid port efficiency.')
      if(p.workers!==undefined)check(Array.isArray(p.workers)&&p.workers.length<=2&&p.workers.every(id=>typeof id==='string'&&!!id),'Invalid port workers.')
    }
    for(const [i,ship] of s.ships.entries()){
      check(ship.id===expected.ships[i].id&&ship.cp>=0&&ship.cp<=50&&int(ship.cp*2)&&portAt(s,ship.hex)&&int(ship.amount),'Invalid coastal ship.')
      check(ship.amount?loads.includes(ship.kind)&&weight(ship.kind)*ship.amount<=shipTons[ship.id]*24:ship.kind===null,'Invalid hold.')
      if(ship.to)check(portAt(s,ship.to)&&ship.remaining>0&&ship.travelled>0&&int(ship.remaining*2)&&int(ship.travelled*2),'Invalid voyage.')
    }
    function verifyOrder(o){
      check(int(o.lane)&&o.lane>=1&&o.lane<=6&&[1,2,3].includes(o.stage)&&o.cargo&&
        Object.entries(o.cargo).every(([k,v])=>(goods.includes(k)||replacement(k)?.side==='axis'&&!replacement(k).local)&&int(v))&&mass(o.cargo)<=50000*24,'Invalid manifest.')
    }
    if(s.rates!==undefined){
      const printed=printedRates()
      check(Array.isArray(s.rates)&&s.rates.length===printed.length&&s.rates.every(r=>typeof r==='string'&&/^[A-G]$/.test(r))&&
        s.rates.slice().sort().join('')===printed.sort().join('')&&separated(s.rates),'Invalid shipping calendar.')
    }
    for(const [key,p] of Object.entries(s.scheduled)){
      check(int(p.turn)&&p.turn>0&&String(p.turn)===key&&level(p.turn,s)===p.rate&&int(p.die)&&p.die>0&&p.die<=6&&
        tonnage(p.rate,p.die)===p.tons&&Array.isArray(p.orders)&&typeof p.sealed==='boolean','Invalid shipping allocation.')
      p.orders.forEach(verifyOrder)
      check(sum(p.orders,x=>mass(x.cargo))<=p.tons*24,'Shipping limit exceeded.')
    }
    s.sailing.forEach(verifyOrder)
    for(const k of ['scheduled','stamps','reports','raids','patrols','truckTotal'])check(s[k]&&typeof s[k]==='object'&&!Array.isArray(s[k]),'Invalid '+k+'.')
    const laneKey=k=>/^[1-6]$/.test(k)
    for(const [k,v] of Object.entries(s.reports))
      check(laneKey(k)&&['missed','empty','small','medium','large'].includes(v),'Invalid search report.')
    for(const [k,v] of Object.entries(s.raids))
      check(laneKey(k)&&v===true&&['small','medium','large'].includes(s.reports[k]),'Invalid bombing report.')
    const reserved=new Set()
    for(const [k,flights] of Object.entries(s.patrols)){
      check(laneKey(k)&&Array.isArray(flights),'Invalid cover order.')
      for(const f of flights){
        check(typeof f.id==='string'&&f.id.length>0&&int(f.count)&&f.count>0&&f.count<=12&&!reserved.has(f.id),'Invalid cover allocation.')
        reserved.add(f.id)
      }
    }
    if(s.escorts!==undefined){
      check(s.escorts&&typeof s.escorts==='object'&&!Array.isArray(s.escorts),'Invalid fighter orders.')
      const pilots=new Set()
      for(const [k,flights] of Object.entries(s.escorts)){
        check(laneKey(k)&&!s.raids[k]&&['small','medium','large'].includes(s.reports[k])&&Array.isArray(flights)&&flights.length,'Invalid fighter mission.')
        for(const f of flights){
          check(typeof f.id==='string'&&f.id.length&&int(f.count)&&f.count>0&&f.count<=18&&!pilots.has(f.id)&&['cap','suppress'].includes(f.mission),'Invalid fighter assignment.')
          pilots.add(f.id)
        }
      }
    }
    for(const [k,v] of Object.entries(s.stamps))
      check(/^(end-)?(convoys|arrivals|harbour|coastal)-(axis|cw)$/.test(k)&&int(v)&&v<=336,'Invalid shipping phase.')
    if(s.menu!==null){
      const m=s.menu
      if(m.ship){
        check(s.ships.some(x=>x.id===m.ship),'Invalid ship selection.')
        if(m.transfer)check(['embark','discharge'].includes(m.transfer)&&loads.includes(m.kind)&&int(m.qty)&&
          m.qty*weight(m.kind)<=shipTons[m.ship]*24,'Invalid cargo selection.')
      }
      else if(m.support)check(int(m.support)&&laneKey(m.support)&&!s.raids[m.support]&&['small','medium','large'].includes(s.reports[m.support]),'Invalid fighter target.')
      else if(m.calendar)check(m.calendar===true&&(m.month===undefined||int(m.month)&&m.month<printedRates().length),'Invalid month selection.')
      else{
        check(int(m.turn)&&s.scheduled[m.turn]&&!s.scheduled[m.turn].sealed,'Invalid plan selection.')
        if(m.lane!==undefined)check(int(m.lane)&&m.lane>=1&&m.lane<=6,'Invalid lane selection.')
        if(m.stage!==undefined)check(m.lane&&[1,2,3].includes(m.stage),'Invalid stage selection.')
      }
    }
    for(const k of trucks)check(int(s.truckTotal[k]),'Invalid production.')
    for(const p of s.production)check(trucks.includes(p.kind)&&int(p.due)&&int(p.count),'Invalid truck orders.')
    check(Array.isArray(s.lastUnloaded)&&s.lastUnloaded.every(x=>typeof x==='string'),'Invalid delivery receipt.')
    return true
  }
  globalThis.SandConvoys=Object.freeze({create,begin,finish,closeStage,options,act,summary,validate,ports,damage,lanes,airDistance,builders,forecast,distance})
})()
