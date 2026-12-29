// Compact decision support for the local cna-web Game. The front end and
// terminal share these suggestions. The engine owns validation and resolution.
(() => {
  'use strict';
  const parse = JSON.parse, encode = JSON.stringify;
  const at = p => p?.location?.hex;
  const unit = p => p.kind === 'combat' || p.kind === 'hq';
  const label = p => p?.abbreviation || p?.name || p?.id || '?';
  const list = a => [...new Set(a)].slice(0, 5).join(', ');
  const sample = a => [...new Set([a[0], a[Math.floor(a.length/2)], a.at(-1)].filter(Boolean))];
  const cached = new WeakMap();
  // Coordinates match the 33-column sheet seams used by land/src/geom.ts.
  const coordinates = new Map();
  function location(h) {
    if (!coordinates.has(h)) {
      const y = +h.slice(1,3), x = 33*(h.charCodeAt(0)-65) + +h.slice(3);
      coordinates.set(h,[x - Math.ceil(y/2), y]);
    }
    return coordinates.get(h);
  }
  function distance(a,b) {
    if (a===b) return 0;
    if (!a || !b || a[0]==='M' || b[0]==='M') return 500;
    const [x,y]=location(a), [u,v]=location(b);
    return Math.max(Math.abs(x-u),Math.abs(y-v),Math.abs(x+y-u-v));
  }
  const nearest = (h,hexes) => {
    let d=500;
    for(const x of hexes) if((d=Math.min(d,distance(h,x)))===0) break;
    return d;
  };
  // Cairo and Alexandria, where units withdraw (20.83).
  const rear=['E1730','E1829','E1830','E1930','E1931','E3613','E3714'];
  const majorCities=['A4827','C4321','C4807','E1430',...rear];
  const frontEast=['E3002','E2805','E2403'];
  const approaches={
    axis:['C4120','C3919','C3918','C3617','C4321','C4118','C3917','C4218','C4017','C4507','C4807','B4933','B4921','B5925','A4827','A1816'],
    cw:['D3701','D3702','D3703','D3704','D3714','C4131','C3926','C3721','E3613','E3714']
  };
  function setupChoices(v,p,hexes){
    const spec=p.location.pending, rule=spec.constraint || '';
    const supply=p.kind.includes('supply'), own=Object.values(v.pieces).filter(q=>q.side===p.side&&at(q));
    const taken=new Set(own.filter(q=>supply?q.kind.includes('supply'):q.kind===p.kind).map(at));
    const waypoints=[...approaches[p.side]];
    const alamein=v.scenario.endsWith('the-last-chance')||v.scenario.endsWith('the-long-retreat');
    if(alamein) waypoints.unshift(...(p.side==='axis'?['D3033','D2833','D2633','D3131','D3028','D3714']:
      /not within two/.test(rule)?['E3009','E3010']:frontEast));
    if(/not within two/.test(rule)) waypoints.unshift('E3009','E3010');
    if(/Italian infantry division/.test(rule)) waypoints.unshift(...own.filter(q=>q.kind==='hq'&&q.nation==='it'&&/Div/i.test(q.name)).map(at));
    if(v.scenario.includes('rommel')||v.scenario.includes('fox')||v.scenario.includes('short-campaign'))
      waypoints.unshift(...(p.side==='axis'?['A1816','A1716','A1715','A1714']:['A2021','A2629','A4827','B4921']));
    if(v.scenario.includes('crusader')) waypoints.unshift(...(p.side==='axis'?['B4933','B4432']:['C3532','C3419','C3721']));
    const legal=new Set(hexes);
    const parent=at(v.pieces[p.parent]);
    // "Together" blocks often contain three points. A hex already holding
    // supply can accept the first and leave the last permanently stranded.
    const priority=[parent,spec.within?.of,...waypoints].filter(h=>legal.has(h)&&
      !(supply && spec.together && hexes.length>1 && taken.has(h)));
    // Some placements have an additional prose constraint. Honour the
    // printed limits when the engine's list admits them and show the text.
    if(supply && !spec.together) priority.unshift(...priority.filter(h=>!taken.has(h)));
    if(!priority.length && hexes.length>3){
      const anchor=spec.within?.of || waypoints[0];
      let best=Infinity, first;
      for(const h of hexes) {
        const d=distance(h,anchor)+(taken.has(h)?(spec.together?999:3):0);
        if(d<best){best=d; first=h}
      }
      priority.push(first);
    }
    const answer=[...new Set([...priority,...sample(hexes)])].filter(h=>
      !(supply && spec.together && hexes.length>1 && taken.has(h)));
    return answer.slice(0,4);
  }
  // High-value locations from the scenario victory records, in priority
  // order. The final report, including supply tests, is the engine's.
  function objectives(v) {
    const axis=v.to_act==='axis';
    switch(v.scenario.replace(/^scenario:/,'')) {
      case 'grazianis-offensive':
        return axis ? ['C4131','C4021','C3019','C1014','D3714','C0127','E3613','E1730']
          : ['C4021','C3922','C0127','C4321','C3019','C3618','C4807'];
      case 'italian-campaign': return ['D3714','C4807','A4827','B5925','A2629','A2021','C1014','C0127'];
      case 'rommels-arrival': return ['C4807','C4321','A4827','D3714'];
      case 'operation-crusader': return ['C4807','C4321','C4021','C3922','C3019','C4131','C1014','C0127','C4020'];
      case 'the-last-chance': return axis ? ['E3613','E3714','E3002'] : ['D3001','D3714','E3613'];
      case 'the-long-retreat': return ['C4807','C4321','A4827','B5925','D3714','A1816','A2109'];
      default: return ['C4807','C4321','D3714','A4827','C4131','C4021','B5925','C0127','C1014','B0513'];
    }
  }
  function goal(v) {
    const axis=v.to_act==='axis';
    switch(v.scenario.replace(/^scenario:/,'')) {
      case 'grazianis-offensive': return axis
        ? 'Hold Sidi Barrani C4131, Sollum C4021, Fort Maddalena C3019 and Giarabub C1014 supplied from Tobruk. A supplied Alexandria or Cairo hex wins strategically.'
        : 'Hold Sollum C4021, Halfaya C3922 and Siwa C0127. Supplied Tobruk C4807 wins strategically. Trace to Cairo or Alexandria.';
      case 'rommels-arrival': return 'Secure Tobruk C4807, then Bardia C4321 and Benghazi A4827.';
      case 'the-last-chance': return axis ? 'Take Alexandria E3613/E3714 with a brigade, else maximize land TOE on sheet E.'
        : 'Deny Alexandria and push more TOE onto sheet D than Axis has on E.';
      case 'the-long-retreat': return axis ? 'Hold supplied ports, especially Tobruk C4807, Bardia C4321 and Benghazi A4827.'
        : 'Deny Axis supplied scoring positions, especially Tobruk C4807, Bardia C4321 and Benghazi A4827.';
      case 'italian-campaign': return axis ? 'Hold supplied Mersa Matruh D3714 and Tobruk C4807. Protect the link to Nofilia.'
        : 'Take supplied ports west to Benghazi A4827. Cut Axis routes to Nofilia.';
      default: return 'Secure supplied objectives, especially Tobruk C4807 and Bardia C4321. Protect supply and preserve cohesion.';
    }
  }
  // Trucks can end a delivery far from the stock needed for the next
  // trip. Only return empty trucks on routes already quoted by the engine.
  function convoyChoice(v,commands,positive){
    const stock=new Map(v.field.markers.map(m=>[m.hex,m]));
    if(positive.length){
      // Native dispatch prices the next water issue, including how much the
      // carrier consumes. Keep its best emergency ahead of the usual local
      // objective heuristic, even outside the four-hex screen.
      const rescue=positive.filter(x=>x.id.startsWith('run-') && x.id.endsWith('-water') &&
        x.priority>=10 && x.priority<20).sort((a,b)=>b.priority-a.priority)[0];
      if(rescue) return rescue;
      // Relieve a dry or short garrison first. At an objective already
      // supplied with water and stores, get mobile troops moving again.
      const goals=objectives(v);
      const needs=new Map();
      for(const p of Object.values(v.pieces)){
        const h=at(p);
        if(p.side!==v.to_act || p.kind!=='combat' || !h || nearest(h,goals)>4) continue;
        const u=v.field.units[p.id], depot=stock.get(h);
        if(u?.dry) needs.set(h,'water');
        else if(u?.short && needs.get(h)!=='water') needs.set(h,'stores');
        else if(u && !u.fuel && depot?.water && depot.stores && !needs.has(h)) needs.set(h,'fuel');
      }
      // Do not let an unreachable stack displace a feasible emergency run.
      // Dry/short markers persist until the next distribution.
      const urgency={water:0,stores:1,fuel:2};
      return positive.filter(x=>x.id.startsWith('run-') && needs.has(x.hex) &&
        !stock.get(x.hex)?.[needs.get(x.hex)] && x.id.endsWith('-'+needs.get(x.hex)))
        .sort((a,b)=>urgency[needs.get(a.hex)]-urgency[needs.get(b.hex)] ||
          nearest(a.hex,goals)-nearest(b.hex,goals))[0];
    }
    const nearby=[], served=new Set();
    for(const x of commands){
      if(!x.id.startsWith('empty-')) continue;
      const from=stock.get(x.hex), to=stock.get(x.id.slice(-5));
      if(!from?.truck || from.ammo || from.stores || !(to?.water>=from.truck) ||
        !(to.fuel>=from.truck) || !(to.ammo || to.stores)) continue;
      if(!(from.fuel>from.truck)){
        if(!(to.truck>=from.truck)) return x;
        continue;
      }
      // No shipment can use the spare fuel. Consider a short return to
      // ammunition only after all ordinary returns. A truck at another
      // eligible depot on this park's menu already covers that fallback.
      if(to.ammo && to.fuel>=from.fuel && distance(x.hex,to.hex)===1){
        if(to.truck) served.add(x.hex);
        else nearby.push(x);
      }
    }
    if(!nearby.length) return;
    const units=Object.values(v.pieces).filter(p=>p.kind==='combat' && p.toe>0 && at(p));
    const enemies=units.filter(p=>p.side!==v.to_act).map(at);
    const exposed=units.filter(p=>p.side===v.to_act && v.field.units[p.id]?.ammo===0 &&
      !stock.get(at(p))?.ammo && stock.get(at(p))?.water && nearest(at(p),enemies)===1).map(at);
    return nearby.find(x=>!served.has(x.hex) && nearest(x.hex,exposed)===1);
  }
  // Price a single load from Tripoli only when a truck can also deliver it
  // from Nofilia to a unit at contact. The ordinary dispatches come first.
  function nofiliaAmmo(game,v,commands){
    if(v.to_act!=='axis' || v.scenario!=='campaign-game' || v.support.phase!=='convoy' ||
      !globalThis.SandLogistics?.options || 3*(111-v.clock.game_turn)+3-v.clock.stage<4) return;
    const depot=v.field.markers.find(m=>m.hex==='A2703');
    if(!depot?.water || !depot.fuel || depot.ammo || depot.truck) return;
    const job=commands.find(x=>{
      const park=/^road-(T\d+)-ammo$/.exec(x.id)?.[1];
      if(!park || x.priority!==-1) return false;
      const q=x.haul;
      if(q!==undefined) return q?.from==='Tripoli' && q.to===depot.hex && q.park===park &&
        q.kind==='ammo' && q.amount===4 && q.class==='medium' && q.count===1 &&
        q.stages===2 && q.fuel===12 && q.dump===true && q.keep===false;
      // Earlier engines expose the journey only as text. Ammo can land
      // loose. A matching fuel quote confirms that reloading is possible.
      return x.title==='Tripoli → Nofilia · 4 ammo' &&
        x.detail==='1 medium trucks · load now, travel 2 stages · 12 fuel' &&
        commands.some(y=>y.id==='road-'+park+'-fuel' && y.priority===-1);
    });
    if(!job) return;
    const trips=game.journeys?.();
    if(trips?.side!=='axis' || !Array.isArray(trips.list) ||
      trips.list.some(x=>x.kind==='trucks' && x.to===depot.hex)) return;

    // A read-only quote on the acting side's visible board. Price only the
    // incoming park, leaving every local truck out of this projection. Budget
    // for four intervening issues and spoilage by offering just one fifth
    // of the water and half the fuel. Recheck actual orders on arrival.
    const dumps={};
    for(const m of v.field.markers){
      if(m.dump) dumps[m.hex]={water:Math.floor((m.water||0)/5),fuel:Math.floor((m.fuel||0)/2),
        ammo:m.ammo,stores:m.stores};
    }
    if(!dumps[depot.hex]) return;
    dumps[depot.hex].ammo=4;
    const truck={id:job.id.split('-')[1],type:'medium',count:1,hex:depot.hex};
    const axis={dumps,units:v.field.units,trucks:[truck]};
    const quote={view:v,scenario:v.scenario,side:v.to_act,phase:'convoy',
      turn:v.clock.game_turn,stage:v.clock.stage,logistics:{axis}};
    const offers=globalThis.SandLogistics.options(quote);
    // The native front_ammo tier checks water, firing cost, empty combat
    // units, visible enemy adjacency and available ammunition at destination.
    const next=offers.find(x=>x.id.startsWith('run-'));
    if(!(next?.priority>7 && next.priority<=7.5 && next.id.endsWith('-ammo'))) return;
    const front=v.field.markers.find(m=>m.hex===next.hex);
    if(!front?.stores || front.truck || front.ammo) return;
    if(Object.values(v.pieces).some(p=>at(p)===next.hex && p.side===v.to_act &&
      (v.field.units[p.id]?.dry || v.field.units[p.id]?.short))) return;
    // A short last leg costs one fuel and keeps a fresh park below the
    // first breakdown check. Later weather or enemy movement can change it.
    const leg=globalThis.SandLogistics.route(quote,depot.hex,next.hex,truck.type);
    if(leg && leg.cp<=5 && leg.bp<=3 && !leg.storm) return job;
  }
  // Food and fuel at Nofilia also open §20.46 onward routes for trained
  // drafts. The native quartermaster leaves off-map dispatch to the player.
  function nofiliaRelief(game,v,commands){
    if(v.to_act!=='axis' || v.scenario!=='campaign-game') return;
    // Allow the longer of the two road journeys and a later issue.
    if(3*(111-v.clock.game_turn)+3-v.clock.stage<=4) return;
    const depot=v.field.markers.find(m=>m.hex==='A2703');
    if(!(depot?.water>0)) return;
    if(v.support.phase==='logistics'){
      // Loose supplies serve local units but cannot fuel outgoing convoys.
      // The native offer validates the site, builder, weather and 3 CP.
      if(depot.truck && depot.stores>=10) return commands.find(x=>x.id==='depot-A2703');
      return;
    }
    if(depot.stores && depot.fuel) return;
    const troops=Object.values(v.pieces).filter(p=>p.side==='axis' && p.kind==='combat' &&
      p.toe>0 && at(p)==='A2703');
    const kind=!depot.stores && troops.some(p=>v.field.units[p.id]?.short) ? 'stores'
      : depot.stores>=4 && !depot.fuel && (troops.length || depot.truck) ? 'fuel' : null;
    if(!kind) return;
    // -1 unloads at Nofilia. A -2 carrier keeps its load on the truck.
    const job=commands.find(x=>x.priority===-1 && x.id.startsWith('road-') && x.id.endsWith('-'+kind));
    if(!job) return;
    // Only the acting side's journey list is needed. Wait for the
    // first column to arrive before deciding what is still missing.
    const trips=game.journeys?.();
    if(trips?.side==='axis' && !trips.list.some(x=>x.kind==='trucks' && x.to==='A2703')) return job;
  }
  // At Nofilia a former casualty can arrive with its dry count intact.
  // Without either stored water or rations, keep the order manual until
  // the depot recovers. A functioning well can still save a rebuild.
  function exposedRebuild(v,x){
    if(v.support?.phase!=='replacement' || v.to_act!=='axis' || v.scenario!=='campaign-game' || x.hex!=='A2703') return false;
    const id=/^rebuild-\d+-(.+)$/.exec(x.id)?.[1];
    const u=id && v.field?.units?.[id];
    if(!(u?.dry>=2) || u.water) return false;
    // Campaign marks only non-zero resources. An empty list is a full
    // report of no stock. Without the report leave the native order alone.
    if(!Array.isArray(v.field?.markers)) return false;
    const depot=v.field.markers.find(m=>m.hex===x.hex);
    return !depot?.water && !depot?.stores;
  }
  // A dated change can need several separate orders. Show only the next
  // one. The engine checks every step, including CP, co-location and slots.
  function formationChanges(v){
    if(v.clock?.phase!=='organisation'||v.pending||v.support||!v.to_act)return [];
    const plans=[];
    for(const [i,shift] of (v.parent_shifts||[]).entries()){
      const {piece,to}=shift,p=v.pieces[piece],hq=to?v.pieces[to]:null;
      if(p?.side!==v.to_act||p.location==='eliminated'||
         (to&&(hq?.side!==v.to_act||hq.location==='eliminated')))continue;
      const join=to&&p.attached_to!==to;
      const together=(at(p)&&at(p)===at(hq))||(p.location?.box&&p.location.box===hq?.location?.box);
      const next=!join ? {'shift-parent':{piece,to}} : !together ? null :
        p.attached_to ? {detach:{piece}} : {attach:{piece,to}};
      const action=!join ? (to?'Transfer':'Make independent') :
        !together ? 'Regroup' : p.attached_to?'Detach':'Attach';
      plans.push({i,piece,to,next,action});
    }
    return plans;
  }
  function rebuildWarning(v,x){
    return exposedRebuild(v,x)?'Already dry · No water or stores here':''
  }
  function decision(game,v,reliefPlans=null) {
    const hit=cached.get(v);
    if (hit?.game===game) return hit;
    const side=v.to_act, clock=v.clock, phase=clock.phase, seg=clock.segment, pending=v.pending;
    const entries=[], meta={};
    const result={game,entries,meta};
    cached.set(v,result);
    if(v.over || !side) return result;
    if(v.support){
      const {phase,title,rule,commands,lines}=v.support
      const positive=[], other=[]
      for(const x of commands){
        if(x.priority>0 && !exposedRebuild(v,x)) positive.push(x)
        else other.push(x)
      }
      const optional=[]
      if((phase==='convoy'||phase==='logistics') && v.field){
        const job=phase==='convoy' && (convoyChoice(v,commands,positive) ||
          (!positive.length && nofiliaAmmo(game,v,commands)))
        if(job) positive.unshift(job)
        // Three paired campaigns left arriving drafts at Nofilia.
        // Keep general road relief and depot construction manual.
        if(!positive.length){
          const relief=nofiliaRelief(game,v,commands)
          if(relief) optional.push(relief)
        }
      }
      const finish={id:'end',title:'Finish '+title.toLowerCase()}
      // Keep the recommended order first while reserving space for distinct
      // operations instead of presenting twelve near-identical deliveries.
      const groups=new Map()
      for(const x of commands){
        const key=x.section||x.id.split(/[.-]/)[0]
        if(!groups.has(key))groups.set(key,[])
        groups.get(key).push(x)
      }
      const choices=[]
      for(const x of [...positive.slice(0,5),finish,...optional,...Array.from(groups.values(),xs=>xs[0]),...positive,...other]){
        if(!choices.includes(x))choices.push(x)
        if(choices.length===12)break
      }
      if(commands.length>11)meta.sections=Object.fromEntries([...groups].slice(0,10).map(([key,xs])=>[key,xs.length]))
      for(const x of choices)entries.push({id:'campaign-'+x.id,
        description:[x.title,x.detail,rebuildWarning(v,x)].filter(Boolean).join(' · '),order:{campaign:x.id}})
      Object.assign(meta,{phase,turn:v.support.turn,stage:v.support.stage,segment:null,half:null,pending:null,rule,report:lines.slice(0,5),menuSize:commands.length})
      return result
    }
    const pcs=Object.values(v.pieces);
    const own=pcs.filter(p=>p.side===side), mine=own.filter(p=>at(p) && unit(p));
    const theirs=pcs.filter(p=>p.side!==side && at(p) && unit(p));
    const goals=objectives(v);
    const friendly=new Set(mine.map(at)), enemies=[...new Set(theirs.map(at))];
    const occupied=new Set(mine.filter(p=>p.kind==='combat' && p.toe>0).map(at));
    const wanted=goals.filter(h=>!occupied.has(h));
    const add=(id,description,order,priority=0)=>entries.push({id,description,order,priority});
    const valid=order=>!parse(game.preview(side,encode(order))).illegal;
    const check=(id,text,order,priority=0)=>{if(valid(order)) add(id,text,order,priority)};
    // No unit ends its movement in a hex over the stacking limit (9.14, 9.31).
    function fits(order,hex){
      const trial=game.fork?game.fork():game.constructor.load(game.save());
      try{
        if(parse(trial.apply(side,encode(order))).illegal) return false;
        trial.apply(side==='axis'?'cw':'axis',encode('pass')); // the enemy may react first
        const why=parse(trial.preview(side,encode('end-segment'))).illegal?.reason;
        return !why || !why.startsWith(hex) && !friendly.has(hex); // it names one hex only
      } finally {trial.free()}
    }
    const pass=(text='Finish this phase',priority=0)=>add('pass',text,'pass',priority);
    const name=id=>label(v.pieces[id])==='?'?id:label(v.pieces[id]);
    function setup(){
      const waiting=own.filter(p=>p.location?.pending);
      const q=v.motorisation_to_place?.[side]?.[0], w=v.work_options;
      meta.setup={pieces:waiting.length,works:w?.required_left||0};
      // The active seat sees optional orders before mandatory placement.
      // Keep the existing deployment priorities and expose only legal sizes.
      const rides=v.starting_options||[], pools=v.starting_supply_options||[];
      if(rides.length){
        meta.setup.transport=rides.length;
        const sorted=[...rides].sort((a,b)=>b.spare-a.spare);
        for(const {piece,hex,points,spare} of sorted.slice(0,4)){
          const offer=(ammo,fuel)=>{
            const cost=points+ammo+Math.ceil(fuel/3);
            const cargo=ammo||fuel?' · '+ammo+' ammo + '+fuel+' fuel':'';
            add('equip-'+piece+'-'+ammo+'-'+fuel,'Motorise '+name(piece)+' at '+hex+cargo+' · '+cost+' of '+(points+spare)+' points',
              {'load-starting-points':{piece,ammo,fuel}},-3);
          };
          offer(0,0);
          if(spare>0)offer(spare>1?1:0,3);
        }
      }
      for(const {pool,area,remaining,cost,example,ammo,fuel} of pools)if(example&&remaining>=cost)
        add('supply-'+pool+'-'+example,'Form supply unit at '+example+' from '+area+' · '+ammo+' ammo + '+fuel+' fuel · '+cost+' of '+remaining+' medium points',
          {'create-starting-supply':{pool,hex:example}},-3);
      // Manual Land HQ stock needs a paid receiving convoy. Offer the
      // cheapest class at each site. No automatic deployment spends it.
      if(!v.combined && v.modules?.attached_trucks){
        const staged=new Set((v.supply_convoys?.[side]||[]).map(c=>c.hex));
        for(const [piece,t] of Object.entries(v.attached_trucks?.[side]||{})){
          const hq=v.pieces[piece],hex=at(hq);
          if(!hex||hq.side!==side||hq.kind!=='hq'||staged.has(hex)||!t.medium&&!t.heavy)continue;
          for(const {pool,remaining} of v.starting_truck_options||[]){
            const kind=['light','medium','heavy'].find(k=>remaining[k]>0);
            if(!kind)continue;
            const order={'place-starting-trucks':{pool,hex,trucks:{light:0,medium:0,heavy:0,[kind]:1}}};
            if(!valid(order))continue;
            add('receive-'+piece,'Stage 1 '+kind+' truck at '+hex+' to receive trucks from '+label(hq),order,-4);
            staged.add(hex);
            break;
          }
        }
      }
      // Optional only. Keep medium points available for §59.66 where possible.
      for(const {pool,example,remaining} of v.starting_truck_options||[]){
        if(!example || remaining.medium+remaining.heavy<=0) continue;
        const heavy=Math.min(30,remaining.heavy),medium=Math.min(30-heavy,remaining.medium);
        check('stage-trucks-'+pool,'Stage '+medium+' medium + '+heavy+' heavy truck points at '+example+
          ' for supply transport',{'place-starting-trucks':{pool,hex:example,trucks:{light:0,medium,heavy}}},-4);
      }
      for(const u of v.start_upgrades||[]) add('upgrade-'+u.piece,'Upgrade '+name(u.piece)+' · '+u.text,{'upgrade-at-start':{piece:u.piece}},11);
      for(const [ship,to] of v.start_berths||[]) add('berth-'+ship,'Start '+ship.split(':').at(-1)+' at '+(to==='valletta'?'Valletta':'Alexandria'),{transfer:{ship,to}},-2);
      if(w?.may_pass) pass('Finish setup without optional works',10);
      for(const p of waiting) {
        const hexes=parse(game.placements(p.id));
        if(!hexes.length) continue;
        const constraint=p.location.pending.constraint;
        if(constraint) meta.constraint=constraint;
        const offered=setupChoices(v,p,hexes);
        for(const h of offered) add('place-'+h,'Place '+name(p.id)+' at '+h,{place:{piece:p.id,hex:h}},5);
        return;
      }
      if(q) {
        for(const h of sample(q.hexes)) add('mot-'+h,'Place '+q.points+' motorisation at '+h,
          {'place-motorisation':{hex:h,points:q.points}},4);
        return;
      }
      if(w) for(const item of ['fortification','real-minefield','dummy-minefield']){
        for(const h of sample(w[item]||[])) add(item+'-'+h,'Build '+item+' at '+h,{'place-work':{item,hex:h}},2);
      }
      if(!entries.some(e=>e.priority>=0)) check('pass','Complete setup','pass');
    }
    // §50.15–17. Individual quotes can spend the same dump twice.
    // Keep personal loads and independent origins, then favour the
    // strongest shots drawing on each shared stock. Preserve row order.
    function separate(rows,quotes){
      const bills=new Map(quotes.map(q=>[q.piece,q.ammo]));
      const pool=new Map((v.field.markers||[]).map(m=>[m.hex,m.ammo||0]));
      const anti=globalThis.SimData?.tables_01?.tables?.find(t=>t.id==='50.2')?.logistics_played?.['anti-armor'];
      const claims=[];
      for(const row of rows){
        const h=at(v.pieces[row.piece]);
        const points=row.points??row.close_assault?.[0]?.points??row.anti_armour?.[0]?.points;
        const bill=row.anti_armour ? points*anti : bills.get(row.piece);
        const need=bill-(v.field.units[row.piece]?.ammo||0);
        if(!h || !(need>0))continue;
        claims.push({row,h,points,need});
        // An individually offered order may also have a local truck.
        pool.set(h,Math.max(pool.get(h)||0,need));
      }
      const skip=new Set();
      for(const {row,h,need} of claims.sort((a,b)=>b.points-a.points||a.need-b.need)){
        if(need>pool.get(h))skip.add(row);
        else pool.set(h,pool.get(h)-need);
      }
      return rows.filter(r=>!skip.has(r));
    }
    // Preview deliberately conceals even refusals while replies are sealed.
    // Multiple firers can draw on the same ammunition. Validate only that
    // joint payment using an opaque copy. Never expose its events or rolls.
    function affordable(kind,key,rows,paid,quotes,alternatives=null) {
      const make=xs=>({[kind]:{[key]:xs}});
      if(paid<2) return make(rows);
      if(!game.constructor.load || !game.save) return make(rows.slice(0,1));
      const saved=game.fork?null:game.save();
      let trial=rows, cuts=0, repairs=0;
      while((cuts<3 && trial.length>1) || (repairs>0 && trial.length===1)){
        const copy=game.fork?game.fork():game.constructor.load(saved);
        try {
          const {illegal}=parse(copy.apply(side,encode(make(trial))));
          if(!illegal) return make(trial);
          if(trial.length===1) return make([]);
          // §32.21 reports the first attacker whose own assault share
          // cannot be paid. Preserve other rows and their company order.
          // Only try an anti-armour assignment the engine already offered.
          // Bound the extra forks even if several stores are exhausted.
          if(alternatives && repairs<4 && illegal.case==='32.21' && typeof illegal.reason==='string'){
            const piece=/^(\S+) owes [1-9]\d* ammunition and no supply unit in range can pay it$/.exec(illegal.reason)?.[1];
            const row=piece && trial.find(x=>x.piece===piece && x.close_assault?.length);
            if(row && v.pieces[piece]?.side===side){
              const gun=alternatives.find(x=>x.piece===piece);
              trial=gun ? trial.map(x=>x===row?gun:x) : trial.filter(x=>x!==row);
              repairs++;
              continue;
            }
          }
          if(cuts++===0 && v.combined && v.field?.units){
            const independent=separate(rows,quotes);
            if(independent.length<rows.length){
              trial=independent;
              continue;
            }
          }
          trial=trial.slice(0,cuts===3 ? 1 : Math.ceil(trial.length/2));
        } finally { copy.free?.(); }
      }
      return make(trial.slice(0,1));
    }
    function sealed(){
      const step=pending.sealed.step;
      const opt=parse(game.sealedOptions(side)).ok[step];
      if(step==='gun-positions'){
        const forward=opt.guns.filter(g=>g.next_to_enemy).map(g=>g.piece);
        const exposure=v.ruleset?.F118===2?'share assault losses':'risk extra assault losses';
        if(forward.length) add('forward','Forward guns adjacent to enemy ('+forward.length+') · '+exposure,{[step]:{forward}},3);
        add('back','Keep all guns back',{[step]:{forward:[]}});
      } else if(step==='barrage'){
        const fires=[], targeted=new Set();
        const most=(f,target)=>target.startsWith('ship:')?f.points:Math.min(f.points,f.land_points??f.points);
        const aim=target=>{
          if(!target.startsWith('blind:'))return name(target);
          const [,hex,kind,index]=target.split(':');
          return kind+' contact '+index+' at '+hex;
        };
        let paid=0;
        for(const f of opt.firers){
          if(!f.points || f.ammo_short) continue;
          const target=f.targets.find(id=>!id.startsWith('site:')&&!targeted.has(id));
          if(!target) continue;
          const points=f.ship_points?.[target]??most(f,target);
          fires.push({piece:f.piece,target,points});
          targeted.add(target);
          if(f.ammo) paid++;
        }
        if(fires.length){
          const order=affordable(step,'fires',fires,paid,opt.firers);
          const used=order[step].fires;
          add('fire','Fire '+used.length+(used.length===1?' battery':' batteries')+' at '+list(used.map(f=>aim(f.target))),order,3);
          if(used.length>1) add('first','Fire only '+name(fires[0].piece)+' at '+aim(fires[0].target),{barrage:{fires:fires.slice(0,1)}},1);
          // A new contact can sort ahead of the gun we meant to suppress.
          // Offer single-battery alternatives without revealing a unit ID.
          // Reserve space for holding fire and up to five site targets.
          const offered=new Set(used.map(f=>f.target)), alternatives=new Map();
          for(const f of opt.firers){
            if(!f.points || f.ammo_short)continue;
            for(const target of f.targets){
              if(!target.startsWith('blind:') || offered.has(target))continue;
              const points=most(f,target);
              if(points>0 && !alternatives.has(target))alternatives.set(target,{piece:f.piece,target,points});
            }
          }
          const contacts=new Set();
          // Give each hex and contact type a place before a second of its kind.
          for(const repeat of [false,true])for(const [target,row] of alternatives){
            if(entries.length>=6)break;
            const group=target.slice(0,target.lastIndexOf(':'));
            if(offered.has(target)||(!repeat&&contacts.has(group)))continue;
            offered.add(target);
            contacts.add(group);
            add('contact-'+contacts.size+'-'+offered.size,
              'Fire '+name(row.piece)+' at '+aim(target)+' · '+row.points+(row.points===1?' point':' points'),
              {barrage:{fires:[row]}},-1);
          }
        }
        add('hold','Hold fire',{barrage:{fires:[]}});
        const locations=new Set()
        for(const f of opt.firers)for(const target of f.targets){
          if(f.ammo_short||locations.size>=5||!target.startsWith('site:')||locations.has(target))continue
          locations.add(target)
          const [,h,kind]=target.split(':')
          const points=f.ship_points?.[target]??most(f,target)
          add('site-'+locations.size,'Fire '+name(f.piece)+' at '+kind+' in '+h,{barrage:{fires:[{piece:f.piece,target,points}]}},-1)
        }
      } else {
        const assignments=[], anti=[], phasing=opt.phasing;
        const unitCount=n=>n+(n===1?' unit':' units');
        let paid=0;
        const counts=new Map();
        for(const u of opt.units) for(const t of u.close_assault_targets)
          counts.set(t,(counts.get(t)||0)+u.points);
        for(const u of opt.units){
          if(!u.points) continue;
          const {piece,points}=u;
          const aa=u.anti_armour_targets[0];
          const armour=(phasing ? !!aa : u.anti_armour)&&(u.anti_max??points)>0;
          const close=[...u.close_assault_targets].sort((a,b)=>counts.get(b)-counts.get(a))[0];
          const assault=(!phasing || (close && !u.ammo_short))&&(u.close_max??points)>0;
          const alloc=(target,amount)=>phasing?[{target,points:amount}]:[{points:amount}];
          const ca={piece,close_assault:alloc(close,u.close_max??points)};
          const atGun={piece,anti_armour:alloc(aa,u.anti_max??points)};
          if(assault){ assignments.push(ca); if(v.combined||phasing && u.ammo) paid++; }
          else if(armour){assignments.push(atGun);if(v.combined)paid++}
          if(armour) anti.push(atGun);
        }
        if(assignments.length){
          // Only the first, attacking Land reply. Never seek information
          // about a hidden opposing order from the resolution of a pair.
          const waiting=pending.sealed.waiting;
          const repair=phasing===true && !v.combined && v.modules?.abstract_supply===true &&
            Array.isArray(waiting) && waiting.length===2 && waiting[0]===side &&
            waiting[1]===(side==='axis'?'cw':'axis');
          const order=affordable(step,'assignments',assignments,paid,opt.units,repair?anti:null);
          const a=order[step].assignments;
          const hexes=a.map(x=>x.close_assault?.[0]?.target||x.anti_armour?.[0]?.target).filter(Boolean);
          if(a.length) add('commit',(phasing?'Attack '+list(hexes):'Defend')+' with '+unitCount(a.length),order,3);
        }
        if(anti.length){
          const order=affordable(step,'assignments',anti,v.combined?anti.length:0,opt.units);
          add('armour','Anti-armour fire only, '+unitCount(order[step].assignments.length),order,1);
        }
        add('withhold','Withhold forces, risking retreat',{[step]:{assignments:[]}});
      }
    }
    // Reachable is the engine's legal overlay, including release and fuel
    // for voluntary moves. Fuel for reactions is only quoted, so check it.
    function reach(ids,purpose) {
      return parse(game.reachable(side,encode(ids),purpose)).ok||[];
    }
    function retreat(p) {
      // Toward the nearest supply dump or city by the easiest path (15.82).
      // With abstract supply a supply unit stands for a dump (32.12).
      const refuge=[...majorCities.filter(h=>!enemies.includes(h)),
        ...own.filter(q=>at(q) && q.kind==='supply-unit').map(at),
        ...(v.field?.markers||[]).filter(m=>m.dump).map(m=>m.hex)];
      const direct=r=>!r.short && r.path.length>0 && r.path.length<=p.hexes;
      const safe=r=>direct(r) && !r.dp && !r.ends_in_zoc && !r.may_be_interrupted;
      const splitAllowed=p.reason==='assault-result' && !p.overrun;
      // A column prefers a direct exit before paying for a detour.
      // Lone units keep the original refuge priority. Rank the second
      // group exactly as it will be ranked on its own decision.
      const byRefuge=ids=>(a,b)=>a.short-b.short || a.dp-b.dp ||
        (splitAllowed && ids.length>1 ? Number(safe(b))-Number(safe(a)) : 0) ||
        nearest(a.hex,refuge)-nearest(b.hex,refuge) || a.cp-b.cp;
      const paths=reach(p.pieces,'forced-retreat').sort(byRefuge(p.pieces));
      meta.retreat={reason:p.reason,from:p.from,hexes:p.hexes};

      // §9.35. An empty neighbouring hex still has a stacking limit.
      // Test a split only if the entire column has no direct full retreat.
      // Price the second leg AFTER the first has used its fuel and space.
      if(splitAllowed && p.pieces.length>1 &&
          !paths.some(direct) && game.fork){
        const ids=p.pieces.filter(id=>v.pieces[id]?.side===side && at(v.pieces[id]));
        const here=ids.length && at(v.pieces[ids[0]]);
        if(ids.length===p.pieces.length && ids.every(id=>at(v.pieces[id])===here && ['combat','hq'].includes(v.pieces[id].kind))){
          // Keep an HQ with its local children. A split is an option only
          // when both halves have real, separate destinations.
          const joined=new Map(ids.map(id=>[id,[id]]));
          for(const id of ids){
            const a=joined.get(id), b=joined.get(v.pieces[id].attached_to);
            if(!b || a===b)continue;
            for(const item of a){ b.push(item); joined.set(item,b); }
          }
          const groups=[...new Set(joined.values())].sort((a,b)=>b.length-a.length);
          const first=[],rest=[];
          for(const group of groups)(first.length<=rest.length?first:rest).push(...group);
          if(rest.length){
            const exits=reach(first,'forced-retreat').filter(safe).sort(byRefuge(first));
            for(const r of exits.slice(0,3)){
              const whole={retreat:{path:r.path}};
              if(parse(game.preview(side,encode(whole))).illegal?.case!=='9.35')continue;
              const order={retreat:{path:r.path,pieces:first}};
              const trial=game.fork();
              try{
                if(!parse(trial.apply(side,encode(order))).ok) continue;
                const after=parse(trial.view()), still=after.pending?.['forced-retreat'];
                if(after.to_act!==side || !still || after.support || still.pieces.length!==rest.length ||
                    !still.pieces.every(id=>rest.includes(id)))continue;
                const routes=parse(trial.reachable(side,encode(still.pieces),'forced-retreat')).ok;
                const next=routes?.sort(byRefuge(still.pieces))[0];
                if(!next || !safe(next) || next.hex===r.hex ||
                    !parse(trial.preview(side,encode({retreat:{path:next.path}}))).ok)continue;
                add('retreat-part-'+r.hex,'Split the stack · '+first.length+' to '+r.hex+
                  ' · '+rest.length+' can follow to '+next.hex,order,4);
                break;
              }finally{trial.free()}
            }
          }
        }
      }
      for(const r of paths.slice(0,4))
        add('retreat-'+r.hex,'Fall back to '+r.hex+(r.short?' ('+r.short+' short)':''),{retreat:{path:r.path}},3);
      check('pass','Stand, accepting losses or surrender','pass');
    }
    function movement(purpose,excess=null) {
      const react=purpose==='react', withdraw=purpose==='retreat-before-assault', rail=purpose==='rail';
      const moved=new Set(v.moved), continuing=new Set(v.continuing);
      // A retreat can leave a linked unit in another hex (19.41, F113 A).
      // Only the local chain moves together and contributes to its strength.
      const parent=p=>at(p) && p.attached_to && at(v.pieces[p.attached_to])===at(p) ? v.pieces[p.attached_to] : null;
      const children=new Set(mine.filter(parent).map(p=>p.attached_to));
      const pinned=new Set(), affected=new Set(), siblings=new Set();
      if(withdraw) for(const id of v.combat?.pinned||[]){
        let p=v.pieces[id];
        if(p?.side!==side) continue;
        if(parent(p)) siblings.add(p.attached_to);
        pinned.add(id);
        while(parent(p)){
          p=parent(p);
          pinned.add(p.id);
        }
        affected.add(p.id);
      }
      function lead(p){
        while(parent(p)) p=parent(p);
        return p;
      }
      function selectable(p){
        if(withdraw && (pinned.has(p.id) || v.combat?.retreated?.includes(p.id))) return false;
        return react || !parent(p) || withdraw && affected.has(lead(p).id);
      }
      const leaving=v.withdrawals_due||{};
      const march=purpose==='move' && !excess;
      if(march && v.cycle) return;
      // Combined §52.5. A dry vehicle holds its whole co-located column.
      // Preserve all orders during withdrawals, stack repairs and pauses.
      // Unknown carriers and water-limited foot troops still need a quote.
      const blocked=new Set();
      if(march && v.combined && !pending && !v.paused && !reliefPlans && v.field?.units &&
          !Object.keys(leaving).length && phase==='movement-combat' && seg==='movement'){
        for(const q of mine){
          if(!at(q) || !(v.field.units[q.id]?.dry>0)) continue;
          const vehicle=q.kind==='hq' || q.motorised>0 ||
            typeof q.unit_type==='string' && q.unit_type.length>0 && !/infantry|engineer|construction/i.test(q.unit_type);
          if(vehicle) blocked.add(lead(q).id);
        }
      }
      // The five leaders can all be distant arrivals from the boxes.
      // At the limit, check only direct fire support for an empty line.
      const full=march && mine.filter(p=>moved.has(p.id)&&!parent(p)).length>=5;
      // A defended city is not an invitation to march away from the front.
      // In The Last Chance the Commonwealth counterattacks across the seam.
      const alamein=march && v.scenario.endsWith('the-last-chance');
      const targets=alamein && side==='cw' ? wanted.filter(h=>!rear.includes(h) || enemies.includes(h)) : wanted;
      const scored=h=>nearest(h,!march && !targets.length ? goals : targets);
      // Measure the force that will actually move with a headquarters. Use
      // only the acting side's view, including its own readiness report.
      const strength=new Map(), defenders=new Map(), counted=new Set(), shortages=new Map(), empty=new Map();
      const dry=new Set();
      const markers=v.field?.markers||[];
      const depots=markers.filter(m=>m.dump && m.water && m.stores);
      if(march) for(const q of mine){
        if(q.kind!=='combat' || !q.toe) continue;
        const p=lead(q);
        if(!counted.has(p.id) && q.unit_type!=='Infantry guard'){
          counted.add(p.id);
          defenders.set(at(p),(defenders.get(at(p))||0)+1);
        }
        strength.set(p.id,(strength.get(p.id)||0)+(q.toe||0));
        const u=v.field?.units?.[q.id];
        if(u?.dry || u?.short) shortages.set(p.id,(shortages.get(p.id)||0)+q.toe);
        if(u?.dry) dry.add(p.id);
        if(u?.ammo===0) empty.set(p.id,(empty.get(p.id)||0)+q.toe);
      }
      const fronts=new Map();
      function contact(h){
        if(!fronts.has(h)) fronts.set(h,nearest(h,enemies));
        return fronts.get(h);
      }
      const pool=react ? pending.reaction.eligible.map(id=>v.pieces[id]).filter(Boolean) : mine;
      // The native reaction list already checks the §5.2 C.3 exception.
      const antiTank=p=>p.kind==='combat' && /^Anti-tank /.test(p.unit_type);
      const available=full ? [] : pool.filter(p=>at(p) && !(leaving[p.id] && rear.includes(at(p)) && !excess) && selectable(p)
        && (!p.garrison_of || excess || march && antiTank(p) && p.garrison_of!==at(p)) && (react || p.status!=='in-training')
        && (p.kind!=='hq' || children.has(p.id)) && !(rail && v.working?.includes(p.id))
        && (purpose!=='move' || (excess ? at(p)===excess : !moved.has(p.id) && (!v.cycle || continuing.has(p.id)))))
        .map(p=>{
          const h=at(p), d=contact(h);
          const due=leaving[p.id] && !react && !withdraw;
          if(!march){
            const mobility=p.kind==='hq'?0:parseInt(p.cpa)||0;
            const cost=(leaving[p.id]?-100:0)+(d===1 && !withdraw ? 8 : 0)+d+scored(h)*0.65+
              (goals.includes(h) && !withdraw?10:0)+(mobility>35?3:0)-(p.kind==='hq'?2:0);
            // Only one suggestion group per hex. Let an unpinned sibling
            // compete before other formations in that same stack.
            return {p,h,cost,due,sibling:!!parent(p) && siblings.has(p.attached_to)};
          }
          const troops=strength.get(p.id)||0;
          // A silent front can still be in contact. Rotate an empty
          // formation out only if another combat formation covers the line.
          const covered=defenders.get(h)>1;
          const rearm=!due && troops && empty.get(p.id)===troops &&
            !markers.some(m=>m.hex===h && m.ammo) && (covered || d>1 && !goals.includes(h));
          const hold=!due && (!troops || p.unit_type==='Infantry guard' ||
            d<=1 && !rearm || goals.includes(h) && !covered);
          const short=(shortages.get(p.id)||0)/Math.max(1,troops);
          const size=Math.min(5,Math.sqrt(troops));
          const cost=(due?-100:rearm?-12:0)+d+Math.min(15,scored(h))*0.55+short*8-size;
          return {p,h,cost,due,hold,short,rearm};
        }).sort((a,b)=>Number(!!a.hold)-Number(!!b.hold) ||
          Number(!!b.sibling)-Number(!!a.sibling) || a.cost-b.cost);
      // Rotate the tail of a stalled column. The same immobile front units
      // must not consume the entire reachability budget on every stage.
      if(march && available.length>7 && !available.slice(4).some(x=>x.due)){
        const tail=available.slice(4).filter(x=>!x.hold);
        if(tail.length>3){
          const offset=(3*((clock.game_turn-1)*3+clock.stage-1))%tail.length;
          available.splice(4,tail.length,...tail.slice(offset),...tail.slice(0,offset));
        }
      }
      // If the near column is immobilised, give one rested reserve a
      // chance before spending the remaining probes on the same front.
      if(march && available.length>4 && !available[4].due && available.slice(0,4).every(q=>q.short || q.hold)){
        const fresh=available.slice(4).filter(q=>!q.hold && !q.short && !q.rearm && !v.field?.pins?.includes(q.p.id));
        const reserve=fresh.find(q=>q.p.kind==='hq') || fresh[0];
        if(reserve) available.splice(4,0,...available.splice(available.indexOf(reserve),1));
      }
      let asked=0, offered=0, checks=0, checkedExtra=false;
      const origins=new Set();
      let alternative;
      // Garrison guns stack free at home (9.16). Movement and release
      // still need engine approval. Reinforce an existing combat stack
      // only when every reported fighter there has run out of ammunition.
      function battery(){
        if(!v.combined || !v.field?.units || entries.some(e=>e.priority>0) ||
            mine.some(q=>q.garrison_of && moved.has(q.id))) return;
        const tanks=theirs.filter(q=>q.kind==='combat' && /^Tank /.test(q.unit_type)).map(at);
        if(!tanks.length) return;
        const troops=mine.filter(q=>q.kind==='combat' && q.toe && !q.guard && q.unit_type!=='Infantry guard');
        const armed=q=>v.field.units[q.id]?.ammo>0 && v.field.units[q.id].dry===0 &&
          !leaving[q.id] && !leaving[lead(q).id] && q.status!=='in-training';
        // §50.2. The destination has no ammunition. Bring enough for
        // one close-assault point, the commander's cheaper gun attack.
        const shot=globalThis.SimData?.tables_01?.tables?.find(t=>t.id==='50.2')?.logistics_played?.['close assault, gun'];
        if(!shot) return;
        const guns=troops.filter(q=>q.garrison_of===at(q) && !parent(q) && antiTank(q) &&
          parseInt(q.cpa)>0 && armed(q) && v.field.units[q.id].ammo>=shot && !v.field.pins?.includes(q.id) && contact(at(q))>1 &&
          !troops.some(x=>x.garrison_of===at(q) && at(x)!==at(q)) &&
          troops.some(x=>at(x)===at(q) && lead(x)!==q && armed(x)));
        if(!guns.length) return;
        const front=[...new Set(troops.map(at))].filter(h=>nearest(h,tanks)===1 &&
          !markers.some(m=>m.hex===h && m.ammo) &&
          troops.every(q=>at(q)!==h || !q.garrison_of && v.field.units[q.id]?.ammo===0));
        if(!front.length) return;
        guns.sort((a,b)=>nearest(at(a),front)-nearest(at(b),front) || b.toe-a.toe);
        // Skip distant posts even at two road hexes per CP.
        const p=guns.find(q=>nearest(at(q),front)<=2*parseInt(q.cpa));
        if(p) return {p,h:at(p),front};
      }
      // Only extend a failed march search. A stalled lead column can use
      // every route query while a mobile reserve waits farther back.
      function* probes(){
        let i=0;
        while(i<available.length && (!march || asked<7)) yield available[i++];
        if(!march || offered || checks>=6 || reliefPlans) return;
        const fuel=q=>v.field?.units?.[q.p.id]?.fuel || 0;
        const reserves=available.slice(i).filter(q=>!q.hold && !q.due &&
          strength.has(q.p.id) && (!q.short || fuel(q)>0) && !v.field?.pins?.includes(q.p.id));
        reserves.sort((a,b)=>Number(!!a.short)-Number(!!b.short) ||
          Number(b.p.kind==='hq')-Number(a.p.kind==='hq') || fuel(b)-fuel(a) || a.cost-b.cost);
        // Within the existing eleven probes reserve at most the last
        // one for a covered battery. After five moves this is the only probe.
        const support=battery();
        for(const q of reserves){
          if(offered || asked>=(support?10:11)) break;
          yield q;
        }
        if(support && !offered && asked<11) yield support;
      }
      for(const {p,h,due,hold,short,rearm,sibling,front} of probes()){
        if((origins.has(h)&&!excess) || (withdraw && contact(h)>2)) continue;
        origins.add(h);
        if(offered>=2 || (march && checks>=6)) break;
        // A blocked head would return no routes. Charge its original
        // slot to preserve rotation, the reserve threshold and order IDs.
        if(!due && !front && blocked.has(p.id)){
          origins.delete(h);
          asked++;
          continue;
        }
        const ids=[p.id];
        const reserve=march && asked>=7;
        const options=rail || excess || march || asked<5 ? reach(ids,purpose) : null;
        if(!options) break;
        // A load over the two points of 8.75 leaves the hex to a smaller one.
        if(rail && !options.length){origins.delete(h);continue}
        asked++;
        if(!options.length && (march || withdraw)) {origins.delete(h);continue}
        const ranked=[], alone=react && p.kind==='ground-support' && !mine.some(x=>x.kind==='combat' && at(x)===h);
        // An exhausted formation away from contact can approach a depot.
        // Require visible stocks for the next issue.
        const relief=(short>=0.5 || rearm) && !due && !hold ?
          depots.filter(m=>m.water>=strength.get(p.id) && m.stores>=strength.get(p.id) &&
            (!rearm || m.ammo>=strength.get(p.id)) && contact(m.hex)>1).map(m=>m.hex) : [];
        for(const r of options){
          if(!r.path.length || r.hex===h) continue;
          if(front){
            if(!r.dp && !r.may_be_interrupted && front.includes(r.hex))
              ranked.push({r,rating:1/(1+r.cp)});
            continue;
          }
          // Late probes cannot justify a forced march, an exposed move by a
          // depleted formation, or a dash to the front in lieu of resupply.
          if(reserve && (r.dp || short && (contact(r.hex)<=1 || r.may_be_interrupted ||
              !relief.length && (dry.has(p.id) || contact(r.hex)>=contact(h))))) continue;
          if(friendly.has(r.hex) && !excess && !(due && rear.includes(r.hex)) && !(march && contact(r.hex)===1) && !relief.includes(r.hex)) continue;
          if(purpose==='move' && r.may_be_interrupted && r.path.some(x=>friendly.has(x))) continue;
          if(!withdraw && !excess && r.dp>3) continue;
          if(due){ranked.push({r,rating:20+nearest(h,rear)-nearest(r.hex,rear)-r.dp*3});continue}
          const near=contact(r.hex), closing=contact(h)-near;
          const progress=scored(h)-scored(r.hex), capture=targets.includes(r.hex);
          const engage=near===1 && contact(h)>1;
          const cross=alamein && r.hex[0]===(side==='axis'?'E':'D') && h[0]!==r.hex[0];
          // Seek contact and occupied objectives, but prefer a shorter,
          // cheaper approach when it does the same job. Avoid moving back
          // and forth between empty objectives after taking one.
          const rating=relief.length ?
            (nearest(h,relief)-nearest(r.hex,relief))*2+(relief.includes(r.hex)&&!relief.includes(h)?6:0)-
              (near===1?10:0)-r.dp*3-r.cp/10 :
            withdraw || alone ? near*2-r.dp-r.cp/10 : !march ?
            progress*2+closing*0.65+(goals.includes(r.hex)?7:0)+(near===1?1:0)-r.dp*3-r.cp/12-(r.may_be_interrupted?1:0) :
            progress*1.5+closing*1.6+(capture?9:0)+(engage?8:0)+(cross?6:0)-
            r.dp*3-r.cp/10-Math.min(2,(r.fuel||0)/100)-(r.may_be_interrupted?1:0);
          ranked.push({r,rating});
        }
        // A sibling can step clear of the pin. Prefer a safe single hex
        // to a march that adds disruption just to maximise distance.
        const simple=r=>r.path.length===1 && !r.ends_in_zoc && !r.dp;
        ranked.sort((a,b)=>{
          if(sibling){
            if(simple(a.r)!==simple(b.r)) return simple(a.r)?-1:1;
            if(simple(a.r) && a.r.cp!==b.r.cp) return a.r.cp-b.r.cp;
            if(a.r.dp!==b.r.dp) return a.r.dp-b.r.dp;
          }
          return b.rating-a.rating;
        });
        if(march && !due && (hold || rearm && !relief.length || !(ranked[0]?.rating>0))){
          origins.delete(h);
          if(!reserve && ranked.length && !alternative) alternative={p,h,ids,ranked,asked};
          continue;
        }
        const compare=march && !front && v.combined && markers.length && v.field.units && !due && !rearm && !relief.length;
        if(offer(p,h,ids,ranked,asked,alone,false,rearm,relief,compare)) offered++;
        else if(march) origins.delete(h);
      }
      // A sole division can have several combat regiments but no ammunition.
      // Before ending a quiet segment, try ONE split on a disposable game.
      // The engine charges the detachment and halts the part left behind.
      if(march && !full && !reliefPlans && !offered && v.combined && depots.length &&
          !entries.some(e=>e.priority>0)){
        const stranded=available.find(({p,h,hold,due})=>hold && !due && p.kind==='hq' &&
          goals.includes(h) && contact(h)===1 && defenders.get(h)===1 && counted.has(p.id) &&
          strength.has(p.id) && empty.get(p.id)===strength.get(p.id) &&
          !markers.some(m=>m.hex===h && m.ammo));
        if(stranded) tryRelief(stranded.p,stranded.h);
      }
      if(!offered && alternative){
        const {p,h,ids,ranked,asked}=alternative;
        offer(p,h,ids,ranked,asked,false,true);
      }
      // When already closing to contact, prefer reinforcing armed troops
      // with water for both groups. Compare today's visible dump only,
      // without counting future deliveries or guessing the opposing force.
      function reinforcementIndex(p,h,ranked){
        const best=ranked[0].r;
        if(contact(h)<=1 || contact(best.hex)!==1 || goals.includes(best.hex) ||
            dry.has(p.id) || markers.some(m=>m.hex===best.hex && m.water)) return;
        const column=mine.filter(q=>lead(q)===p);
        const guard=q=>q.guard || q.unit_type==='Infantry guard';
        const armed=q=>q.kind==='combat' && q.toe && v.field.units[q.id]?.ammo>0;
        const ready=group=>group.some(armed) && group.every(q=>!guard(q) &&
          (q.kind!=='combat' || v.field.units[q.id] && !v.field.units[q.id].dry));
        if(!ready(column)) return;
        const daily=v.weather==='hot'?2:1;
        // Estimate only. The engine uses actual carrier counts plus a foot
        // issue for infantry. The field report omits truck class and count.
        // Allow two light trucks per full TOE (§54.2), even after losses.
        const need=group=>daily*group.reduce((n,q)=>n+(q.motorised?
          1+2*Math.max(q.toe_max||0,q.toe||0,q.motorised):Math.max(q.toe||0,1)),0);
        const water=need(column);
        return ranked.findIndex(({r,rating})=>{
          if(rating<=0 || r.dp || r.may_be_interrupted || r.cp>best.cp || (r.fuel||0)>(best.fuel||0) ||
              (r.carrier_fuel||0)>(best.carrier_fuel||0) || v.prisoners?.[side]?.[r.hex] ||
              !friendly.has(r.hex) || contact(r.hex)!==1) return false;
          const depot=markers.find(m=>m.hex===r.hex && m.dump && m.water>=water);
          if(!depot) return false;
          const present=mine.filter(q=>at(q)===r.hex);
          return ready(present) && depot.water>=water+need(present) &&
            theirs.some(q=>q.kind==='combat' && !guard(q) && distance(at(q),r.hex)===1);
        });
      }
      function tryRelief(parent,h){
        // Require two independent bodies of combat troops. Empty HQs and
        // prisoner guards cannot cover a position. Leave withdrawals alone.
        if(mine.some(p=>at(p)===h && leaving[p.id])) return;
        const groups=mine.filter(p=>p.attached_to===parent.id && p.kind==='hq' &&
          at(p)===h && mine.some(q=>q.attached_to===p.id && at(q)===h &&
            q.kind==='combat' && q.toe && q.unit_type!=='Infantry guard'));
        if(groups.length<2) return;
        const piece=groups[0].id, order={detach:{piece}};
        const trial=game.fork?game.fork():game.constructor.load(game.save());
        try{
          if(!parse(trial.apply(side,encode(order))).ok) return;
          const after=parse(trial.view());
          if(after.to_act!==side || after.pending) return;
          // Re-run the ordinary bounded search once. Do not split just to
          // take a step toward a depot or to risk an interrupted march.
          const routes=new Set();
          const plan=decision(trial,after,routes).entries[0]?.order;
          if(!routes.has(plan)) return;
          const moving=plan.move.pieces[0], dest=plan.move.path.at(-1);
          if(moving!==piece && moving!==parent.id) return;
          const stays=moving===piece?parent.id:piece;
          add('relief-'+piece,'Detach '+name(piece)+' · '+name(stays)+' holds '+h+
            ' while '+name(moving)+' seeks ammunition at '+dest,order,2);
        } finally {trial.free()}
      }
      function offer(p,h,ids,ranked,asked,alone,hold=false,rearm=false,relief=[],compare=false){
        const choices=[];
        let tried=0;
        for(const {r,rating} of excess?ranked:ranked.slice(0,4)){
          const order={[purpose]:{pieces:ids,path:r.path}};
          if((rail || (react || withdraw) && r.fuel) && !valid(order)) continue;
          if(march && ++checks>6) break;
          tried++;
          if(purpose==='move' && !fits(order,r.hex)) continue;
          choices.push({r,rating,order});
          if(choices.length===(march?2:3)) break;
        }
        // Keep all four ordinary alternatives and the shared six checks
        // intact. Only compare against a legal first choice. Reuse any
        // earlier result, or check one extra route per movement decision.
        if(compare && choices.length && choices[0].r===ranked[0].r){
          const i=reinforcementIndex(p,h,ranked);
          if(i>0){
            const r=ranked[i].r;
            let order=choices.find(c=>c.r===r)?.order;
            if(i>=tried && !checkedExtra){
              checkedExtra=true;
              const candidate={move:{pieces:ids,path:r.path}};
              if(fits(candidate,r.hex)) order=candidate;
            }
            if(order){
              const first=choices[0];
              choices[0]={r,rating:first.rating,order};
              choices[1]=first;
            }
          }
        }
        for(const {r,rating,order} of choices){
          const trucks=r.fuel_source?.trucks.map(t=>t.fuel+' from '+name(t.owner)+' '+t.id).join(', ');
          const desc=name(p.id)+' '+h+' → '+r.hex+' '+r.cp+' CP'+(r.dp?' +'+r.dp+' DP':'')+
            (r.fuel?' '+r.fuel+' fuel':'')+(trucks?' ('+trucks+')':'')+(r.ends_in_zoc?' ZOC':'')+(r.may_be_interrupted?' interruptible':'');
          const advance=!hold && (purpose==='move' || rail) && rating>0 && (rearm || contact(h)>1 || leaving[p.id]);
          if(reliefPlans && advance && rearm && !r.may_be_interrupted && relief.includes(r.hex)) reliefPlans.add(order);
          add(purpose+'-'+asked+'-'+r.hex,desc,order,alone ? 5 : advance ? 4+rating/100 : -2);
        }
        return choices.length;
      }
      if(react || withdraw) pass(react?'Decline reaction':'Keep positions');
    }
    // Axis units come from the Tripoli and Tunisia boxes by the road to Nofilia (8.84).
    function offMap(){
      const groups=new Map();
      const pace=p=>Math.min(p.kind==='hq'?Infinity:parseInt(p.pace??p.cpa)||0,...own.filter(q=>q.attached_to===p.id).map(pace));
      for(const p of own){
        const l=p.location||{}, from=l.box||(l.transit&&l.transit.from+' '+l.transit.to);
        if(!unit(p) || p.attached_to || !['tripoli','tunisia','tripolitania','gabes'].includes(l.box) && !l.transit) continue;
        const to=l.transit?.to||'nofilia';
        if(!valid({'move-off-map':{pieces:[p.id],to}})) continue;
        const key=from+' '+(pace(p)>=25?2:pace(p)>=15?1:0);
        if(!groups.has(key)) groups.set(key,{to,from,pieces:[]});
        groups.get(key).pieces.push(p.id);
      }
      let i=0;
      for(const {to,from,pieces} of groups.values()){
        const send=ids=>({'move-off-map':{pieces:ids,to}});
        let n=pieces.length;
        while(n>1 && !valid(send(pieces.slice(0,n)))) n=Math.ceil(n/2);
        add('road-'+(++i),list(pieces.slice(0,n).map(name))+' '+from+' → '+to,send(pieces.slice(0,n)),6);
      }
    }
    function scouts(){
      // Formation takes a real TOE point, and a patrol without water can
      // be lost before it gets to raid. Only form near a supplied front.
      const depot=h=>v.field?.markers.find(m=>m.hex===h);
      const troops=h=>mine.filter(q=>at(q)===h);
      const inNeed=h=>troops(h).some(q=>{
        const u=v.field?.units[q.id];
        return u?.dry || u?.short;
      });
      const patrol=own.some(p=>p.kind==='raider' && at(p));
      const sources=new Set();
      for(const {raider,from,name:patrolName} of v.raider_formings||[]){
        const p=v.pieces[from], h=at(p);
        if(!h || p.side!==side || sources.has(from)) continue;
        const stock=depot(h), u=v.field?.units[from], d=nearest(h,enemies);
        const ready=!patrol && p.toe>=4 && !p.garrison_of && u && !inNeed(h) &&
          d<=5 && (d>1 || p.toe>=6 && p.attached_to) && stock?.water>troops(h).length &&
          stock.ammo>1 && stock.fuel>2;
        const order={'form-raider':{raider,from}};
        if(!ready && sources.size>=2) continue;
        if(valid(order)){
          add('scout-'+from,'Form '+patrolName+' from '+name(from)+' at '+h+' · 1 TOE',order,ready?4:-2);
          sources.add(from);
          if(ready) break;
        }
      }
      // One decoy near the line, with local stores left for the troops.
      const deployed=v.dummy_tanks?.[side]?.length;
      let offered=0;
      for(const h of v.dummy_tank_options||[]){
        const d=nearest(h,enemies), stock=depot(h);
        // Reserve a full issue for the stack. Treat crews as regular
        // troops here because their lower rate isn't in the public view.
        const reserve=troops(h).reduce((n,q)=>n+(q.kind==='hq'?1:4*q.toe),0);
        const ready=!deployed && occupied.has(h) && d>=2 && d<=5 &&
          !inNeed(h) && stock?.stores>=10+reserve;
        if(!ready && offered>=2) continue;
        const order={'place-dummy-tank':{hex:h}};
        if(valid(order)){
          add('decoy-'+h,'Place dummy tanks at '+h+' · 10 stores',order,ready?3:-2);
          offered++;
          if(ready) break;
        }
      }
    }
    function optional(){
      for(const pick of (v.withdrawal_pick_options||[]).slice(0,2)){
        if(pick.picked?.length) continue;
        const pieces=pick.candidates.slice(0,pick.count);
        if(pieces.length===pick.count) add('withdraw-'+pick.fills,'Withdraw '+list(pieces.map(name)),
          {'pick-withdrawal':{fills:pick.fills,pieces}},8);
      }
      for(const o of v.substitute_options||[]){
        for(const by of o.candidates.slice(0,3)) if(by!==o.by)
          add('substitute-'+o.piece+'-'+by,'Withdraw '+name(by)+' in place of '+name(o.piece),{'substitute-withdrawal':{piece:o.piece,by}},o.by?-2:7);
        if(o.by) add('substitute-'+o.piece,'Withdraw '+name(o.piece)+' after all',{'substitute-withdrawal':{piece:o.piece}},-2);
      }
      const leaving=v.withdrawals_due||{};
      for(const p of mine.filter(p=>leaving[p.id] && p.attached_to && !leaving[p.attached_to] && !rear.includes(at(p))).slice(0,2))
        check('detach-'+p.id,'Detach '+name(p.id)+' to withdraw',{detach:{piece:p.id}},9);
      // Keep draws and attacks ahead of the numerous optional fuel offers.
      // Waiting is useful within striking distance. Never toggle stop/wait.
      const raids=(v.raids||[]).filter(r=>!/\.stop$|\.wait\./.test(r.id)).map(raid=>{
        const watch=raid.id.endsWith('.wait') && nearest(raid.hex,enemies)<=4;
        return {raid,priority:watch?2:raid.priority??1};
      }).sort((a,b)=>b.priority-a.priority);
      for(const {raid,priority} of raids.slice(0,5))
        add('raid-'+raid.id,raid.title+' · '+raid.detail,{raid:raid.id},priority)
      if(phase==='organisation'){
        scouts();
        for(const {i,piece,to,next,action} of formationChanges(v)){
          if(!next)continue;
          const dest=to?(v.pieces[to].name||name(to)):'independent';
          const desc=action==='Detach' ? 'Detach '+name(piece)+' before transfer to '+dest :
            action==='Make independent' ? 'Make '+name(piece)+' independent' : action+' '+name(piece)+' to '+dest;
          // Take the historical transfer if already attached. Leave other formations intact.
          const ready=to==='unit:de:21-pz-div-hq' && action==='Transfer';
          check('parent-'+i,desc,next,ready?2:-1);
        }
        if(v.chariot_raid_plannable) add('chariot','Plan Alexandria raid','plan-chariot-raid',1);
        // Pull just enough to cover one full supply, from an actual
        // eligible HQ to an already-paid local convoy (§8.97).
        if(!v.combined && v.modules?.attached_trucks){
          for(const {piece,convoy,hex,trucks} of v.truck_release_options||[]){
            const hq=v.pieces[piece],target=v.supply_convoys?.[side]?.[convoy-1];
            if(hq?.side!==side||hq.kind!=='hq'||at(hq)!==hex||target?.hex!==hex||target.eliminated)continue;
            const need=30-target.trucks.medium-target.trucks.heavy;
            if(need<=0)continue;
            const medium=Math.min(need,trucks.medium),heavy=Math.min(need-medium,trucks.heavy);
            if(!medium&&!heavy)continue;
            check('release-trucks-'+convoy+'-'+piece,'Release '+medium+' medium + '+heavy+' heavy from '+
              label(hq)+' to convoy '+convoy+' at '+hex,
              {'release-attached-trucks':{piece,convoy,trucks:{light:0,medium,heavy}}},-3);
          }
        }
        if(v.supply_convoys?.[side] && !v.combined){
          for(const p of own.filter(p=>at(p) && p.motorised && ['supply-unit','dummy-supply-unit'].includes(p.kind))){
            const gap=(p.kind==='supply-unit'?30:6)-p.motorised;
            if(gap>0 && (v.motorisation?.[side]?.[at(p)]||0)>=gap)
              check('complete-'+p.id,'Complete transport for '+label(p)+' with '+gap+' points from '+at(p),
                {'attach-motorisation':{piece:p.id}},-2);
          }
        }
        // Keep side-local numbers even when another row has been wiped out.
        for(const [i,row] of (v.supply_convoys?.[side]||[]).entries()){
          if(row.eliminated) continue;
          const convoy=i+1, free=row.trucks.medium+row.trucks.heavy;
          for(const p of own.filter(p=>at(p)===row.hex && ['supply-unit','dummy-supply-unit'].includes(p.kind))){
            const held=p.motorised||0, need=p.kind==='supply-unit'?30:6;
            const points=Math.min(free,need-held);
            if(points>0) check('carry-'+convoy+'-'+p.id,'Assign '+points+' points from convoy '+convoy+
              ' to '+label(p)+' at '+row.hex,{'transfer-supply-transport':{piece:p.id,convoy,points}},-3);
            if(held) check('return-'+convoy+'-'+p.id,'Return '+held+' points from '+label(p)+
              ' to convoy '+convoy+' at '+row.hex,{'transfer-supply-transport':{piece:p.id,convoy,points:-held}},-3);
          }
        }
        for(const [i,p] of mine.filter(p=>p.kind==='combat' && p.toe && p.toe>(p.motorised||0) &&
          (v.motorisation?.[side]?.[at(p)]||0)>=p.toe && parseInt(p.cpa)<=10).slice(0,2).entries())
          check('motor-'+i,'Motorise '+label(p)+' at '+at(p),{'attach-motorisation':{piece:p.id}},-1);
      }
      if(phase==='organisation' || (phase==='truck-convoy' && v.prisoners?.[side]))
        // Prisoners without a guard escape as their captor's trucks have
        // moved (28.23); one point keeps those that stand still.
        for(const h of Object.keys(v.prisoners?.[side]||{}).filter(h=>!v.guards?.[side]?.[h]).slice(0,2))
          for(const p of mine.filter(p=>p.kind==='combat' && at(p)===h && p.toe>1)){
            const order={'detail-guards':{piece:p.id,points:1}};
            if(!valid(order)) continue;
            add('guard-'+h,'Guard the prisoners at '+h+' with '+label(p),order,2);
            break;
          }
      if(phase==='cw-fleet' && v.station_options?.ships.length){
        // Three ships at most go to shell the Axis on the coast, where a
        // Commonwealth unit is near enough to use the barrage. The others
        // stay in port, since every stage at sea costs two there.
        const guns=v.station_options.guns||{};
        const ships=v.station_options.ships, reach=new Set(v.station_options.hexes);
        const out=pcs.filter(p=>p.kind==='ship' && at(p)), sent=new Set(out.map(at));
        const inPort=ships.filter(id=>!at(v.pieces[id])).sort((a,b)=>(guns[b]||0)-(guns[a]||0));
        const targets=enemies.filter(h=>reach.has(h) && !sent.has(h) && theirs.some(p=>at(p)===h && p.kind==='combat'))
          .map(h=>[h,nearest(h,[...friendly])]).sort((a,b)=>a[1]-b[1]);
        for(const [i,ship] of inPort.slice(0,3).entries()){
          const [h,d]=targets[i]||[];
          if(h) add('station-'+ship,'Station '+name(ship)+' at '+h,{station:{ship,hex:h}},out.length<3 && d<=1?1:-1);
        }
        for(const h of sample(v.station_options.hexes).slice(0,3))
          add('station-'+h,'Station '+name(ships[0])+' at '+h,{station:{ship:ships[0],hex:h}},-1);
      }
      if(phase==='cw-fleet')
        for(const [ship,to] of sample(v.station_options?.transfers||[]))
          add('transfer-'+ship,'Send '+name(ship)+' to '+(to==='valletta'?'Valletta':'Alexandria'),{transfer:{ship,to}},-1);
      if(phase==='cw-fleet')
        for(const [piece,ship] of sample(v.station_options?.boardings||[]))
          add('embark-'+piece+'-'+ship,'Take '+name(piece)+' aboard '+name(ship),{embark:{piece,ship}},-1);
      if(phase==='reserve-designation' || seg==='reserve-release'){
        const releasing=seg==='reserve-release';
        const key=releasing?'release-reserve':'designate-reserve';
        for(const [i,p] of mine.filter(p=>!p.attached_to && !p.garrison_of && !!p.reserve===releasing).slice(0,2).entries())
          check('reserve-'+i,(releasing?'Release ':'Reserve ')+label(p)+' '+at(p),{[key]:{pieces:[p.id]}},-1);
      }
      if(phase==='repair'){
        let i=0;
        for(const {weapon,points} of v.tripoli_repairs||[])
          check('tripoli-repair-'+i++,'Repair '+points+' '+weapon+' at Tripoli',{'repair-tripoli':{weapon}},3);
        for(const {weapon,stage,points} of v.tripoli_tows||[])
          check('tripoli-tow-'+i++,'Tow '+points+' '+weapon+' toward Tripoli · '+(stage+1)+'/6',
            {'tow-tripoli':{weapon,stage,points}},stage>0?3:-1);
        for(const {hex,weapon} of (v.facility_repairs||[]).slice(0,2))
          check('facility-'+i++,'Repair '+weapon+' at '+hex,{'facility-repair':{hex,weapon}},2);
        for(const {hex,weapon,points} of (v.destroyed_tank_repairs||[]).slice(0,2))
          check('tanks-'+i++,'Restore '+points+' '+weapon+' at '+hex,{'repair-destroyed-tanks':{hex,weapon,points}},2);
        for(const [hex,wrecks] of Object.entries(v.broken_down||{})){
          if(i>=5) break;
          const w=wrecks.find(x=>x.side===side);
          if(w) check('fix-'+i++,'Repair '+w.weapon+' at '+hex,{repair:{hex,weapon:w.weapon}},1);
        }
      }
      if(phase==='patrol') for(const [i,p] of (v.patrol_options||[]).slice(0,2).entries()){
        const target=p.targets[0];
        if(target && p.points) add('patrol-'+i,'Patrol '+target+' from '+p.hex,{patrol:{sources:[[p.piece,1]],target}},-1);
      }
    }
    if(pending?.['set-up']) setup();
    else if(pending?.sealed) sealed();
    else if(pending?.['declare-zoc']){
      const hexes=pending['declare-zoc'].hexes;
      add('exert','Exert control from '+list(hexes),{'declare-zoc':{exerting:hexes}},3);
      add('decline','Exert no control',{'declare-zoc':{exerting:[]}});
    }
    else if(pending?.['fleet-strike']){
      add('strike','Strike the fleet in Alexandria','strike-fleet',4);
      add('keep','Keep the strike for later','pass');
    }
    else if(pending?.['harbour-damage']){
      const {points}=pending['harbour-damage'], {guns,usual}=v.harbour;
      const words=hits=>list(Object.entries(hits).map(([id,n])=>n+' on '+name(id)));
      const weakest=()=>{
        const hits={}; let left=points;
        for(const [id,n] of Object.entries(guns).sort((a,b)=>a[1]-b[1])){
          const part=Math.min(left,n);
          if(part) hits[id]=part;
          left-=part;
        }
        return hits;
      };
      add('damage-usual','Damage '+words(usual),{'spread-harbour-damage':{hits:usual}},4);
      add('damage-weakest','Damage '+words(weakest()),{'spread-harbour-damage':{hits:weakest()}});
      for(const [id] of Object.entries(guns).filter(([,n])=>n>=points).slice(0,6))
        add('damage-'+id,'Damage '+words({[id]:points}),{'spread-harbour-damage':{hits:{[id]:points}}});
    }
    else if(pending?.losses?.ask?.options){
      const {options,limits,needed,usual,halftracks}=pending.losses.ask;
      const words=losses=>list(losses.map(t=>t.points+' '+(t.weapon||'TOE')+' of '+name(t.piece)));
      // The points of one unit first, then the usual pick.
      const from=first=>{
        const left={...limits}, losses=[]; let owed=needed, tracks=halftracks?.[0]??Infinity;
        const rest=options.map((t,i)=>({...t,i})).sort((a,b)=>(b.piece===first)-(a.piece===first)||b.rate-a.rate);
        for(const {i,...t} of rest){
          const track=halftracks?.[1].includes(i);
          const n=Math.min(t.points,left[t.piece],Math.ceil(owed/t.rate),track?tracks:Infinity);
          if(owed<=0||n<=0) continue;
          losses.push({...t,points:n});left[t.piece]-=n;owed-=n*t.rate;if(track) tracks-=n;
        }
        return owed>0?null:losses;
      };
      add('losses-usual','Lose '+words(usual),'pass',4);
      for(const id of [...new Set(options.map(t=>t.piece))].slice(0,8)){
        const losses=from(id);
        if(losses) add('losses-'+id,'Lose '+words(losses),{'take-losses':{losses}});
      }
    }
    else if(pending?.['patrol-report'] && v.patrol_question){
      const {units,least,dummy_names}=v.patrol_question;
      const words=told=>list(told.map(u=>name(u.piece)+' at '+u.toe));
      const tell=(id,told,weight)=>add(id,'Tell the patrol of '+words(told),{'describe-to-patrol':{units:told}},weight);
      const by=order=>[...units].sort(order).slice(0,least);
      tell('patrol-told-weakest',by((a,b)=>a.toe-b.toe),4);
      tell('patrol-told-strongest',by((a,b)=>b.toe-a.toe));
      tell('patrol-told-high',by((a,b)=>a.toe-b.toe).map(u=>({...u,toe:u.toe+2})),2);
      if(dummy_names?.length){
        const dummy={piece:dummy_names[0],toe:10}, rest=by((a,b)=>a.toe-b.toe).slice(0,Math.max(0,least-1));
        add('patrol-told-dummy','Pass the dummy tanks off as '+name(dummy.piece),{'describe-to-patrol':{units:rest,dummy}},5);
      }
    }
    else if(pending?.['patrol-loss']?.pieces) for(const [i,id] of pending['patrol-loss'].pieces.slice(0,8).entries())
      add('patrol-loss-'+i,name(id)+' takes the loss to the patrol',{'take-patrol-loss':{piece:id}},i?0:2);
    else if(pending?.['forced-retreat']) retreat(pending['forced-retreat']);
    else if(pending?.reaction) movement('react');
    else if(pending?.['retreat-before-assault']) movement('retreat-before-assault');
    else if(phase==='initiative-declaration') {
      for(const player_a of [side,side==='axis'?'cw':'axis'])
        add('first-'+player_a,player_a+' moves first',{'declare-initiative':{player_a}});
    } else {
      optional();
      if(phase==='movement-combat'){
        const end=parse(game.preview(side,encode('end-segment')));
        if(seg==='movement') offMap();
        if(seg==='movement') movement('move',end.illegal?.reason.match(/^[A-E]\d{4}/)?.[0]);
        if(seg==='close-assault'){
          for(const h of (v.assaults_to_resolve||[]).slice(0,8))
            add('assault-'+h,'Resolve assault on '+h,{assault:{target:h}},6);
          for(const [i,o] of (v.anti_armour_releases||[]).slice(0,2).entries())
            check('release-'+i,'Commit '+name(o.piece)+' to '+o.target,{'release-anti-armour':o},7);
        }
        check('pass',seg==='close-assault'?'Finish assaults':'Finish movement and combat','pass');
        if(!end.illegal) add('end',seg==='reserve-release'?'Start another movement cycle':'End '+seg+' segment','end-segment',-1);
      } else {
        if(phase==='rail') movement('rail');
        pass();
      }
    }
    if(v.combined && pending?.sealed && entries.length>1){
      const saved=game.fork?null:game.save()
      for(let i=entries.length-1;i>=0;i--){
        const trial=game.fork?game.fork():game.constructor.load(saved)
        try{
          if(parse(trial.apply(side,encode(entries[i].order))).illegal)entries.splice(i,1)
        }finally{trial.free()}
      }
    }
    entries.sort((a,b)=>b.priority-a.priority);
    // F136 B snapshots a hex. Offer each destination once, after ordinary
    // actions so a bot can always leave the automatic return unchanged.
    if(entries.length && side==='axis' && !pending && v.rommel_return_options?.length){
      const back=v.rommel_return_hex||at(own.find(p=>p.kind==='commander'));
      meta.rommelReturn=back;
      const offered=new Set([back]);
      for(const piece of v.rommel_return_options){
        const hex=at(v.pieces[piece]);
        if(!hex || offered.has(hex))continue;
        offered.add(hex);
        add('rommel-'+hex,'Return Rommel to '+hex+' · '+name(piece),{'rommel-returns-to':{piece}});
      }
    }
    // 19.41: a detached unit can rejoin its assigned parent. Keep this
    // optional even when Pass was the only suggestion. A dated transfer or
    // withdrawal takes precedence over spending CP to restore the old link.
    if(!pending && phase==='organisation'){
      for(const p of mine){
        if(p.attached_to || !p.parent)continue;
        const parent=v.pieces[p.parent];
        if(parent?.side!==side || !unit(parent) || at(parent)!==at(p))continue;
        if(v.withdrawals_due?.[p.id] || v.withdrawals_due?.[parent.id] ||
           v.parent_shifts?.some(s=>s.piece===p.id))continue;
        const order={attach:{piece:p.id,to:parent.id}};
        const reply=parse(game.preview(side,encode(order)));
        if(reply.ok?.some(e=>e.attached?.piece===p.id && e.attached.to===parent.id))
          add('rejoin-'+p.id+'-'+parent.id,name(p.id)+' · Rejoin '+name(parent.id)+' at '+at(p)+' · 1 CP each',order);
      }
    }
    for(const e of entries) delete e.priority;
    return result;
  }
  const read=game=>parse(game.view());
  function candidates(game,v=read(game)) { return decision(game,v).entries; }
  function choose(game,v=read(game)) { return candidates(game,v)[0]?.id??null; }
  function brief(game,v=read(game)) {
    const {entries,meta}=decision(game,v);
    const legal=Object.fromEntries(entries.map(e=>[e.id,e.description]));
    const {game_turn:turn,stage,phase,half,segment}=v.clock;
    const result={scenario:v.scenario,side:v.to_act,turn,stage,phase,half,segment,
      pending:v.pending?.sealed?.step||Object.keys(v.pending||{})[0]||null};
    if(v.over) return {...result,over:{axis:v.over.axis,cw:v.over.cw,points:v.over.points},legal};
    if(v.combined)result.rules='combined'
    if(v.ruleset?.F118 && !v.support && (phase==='movement-combat'||v.pending?.sealed))
      result.gunLosses=v.ruleset.F118===2?'included in assault losses':'additional to assault losses'
    if(v.ruleset?.F122 && ['stores','logistics','convoy'].includes(v.support?.phase))
      result.hungerRounding=v.ruleset.F122===2?'per side and hex, largest remainders first':'per unit'
    if(v.field){
      const units=Object.values(v.field.units)
      result.readiness={dry:units.filter(x=>x.dry>0).length,short:units.filter(x=>x.short>0).length,
        pinned:v.field.pins.filter(id=>v.pieces[id]?.side===v.to_act).length,
        air:v.field.markers.reduce((n,m)=>n+(m.air||0),0),trucks:v.field.markers.reduce((n,m)=>n+(m.truck||0),0)}
    }
    const forces=Object.values(v.pieces).filter(p=>p.kind==='combat' && at(p));
    const held=new Map(forces.map(p=>[at(p),p.side]));
    const objectivesBySide=Object.fromEntries(objectives(v).map(h=>[h,held.get(h)||'-']));
    return {...result,goal:goal(v),occupied:objectivesBySide,weather:v.weather,...meta,
      recommended:entries[0]?.id??null,legal};
  }
  // Finish from the current deployment, including a partly hand-placed one.
  // A full view regenerates every available works hex (several thousand on
  // the last two scenarios). Reuse that list between orders. Each placement
  // still goes through the real engine; a stale offer is simply skipped.
  function deploy(game,view=read(game),onOrder=null,sideOnly=null) {
    let count=0;
    while(view.pending?.['set-up'] && (!sideOnly || view.to_act===sideOnly)){
      const start=count, side=view.to_act;
      let ended=false;
      function issue(order){
        if(ended) return false;
        const response=parse(game.apply(side,encode(order)));
        if(response.illegal) return false;
        count++;
        ended=response.ok.includes('set-up-complete');
        if(onOrder) onOrder(side,order,response.ok);
        return true;
      }
      for(const u of view.start_upgrades||[]) issue({'upgrade-at-start':{piece:u.piece}});
      // Own placements are the only projected values used by setupChoices.
      const workView={...view,pieces:{...view.pieces}};
      for(const p of Object.values(view.pieces)){
        if(ended) break;
        if(p.side!==side || !p.location?.pending) continue;
        const choices=setupChoices(workView,p,parse(game.placements(p.id)));
        for(const hex of choices) if(issue({place:{piece:p.id,hex}})){
          workView.pieces[p.id]={...p,location:{hex}};
          break;
        }
      }
      for(const q of view.motorisation_to_place?.[side]||[]){
        if(!issue({'place-motorisation':{hex:q.hexes[0],points:q.points}})) break;
      }
      const w=view.work_options;
      if(w && !ended && !(w.may_pass && issue('pass'))){
        let left=w.required_left;
        for(const item of ['fortification','real-minefield','dummy-minefield']){
          const facing=[...new Set(Object.values(view.pieces).filter(p=>p.side!==side && p.location?.hex).map(p=>p.location.hex))];
          const sites=item==='fortification'||!facing.length?w[item]||[]:[...w[item]||[]].map(hex=>[nearest(hex,facing),hex]).sort((x,y)=>x[0]-y[0]).map(x=>x[1]);
          for(const hex of sites){
            if(!left || ended) break;
            if(issue({'place-work':{item,hex}})) left--;
          }
        }
      }
      if(count===start && !issue('pass')) throw Error('No automatic setup choice for '+side+'. Review remaining placements.');
      view=read(game);
    }
    return {view,count};
  }
  globalThis.LandOrders=Object.freeze({brief,candidates,choose,deploy,rebuildWarning,formationChanges});
})();
