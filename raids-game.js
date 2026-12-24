// Desert patrols in the combined land movement segment. The campaign owns
// native CP, hidden state, removal of patrols, dice and the transaction.
(() => {
  'use strict'
  const patrolKinds=['pipe','field','planes','dump','convoy']
  const day=c=>(c.turn-1)*3+c.stage
  const month=t=>Math.floor((t+1)/4)
  const chart=id=>globalThis.SimData.tables_01.tables.find(t=>t.id===id)
  const rule=id=>globalThis.SimData['sandfront_rules_25-32'].rules.find(r=>r.id===id).params
  const hex=h=>typeof h==='string'&&/^[A-E]\d{4}$/.test(h)
  const xy=h=>{const r=+h.slice(1,3);return [33*(h.charCodeAt(0)-65)+(+h.slice(3))-Math.ceil(r/2),r]}
  function adjacent(h,target){
    if(!hex(target))return false
    const [x,y]=xy(h),[u,v]=xy(target)
    return Math.max(Math.abs(x-u),Math.abs(y-v),Math.abs(x+y-u-v))<=1
  }
  const boards=new WeakMap()
  function city(c,h){
    const tiles=c.map?.hexes
    if(!Array.isArray(tiles))return false
    if(!boards.has(tiles))boards.set(tiles,new Set(tiles.filter(t=>t.terrain==='major-city'||t.settlement==='major-city').map(t=>t.id)))
    return boards.get(tiles).has(h)
  }
  const sas=p=>p.side==='cw'&&p.kind==='combat'&&p.toe>0&&(p.id==='unit:cw:sas'||/\bSAS\b|Special Air Service/i.test([p.abbreviation,p.name].join(' ')))
  const record=c=>c.raids||{}
  const used=(c,p,h,kind)=>record(c).stage===day(c)&&record(c).used.some(x=>
    x.piece===p.id&&x.kind===kind&&(x.hex===h||kind==='pipe'))
  function mark(c,p,h,kind){
    const r=c.raids
    if(kind==='sas'){r.sas=day(c);return}
    if(r.stage!==day(c)){r.stage=day(c);r.used=[]}
    r.used.push({piece:p.id,hex:h,kind})
    if(kind==='field'){
      if(r.turn!==c.turn){r.turn=c.turn;r.fields=[]}
      r.fields.push(h)
    }
  }
  function availableSas(c){
    const previous=record(c).sas
    return !previous||day(c)-previous>=rule('27.87').min_stages_between&&month(c.turn)!==month(Math.ceil(previous/3))
  }
  function lose(c,p,h){
    c.effect({kind:'lose-raider',piece:p.id,amount:1})
    c.emit(h+' · '+(p.abbreviation||p.id)+' patrol eliminated.')
  }
  function depot(c,p,enemy,h,guard){
    const target=c.logistics[enemy],guarded=guard>=0,limits=rule('27.55')
    if(guarded){
      const check=c.roll(6)+c.roll(6)
      c.emit(h+' · guard roll '+check+' vs '+guard+' raw defence (§27.55).')
      if(check<=guard){lose(c,p,h);return}
    }
    const die=c.roll(6)
    if(guarded&&limits.guarded_eliminated_on.includes(die)){lose(c,p,h);return}
    if(target.dummies.includes(h)){
      target.dummies=target.dummies.filter(x=>x!==h)
      c.emit(h+' · roll '+die+' · dummy dump revealed (§27.56).')
      return
    }
    const hit=limits.success_on.includes(die)
    const lost=hit?SandLogistics.damage(c,enemy,h,limits.loss_pct):0
    c.emit(h+' · roll '+die+' · supply dump confirmed · '+(hit?lost+' supply points destroyed':'no damage')+' (§27.55).')
  }
  function aircraft(c,p,enemy,h,kind,model){
    if(kind==='sas'){
      const die=c.roll(6),pct=chart('27.93').rows[die-1][1]
      const lost=SandAir.raidDamage(c,enemy,h,'sas',null,pct)
      c.emit(h+' · SAS roll '+die+' · '+pct+'% of each model · '+lost+' aircraft destroyed (§27.86).')
      return
    }
    if(kind==='field'||kind==='both'){
      const die=c.roll(6),hit=rule('27.53').success_on.includes(die)
      const status=hit?'capacity reduced to '+SandAir.raidDamage(c,enemy,h,'field'):'no damage'
      c.emit(h+' · airfield roll '+die+' · '+status+' (§27.53).')
    }
    if(kind==='planes'||kind==='both'){
      const die=c.roll(6),limits=rule('27.54')
      const lost=limits.success_on.includes(die)?SandAir.raidDamage(c,enemy,h,'planes',model,limits.loss_pct_min):0
      c.emit(h+' · aircraft roll '+die+' · '+lost+' grounded aircraft destroyed (§27.54).')
      if(limits.raider_eliminated_on.includes(die))lose(c,p,h)
    }
  }
  // The standing defender preference chooses the protected class first.
  // The patrol then picks a load from the exposed truck class.
  function exposed(s,h){
    const trucks=s.trucks.filter(t=>t.hex===h&&t.count>0&&!t.attached&&!t.rider&&!t.transit&&!t.abandoned)
    const priority=s.protectTrucks||'riders'
    const protects=t=>priority===t.type||priority==='riders'&&t.rider||t.cargo?.[priority]>0
    const chosen=trucks.find(t=>!protects(t))||trucks[0]
    return chosen?trucks.filter(t=>t.type===chosen.type):[]
  }
  function choices(c){
    const v=c.view,r=record(c),out=[]
    if(!v||v.over||v.pending||v.clock?.phase!=='movement-combat'||v.clock.segment!=='movement'||
      !['axis','cw'].includes(c.side)||v.to_act!==c.side||!c.raidAllowed||!c.raidGuard)return out
    const enemy=c.side==='axis'?'cw':'axis',stock=c.logistics[enemy]
    for(const p of Object.values(v.pieces)){
      const origin=p.location?.hex,commandos=sas(p)
      if(p.side!==c.side||!hex(origin)||(!commandos&&p.kind!=='raider'))continue
      const allowed=new Map()
      const may=cp=>{
        if(!allowed.has(cp))allowed.set(cp,!!c.raidAllowed(p.id,cp))
        return allowed.get(cp)
      }
      if(!may(commandos?3:5))continue
      const add=(kind,h,label,info,cp,priority,run,key=null)=>{
        if(!may(cp))return
        const id=[p.id,kind,h,...(key==null?[]:[key])].join('.')
        const title=(p.abbreviation||p.name||p.id)+' · '+label
        const detail=h+' · '+cp+' CP · '+info
        out.push({id,title,detail,hex:h,piece:p.id,priority,run:()=>{
          c.effect({kind:'raid',piece:p.id,amount:cp})
          if(kind==='both'){mark(c,p,h,'field');mark(c,p,h,'planes')}
          else mark(c,p,h,kind)
          c.emit(title+' at '+h+' · '+cp+' CP.')
          run()
        }})
      }
      const h=origin
      if(commandos){
        if(availableSas(c)&&c.air.axis.bases[h]&&c.raidGuard(h,enemy)<0&&SandAir.raidTargets(c,enemy,h,true).models.length)
          add('sas',h,'Raid grounded aircraft','SAS · up to 50% of each model',rule('27.87').cp,9,
            ()=>aircraft(c,p,enemy,h,'sas'))
        continue
      }
      for(const target of new Set([...Object.keys(stock.dumps),...stock.dummies])){
        if(!adjacent(origin,target)||city(c,target)||stock.loose?.[target]||used(c,p,target,'dump'))continue
        const guard=c.raidGuard(target,enemy)
        const info=guard<0?'Unguarded · 1–2 destroys 10%':'Guards · exceed '+guard+' on two dice or lose patrol'
        add('dump',target,'Raid suspected dump',info,rule('27.55').cp,guard>6?0:4,
          ()=>depot(c,p,enemy,target,guard))
      }
      if(city(c,h)||c.raidGuard(h,enemy)>=0)continue
      if((stock.pipeline[h]||stock.pipe[h])&&!used(c,p,h,'pipe')){
        const limits=rule('27.52')
        add('pipe',h,'Cut water pipeline','1–4 destroys the pipe',limits.cp,7,()=>{
          const die=c.roll(6),ok=limits.success_on.includes(die)&&SandLogistics.breakPipe(c,enemy,h,true)
          c.emit(h+' · pipeline roll '+die+' · '+(ok?'water line cut':'no damage')+' (§27.52).')
        })
      }
      if(c.air[enemy].bases[h]){
        const target=SandAir.raidTargets(c,enemy,h)
        const field=target.field&&!(r.turn===c.turn&&r.fields.includes(h))
        const cost=rule('27.53').cp,planes=rule('27.54').cp
        if(field)add('field',h,'Sabotage airfield','1–2 reduces capacity by one',cost,6,
          ()=>aircraft(c,p,enemy,h,'field'))
        if(!used(c,p,h,'planes'))for(const type of target.models){
          const label='Raid '+type.name+' first',info='1–2 destroys 10% · 6 loses patrol'
          add('planes',h,label,info,planes,5,()=>aircraft(c,p,enemy,h,'planes',type.model),type.model)
          if(field)add('both',h,'Airfield + '+type.name,'Runway first · '+info,cost+planes,8,
            ()=>aircraft(c,p,enemy,h,'both',type.model),type.model)
        }
      }
      if(!used(c,p,h,'convoy'))for(const t of exposed(stock,h)){
        const limits=rule('27.58'),cargo=Object.keys(t.cargo||{}).filter(k=>t.cargo[k]>0).join(', ')||'empty'
        add('convoy',h,'Raid '+t.type+' trucks',t.id+' · '+cargo+' · 1–2 destroys one truck point',limits.cp,3,()=>{
          const die=c.roll(6),lost=limits.success_on.includes(die)?SandLogistics.raidTruck(c,enemy,t.id):0
          c.emit(h+' · convoy roll '+die+' · '+lost+' truck points lost with cargo (§27.58).')
        },t.id)
      }
    }
    return out
  }
  function options(c){return choices(c).map(({run,...o})=>o)}
  function act(c,id){
    const o=choices(c).find(x=>x.id===id)
    if(!o)throw Error('Unavailable raid (§27)')
    o.run()
  }
  function validate(r){
    const time=n=>Number.isSafeInteger(n)&&n>0&&n<=333
    if(!r||typeof r!=='object'||Array.isArray(r)||Object.keys(r).some(k=>!['sas','stage','used','turn','fields'].includes(k))||
      'sas' in r&&!time(r.sas))throw Error('Invalid raiding calendar')
    if('turn' in r||'fields' in r){
      if(!time(r.turn)||r.turn>111||!Array.isArray(r.fields)||!r.fields.every(hex)||new Set(r.fields).size!==r.fields.length)
        throw Error('Invalid airfield raid ledger')
    }
    if('stage' in r||'used' in r){
      const seen=new Set()
      if(!time(r.stage)||!Array.isArray(r.used))throw Error('Invalid raiding stage')
      for(const x of r.used){
        if(!x||!patrolKinds.includes(x.kind)||typeof x.piece!=='string'||!x.piece.length||x.piece.length>160||!hex(x.hex))
          throw Error('Invalid patrol entry')
        const key=JSON.stringify([x.piece,x.kind,x.kind==='pipe'?'':x.hex])
        if(seen.has(key))throw Error('Duplicate patrol entry')
        seen.add(key)
      }
    }
    return true
  }
  globalThis.SandRaids={options,act,validate}
})()
