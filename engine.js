// Sandfront | Deterministic rules shared by the browser, CLI and model bridge.
(() => {
  'use strict';
  const SIDES = ['axis','allies'], turns=18, orders=7;
  const other = side => side === 'axis' ? 'allies' : 'axis';
  const label = side => side === 'axis' ? 'Axis' : 'Allies';
  const code = (c,r) => String.fromCharCode(65+c)+(r+1);
  const coast = [3,2,2,2,3,3,3,4,4,4,4,4,4,3];
  const road = 'A4 B3 C3 D3 D4 E4 F4 G4 H5 I5 J5 K5 L5 M5 N5 N4'.split(' ');
  const hexes = {}, sites = {}, neighbors = {};
  for (let c=0;c<14;c++) for(let r=coast[c];r<10;r++){
    const id = code(c,r);
    hexes[id]={id,c,r,terrain:'sand',road:road.includes(id),vp:0,base:null};
  }
  for (const [type,positions] of Object.entries({
    ridge:'A5 B5 C4 C5 E6 H7 I7 J8 M8 N8 M9',
    rough:'B4 D5 D7 E7 G6 G9 I6 J6 K8 L7 N7 A9 B9',
    dune:'A7 B7 B8 C10 D10 E9 H9 H10 I10 K6 L9 L10 N10'
  })) for (const p of positions.split(' ')) hexes[p].terrain=type;
  function site(id,name,vp,side,port=false,base=null){
    sites[id]=side;
    Object.assign(hexes[id],{name,vp,port,base});
  }
  site('A4','Benghazi',0,'axis',true,'axis');
  site('D3','Derna',2,'axis',true);
  site('F4','Gazala',2,'axis');
  site('H5','Tobruk',2,'allies',true);
  site('J5','Bardia',1,'allies');
  site('L5','Mersa Matruh',1,'allies',true);
  site('N4','Alexandria',0,'allies',true,'allies');
  site('F8','Bir Hakeim',1,null);
  function distance(a,b){
    const h=hexes[a], k=hexes[b];
    const dx=(h.c+(h.r&1)/2)-(k.c+(k.r&1)/2), dy=Math.abs(h.r-k.r);
    return Math.max(dy,Math.abs(dx)+dy/2);
  }
  for(const a in hexes) neighbors[a]=Object.keys(hexes).filter(b=>distance(a,b)===1);
  const adjacent = id => neighbors[id];
  const types={
    armor:    {name:'Armour',    attack:5,mp:5,range:1},
    infantry: {name:'Infantry',  attack:4,mp:3,range:1},
    motor:    {name:'Motorised', attack:4,mp:6,range:1},
    guns:     {name:'Artillery', attack:4,mp:3,range:3}
  };
  const cover={sand:0,dune:0,rough:1,ridge:2};
  const formations = [
    ['X1','15th Panzer','armor','E5'],['X2','21st Panzer','armor','E7'],
    ['X3','Ariete','armor','C7'],['X4','90th Light','motor','D4'],
    ['X5','Trieste','infantry','B5'],['X6','Brescia','infantry','F4'],
    ['X7','Afrika Artillery','guns','D6'],
    ['B1','7th Armoured','armor','H6'],['B2','1st Armoured','armor','I8'],
    ['B3','22nd Armoured','armor','K6'],['B4','7th Motor','motor','L6'],
    ['B5','1st South African','infantry','H5'],['B6','Free French','infantry','G7'],
    ['B7','Royal Artillery','guns','I7']
  ];
  function newGame(seed=1942){
    if(!Number.isInteger(seed)||seed<1||seed>2147483647) throw Error('Seed must be an integer from 1 to 2147483647.');
    const units=formations.map(([id,name,type,at])=>({id,name,type,at,side:id[0]==='X'?'axis':'allies',hp:10,moved:false,dug:false,done:false}));
    const stock=()=>({fuel:14,ammo:12,supply:10});
    const s={version:1,seed,rng:seed,turn:1,side:'axis',cp:orders,airUsed:false,weather:'Clear',
      pool:{axis:stock(),allies:stock()},owner:{...sites},score:{axis:0,allies:0},units,history:[],log:[],over:null};
    log(s,'command','Axis has the initiative. Take Bir Hakeim or push east to Tobruk.');
    return s;
  }
  function log(s,kind,text){ s.log.push({turn:s.turn,side:s.side,kind,text}); }
  function draw(s,n){s.rng=(Math.imul(1664525,s.rng)+1013904223)>>>0;return Math.floor(s.rng/4294967296*n);}
  const unitAt=(s,id)=>s.units.find(u=>u.at===id);
  function zones(s,side){
    const z=new Set();
    for(const u of s.units) if(u.side!==side) for(const n of adjacent(u.at)) z.add(n);
    return z;
  }
  // Multi-source shortest paths. Contested empty ground is an endpoint, never a relay.
  function supplyMap(s,side){
    const costs={},z=zones(s,side),held=new Map(s.units.map(u=>[u.at,u.side]));
    const queue=Object.keys(s.owner).filter(p=>s.owner[p]===side&&hexes[p].port);
    for(const p of queue) costs[p]=0;
    for(let i=0;i<queue.length;i++){
      const p=queue[i];
      if(costs[p] && z.has(p) && !held.has(p)) continue;
      for(const n of adjacent(p)){
        if(held.get(n)===other(side)) continue;
        const cost=costs[p]+(hexes[n].terrain==='sand'?1:2);
        if(cost<=6 && !(costs[n]<=cost)){costs[n]=cost;queue.push(n);}
      }
    }
    return new Set(Object.keys(costs));
  }
  const supplied = (s,u) => supplyMap(s,u.side).has(u.at);
  const mp = (s,u,linked=supplied(s,u)) => Math.max(2,types[u.type].mp-(s.weather==='Sandstorm'?2:0)-(linked?0:2));
  const moveCost = h=>h.road?1:h.terrain==='sand'?2:3;
  function movement(s,u,linked,zone,occupied){
    const limit=mp(s,u,linked), open=[u.at], seen={[u.at]:{cost:0,path:[]}};
    for(let i=0;i<open.length;i++){
      const p=open[i];
      if(p!==u.at && (zone.has(p) || (p in s.owner && s.owner[p]!==s.side))) continue;
      for(const n of adjacent(p)){
        if(occupied.has(n)) continue;
        const cost=seen[p].cost+moveCost(hexes[n]);
        if(cost>limit || seen[n]?.cost<=cost) continue;
        seen[n]={cost,path:seen[p].path.concat(n)}; open.push(n);
      }
    }
    delete seen[u.at];
    return Object.entries(seen).map(([to,{cost,path}])=>{
      const fuel=u.type==='infantry'?0:Math.ceil(cost/2)+(s.weather==='Heat'?1:0);
      return {kind:'move',to,cost,path,fuel};
    });
  }
  function combat(s,u,v,linked){
    const ranged=u.type==='guns', h=hexes[v.at];
    const support=ranged?0:Math.min(2,s.units.filter(w=>w!==u&&w.side===u.side&&distance(w.at,v.at)===1).length);
    const protection=(v.dug?2:0)+cover[h.terrain]+(h.name?1:0);
    const loss=Math.floor((10-u.hp)/3);
    const attack=types[u.type].attack+support-loss-(linked?0:1)-(s.weather==='Sandstorm'?1:0);
    const damage=Math.max(1,attack-(ranged?Math.floor(protection/2):protection));
    const counter=ranged?0:Math.max(1,(v.type==='armor'?3:v.type==='guns'?1:2)-Math.floor((10-v.hp)/4)-(u.dug?1:0));
    return {kind:ranged?'fire':'attack',to:v.at,ammo:ranged?2:1,damage,counter,support,protection};
  }
  function legal(s){
    if(s.over) return [];
    const out=[],side=s.side,stock=s.pool[side];
    function add(unit,a){
      if((a.fuel||0)>stock.fuel||(a.ammo||0)>stock.ammo||(a.supply||0)>stock.supply) return;
      const id=[unit,a.kind,a.to].filter(Boolean).join('.');
      out.push({id,unit,fuel:0,ammo:0,supply:0,...a});
    }
    if(s.cp>0){
      const supply=supplyMap(s,side), zone=zones(s,side),occupied=new Set(s.units.map(u=>u.at));
      const enemy=s.units.filter(u=>u.side!==side), own=s.units.filter(u=>u.side===side);
      for(const u of own){
        if(u.done) continue;
        const linked=supply.has(u.at);
        if(!u.moved){
          for(const a of movement(s,u,linked,zone,occupied)) add(u.id,a);
          if(!u.dug) add(u.id,{kind:'dig'});
          if(linked&&u.hp<10) add(u.id,{kind:'refit',supply:2});
        }
        if(u.moved&&u.type==='guns') continue;
        const range=u.type==='guns'&&s.weather==='Sandstorm'?2:types[u.type].range;
        for(const v of enemy) if(distance(u.at,v.at)<=range) add(u.id,combat(s,u,v,linked));
      }
      if(!s.airUsed&&s.weather!=='Sandstorm') for(const v of enemy)
        if(own.some(w=>distance(w.at,v.at)<=3)) add(null,{kind:'air',to:v.at,damage:3,counter:0,ammo:2,fuel:2});
    }
    add(null,{kind:'end'});
    return out;
  }
  function finish(s,winner,reason){
    s.over={winner,reason};
    log(s,'victory',(winner==='draw'?'Draw':label(winner)+' victory')+' · '+reason);
  }
  function take(s,u){
    if(!(u.at in s.owner)||s.owner[u.at]===u.side) return;
    s.owner[u.at]=u.side;
    const site=hexes[u.at];
    log(s,'capture',label(u.side)+' secured '+site.name+'.');
    if(site.base) finish(s,u.side,site.name+' captured');
  }
  function losses(s,u,n){
    const actual=Math.min(n,u.hp);
    u.hp-=actual;
    if(!u.hp){
      s.units.splice(s.units.indexOf(u),1);
      s.score[other(u.side)]+=2;
      log(s,'loss',u.name+' destroyed. +2 VP to '+label(other(u.side))+'.');
    }
    return actual;
  }
  function check(s){
    if(s.over) return;
    for(const side of SIDES) if(!s.units.some(u=>u.side===side))
      return finish(s,other(side),'Opposing army eliminated');
  }
  function income(s,side){
    const extra=Object.keys(s.owner).filter(p=>s.owner[p]===side&&hexes[p].port&&!hexes[p].base).length;
    return {fuel:5,ammo:4,supply:3+extra};
  }
  const rate=(s,side)=>Object.keys(s.owner).reduce((sum,p)=>sum+(s.owner[p]===side?hexes[p].vp:0),0);
  function pass(s){
    if(s.side==='allies'){
      for(const side of SIDES) s.score[side]+=rate(s,side);
      log(s,'score','Objectives scored · Axis '+s.score.axis+' / Allies '+s.score.allies+' VP.');
      if(s.turn===turns){
        const diff=s.score.axis-s.score.allies;
        return finish(s,diff===0?'draw':diff>0?'axis':'allies','Campaign completed · '+s.score.axis+' to '+s.score.allies+' VP');
      }
      s.turn++;
      s.weather=['Clear','Clear','Clear','Heat','Heat','Sandstorm'][draw(s,6)];
    }
    s.side=other(s.side);s.cp=orders;s.airUsed=false;
    const supply=supplyMap(s,s.side);
    const replenish=income(s,s.side);
    if(s.turn>1) for(const k in replenish) s.pool[s.side][k]=Math.min(18,s.pool[s.side][k]+replenish[k]);
    log(s,'command',label(s.side)+' command · '+s.weather+' conditions. Seven orders available.');
    for(const u of [...s.units]) if(u.side===s.side){
      u.done=false;u.moved=false;
      if(!supply.has(u.at)){
        log(s,'supply',u.name+' isolated at '+u.at+'. Lost 1 strength.');
        losses(s,u,1);
      }
    }
    check(s);
  }
  function apply(state,id){
    const a=legal(state).find(a=>a.id===id);
    if(!a) throw Error('Illegal order: '+String(id).slice(0,70));
    const s={...state,units:state.units.map(u=>({...u})),pool:{axis:{...state.pool.axis},allies:{...state.pool.allies}},
      owner:{...state.owner},score:{...state.score},log:state.log.slice(),history:state.history.concat(id)};
    if(a.kind==='end'){ pass(s);return s; }
    s.cp--;
    for(const k of ['ammo','supply','fuel']) s.pool[s.side][k]-=a[k];
    const u=s.units.find(u=>u.id===a.unit);
    if(a.kind==='move'){
      log(s,'move',u.name+' moved '+u.at+' → '+a.to+(a.fuel?' · −'+a.fuel+' fuel.':'.'));
      u.at=a.to;u.moved=true;u.dug=false;u.done=u.type==='guns';
      take(s,u);
    } else if(a.kind==='dig'){
      u.dug=true;u.done=true; log(s,'dig',u.name+' dug in at '+u.at+'.');
    } else if(a.kind==='refit'){
      const gain=Math.min(3,10-u.hp);u.hp+=gain;u.done=true;
      log(s,'refit',u.name+' refitted · +'+gain+' strength.');
    } else {
      const v=unitAt(s,a.to);
      const hit=Math.min(v.hp,Math.max(1,a.damage+draw(s,3)-1));
      const back=hit===v.hp?0:Math.min(a.counter,u?.hp||0);
      log(s,a.kind,(u?u.name:'Air strike')+' → '+v.name+' at '+a.to+' · −'+hit+' strength'+(back?', −'+back+' in return':'')+'.');
      losses(s,v,hit);
      if(u){
        u.done=true;
        if(back) losses(s,u,back);
        if(!v.hp && a.kind==='attack'){
          u.at=a.to;u.dug=false;take(s,u);
        }
      }else s.airUsed=true;
      check(s);
    }
    return s;
  }
  function replay(seed,ids){
    if(!Array.isArray(ids)||ids.length>turns*2*(orders+1)||ids.some(id=>typeof id!=='string'||id.length>24)) throw Error('Invalid order history.');
    return ids.reduce(apply,newGame(seed));
  }
  // Reconstruct saves from legal orders to avoid trusting edited balances, positions or text.
  function sameValue(expected,actual){
    if(expected===actual)return true;
    if(!expected||!actual||typeof expected!=='object'||typeof actual!=='object')return false;
    if(Array.isArray(expected)!==Array.isArray(actual))return false;
    const keys=Object.keys(expected);
    return keys.length===Object.keys(actual).length&&keys.every(k=>Object.hasOwn(actual,k)&&sameValue(expected[k],actual[k]));
  }
  function validate(s){
    if(!s||s.version!==1) throw Error('Not a Sandfront v1 save.');
    const canonical=replay(s.seed,s.history);
    if(!sameValue(canonical,s)) throw Error('Save does not match its order history.');
    return true;
  }
  function brief(s){
    const list=legal(s), maps=Object.fromEntries(SIDES.map(side=>[side,supplyMap(s,side)]));
    return {ply:s.history.length,turn:s.turn,last:turns,side:s.side,cp:s.cp,weather:s.weather,over:s.over,score:s.score,pool:s.pool,
      goal:'Capture enemy HQ or eliminate enemy. Otherwise most VP after 18 rounds. Sites score after Allies, kills +2 VP. End with end. Each other ID costs 1 CP. Move once then may attack except guns. Other unit actions finish that unit.',
      map:'Odd numbered rows unshifted, even rows offset half east. West A to east N, north 1 to south 10. First land row A..N: '+coast.map(x=>x+1).join(',')+'. Road '+road.join(' ')+'.',
      siteKey:'hex, VP per round or HQ, owner, port (supply source) or land',sites:Object.entries(s.owner).map(([p,side])=>[p,hexes[p].base?'HQ':hexes[p].vp,side,hexes[p].port?'port':'land']),
      unitKey:'id type hex hp/10 status. X=axis B=allies. Isolated loses 1 each own start. Dig gives cover. Refit +3 HP for 2 supply.',
      units:s.units.map(u=>[u.id,u.type,u.at,u.hp,[u.dug?'dug':'',u.done?'done':u.moved?'moved':'',maps[u.side].has(u.at)?'':'isolated'].filter(Boolean).join(' ')]),
      costs:'Moves listed with fuel, cover, destination currently in supply (1/0). Attacks list damage (+/-1 min 1), return (zero if kill). Ammo: attack 1, fire 2, air 2 + 2 fuel. Air once. Attack kill advances.',
      legal:list.map(a=>a.id),
      moves:list.filter(a=>a.kind==='move').map(a=>[a.id,a.fuel,cover[hexes[a.to].terrain]+(hexes[a.to].name?1:0),+maps[s.side].has(a.to)]),
      attacks:list.filter(a=>a.damage).map(a=>[a.id,a.damage,a.counter]),
      recent:s.log.slice(-3).map(e=>e.text)};
  }
  // Keep the standard CLI schema for scripts. In model prompts attach each
  // cost or forecast to its action ID, so the ID only needs to appear once.
  function modelBrief(s){
    const {legal:ids,moves,attacks,...data}=brief(s);
    const table=Object.fromEntries(ids.map(id=>[id,[]]));
    for(const [id,...values] of [...moves,...attacks])table[id]=values;
    return {...data,legal:table};
  }
  function batchIds(s,batch){
    if(Array.isArray(batch))return batch;
    if(!batch||typeof batch!=='object')throw Error('Expected a JSON object containing ids.');
    for(const [key,value] of Object.entries({side:s.side,turn:s.turn,ply:s.history.length})){
      if(Object.hasOwn(batch,key)&&batch[key]!==value)throw Error('Stale '+key+'. Read the current brief.');
    }
    return batch.ids;
  }
  function applyBatch(s,batch){
    const ids=batchIds(s,batch);
    if(!Array.isArray(ids)||!ids.length||ids.length>orders+1)
      throw Error('Give 1 to '+(orders+1)+' action IDs from one side turn.');
    let next=s;
    for(const [i,id] of ids.entries()){
      if(next.side!==s.side||next.turn!==s.turn||next.over)
        throw Error('Action '+(i+1)+' comes after the side turn or game ended.');
      if(typeof id!=='string'||!legal(next).some(a=>a.id===id))
        throw Error('Action '+(i+1)+' is illegal in sequence. Check the current legal IDs.');
      next=apply(next,id);
    }
    return next;
  }
  globalThis.Sand={turns,orders,hexes,types,coast,road,cover,adjacent,distance,unitAt,mp,moveCost,other,label,rate,income,supplyMap,supplied,newGame,legal,apply,validate,replay,brief,modelBrief,batchIds,applyBatch};
})();

