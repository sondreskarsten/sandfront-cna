(() => {
'use strict';
const $=id=>document.getElementById(id);
const shapes={
  menu:'M3 6h18M3 12h18M3 18h18',close:'M5 5l14 14M5 19L19 5',plus:'M5 12h14M12 5v14',minus:'M5 12h14',
  left:'M15 5l-7 7 7 7',right:'M9 5l7 7-7 7',down:'M5 9l7 7 7-7',up:'M5 15l7-7 7 7',next:'M4 12h15M13 5l7 7-7 7',
  end:'M3 5l7 7-7 7M12 5l7 7-7 7',step:'M6 5l10 7-10 7zM19 5v14',play:'M6 4l13 8-13 8z',pause:'M7 5v14M17 5v14',
  undo:'M4 11l5-6m-5 6 5 5M4 11h10a6 6 0 0 1 6 6v2',
  layers:'M2 8l10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5',
  grid:'M12 2l9 5v10l-9 5-9-5V7z',fit:'M3 9V3h6m6 0h6v6m0 6v6h-6M9 21H3v-6M8 12h8M12 8v8',
  log:'M4 4h16v16H4zM8 8h8m-8 4h8m-8 4h5',
  book:'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
  cpu:'M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3',
  person:'M5 21v-2a7 6 0 0 1 14 0v2M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z',
  people:'M2 20v-2a6 5 0 0 1 12 0v2m-3-13a3 3 0 1 1-6 0 3 3 0 1 1 6 0Zm5-3a3 3 0 1 1 0 6m1 4q5 0 5 6',
  sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  wind:'M2 8h12c5 0 5-6 0-5M3 12h16c4 0 4-5 1-5M2 16h10c5 0 4 6 1 5',
  fuel:'M4 6l3-3h10v3h2l1 2v13H4zM8 6h6M8 11l8 7m0-7-8 7',
  ammo:'M3 11v9h4v-9L5 5zM10 8v12h4V8l-2-5zM17 11v9h4v-9l-2-6zM3 16h4m3 0h4m3 0h4',
  supply:'M3 7l9-4 9 4-9 4zM3 7v11l9 4 9-4V7M12 11v11M7 5l9 4v5',
  flag:'M5 22V3q4-2 8 0t8 0v11q-4 2-8 0t-8 0',
  star:'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z',
  anchor:'M12 8v13M8 11h8M3 14q2 7 9 7t9-7M3 14l4 2m14-2-4 2M15 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  move:'M12 2v20M2 12h20M8 6l4-4 4 4m-8 12 4 4 4-4M6 8l-4 4 4 4m12-8 4 4-4 4',
  attack:'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 1v6m0 10v6M1 12h6m10 0h6M11 12h2',
  dig:'M17 3l4 4-4 4-4-4zM15 9l-6 6M7 12l5 5-3 3-6 1 1-6Z',
  refit:'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',
  air:'M10 9l-8 5v2l8-2v5l-3 2v1l5-1 5 1v-1l-3-2v-5l8 2v-2l-8-5V5q-2-6-4 0z',
  shield:'M12 2l8 3v6q0 7-8 11-8-4-8-11V5z',
  check:'M4 12l5 5L20 6',pin:'M19 10c0 5-7 12-7 12S5 15 5 10a7 7 0 1 1 14 0ZM14 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  save:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',load:'M12 16V3m-5 5 5-5 5 5M4 16v5h16v-5',
  copy:'M8 8h13v13H8zM4 16H3V3h13v1',
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l4 2',
  sound:'M3 9h4l5-4v14l-5-4H3zM16 9q3 3 0 6M19 6q6 6 0 12',
  mute:'M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6'
};
const icon=(what,n=18)=>'<svg width="'+n+'" height="'+n+'" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="'+shapes[what]+'"/></svg>';
const escapeHtml=v=>String(v).replace(/[&<>"']/g,a=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[a]));
const btn=(id,name,sym,title='',cls='',off=false)=>`<button data-act="${id}" aria-label="${title||name}" title="${title||name}" class="${cls}" ${off?'disabled':''}>${sym?icon(sym):''}${name?'<span>'+name+'</span>':''}</button>`;
const {hexes,unitAt,supplied,types,label,rate}=Sand,{point,polygon}=Chart;
const format=n=>String(n).padStart(2,'0');
const pretty=t=>t[0].toUpperCase()+t.slice(1);
const sides=['axis','allies'];
const roles={human:'Human',bot:'Computer',model:'LLM',json:'JSON orders'};
const opts={grid:true,supply:false,coords:false,units:true};
const defaults={axis:'human',allies:'bot'};
const model={axis:null,allies:null};
const storageKey='sandfront:1';
let s=Sand.newGame(), players={...defaults}, speed=1, sound=false, saved=true;
try{
  const stored=JSON.parse(localStorage.getItem(storageKey));
  if(stored){
    Sand.validate(stored.s);s=stored.s;
    if(sides.every(side=>Object.hasOwn(roles,stored.players[side]))) players=stored.players;
    sound=!!stored.sound;
    if([1,2,5].includes(stored.speed))speed=stored.speed;
  }
}catch{saved=false;}
const auto=()=>!s.over&&['bot','model'].includes(players[s.side]);
const human=()=>!s.over&&players[s.side]==='human';
let replay=null, replayTimer;
let selected=s.units.find(u=>u.side===s.side)?.id||s.units[0].id;
let tab='unit',mode='move',focus=null,list=[],undo=[],paused=auto(),pending=[],activity='',serial=0,controller=null,timer,noticeTimer;
let manualPage=0, scale=1,zoom=window.innerWidth<=535?1.55:1, shiftX=window.innerWidth<=535?34:0,shiftY=0,drag=null,audio;
const current=()=>s.units.find(u=>u.id===selected);
const available=()=>list.filter(a=>a.unit===selected);
const modal=$('modal');
const theatre=createTheatre({icon,btn,escapeHtml,show,format});
const pos=id=>point(hexes[id]);
const place=id=>'translate('+pos(id).join(' ')+')';
const faction=(side)=>`<svg class="insignia ${side}" viewBox="0 0 36 40" aria-hidden="true"><path d="M2 2H34V22Q32 33 18 38Q4 33 2 22Z" fill="currentColor"/><path d="M5 5H31V22Q29 30 18 35Q7 30 5 22Z" fill="none" stroke="#ffefce" opacity=".64"/><path fill="#fff1d1" d="${side==='axis'?'M8 11L18 17L28 11V16L18 22L8 16ZM8 19L18 25L28 19V23L18 29L8 23Z':'M18 8L21 15L29 16L23 21L25 29L18 24L11 29L13 21L7 16L15 15Z'}"/></svg>`;
function save(){
  if(replay)return;
  try{localStorage.setItem(storageKey,JSON.stringify({s,players,sound,speed}));saved=true;}catch{saved=false;}
}
function notify(msg,time=3000){
  clearTimeout(noticeTimer);$('notice').hidden=false;$('notice').textContent=msg;
  noticeTimer=setTimeout(()=>$('notice').hidden=true,time);
}
function playSound(kind){
  if(!sound||!window.AudioContext)return;
  try{
    audio??=new AudioContext();audio.resume();
    const t=audio.currentTime;
    const hit=['air','fire','attack'].includes(kind),pass=kind==='end';
    const o=audio.createOscillator(),g=audio.createGain();
    o.type=hit?'triangle':'sine';
    o.frequency.setValueAtTime(hit?170:pass?330:750,t);
    o.frequency.exponentialRampToValueAtTime(hit?30:pass?490:260,t+(hit?.3:.07));
    g.gain.setValueAtTime(hit?.32:.11,t);g.gain.exponentialRampToValueAtTime(.001,t+(hit?.52:pass?.35:.12));
    o.connect(g).connect(audio.destination);o.start(t);o.stop(t+.55);
  }catch{}
}
function header(){
  theatre.heading(s);
  const d=new Date(Date.UTC(1942,4,26+3*(s.turn-1)));
  $('calendar').innerHTML=`<strong>Turn ${format(s.turn)} <i>/ 18</i></strong><small>${d.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})}</small>`;
  $('weather').innerHTML=icon(s.weather==='Sandstorm'?'wind':'sun',24)+'<span>'+s.weather+'</span>';
  $('weather').title={Heat:'Mechanised movement costs 1 extra fuel.',Clear:'Normal movement, air and combat.',Sandstorm:'−2 movement, −1 attack. Guns range 2. Aircraft grounded.'}[s.weather];
  const stock=s.pool[s.side];
  $('stores').innerHTML=['fuel','ammo','supply'].map(k=>`<div title="${label(s.side)} · ${pretty(k)} · +${Sand.income(s,s.side)[k]} from turn 2 · Capacity 18">${icon(k,24)}<div><small>${k}</small><b>${stock[k]}</b></div></div>`).join('');
  $('tools').innerHTML=(replay?btn('exitReplay','Exit replay','close'):btn('controllers','Commanders','cpu'))+btn('manual','','book','Field manual (?)')+btn('sound','',sound?'sound':'mute',sound?'Mute sound':'Enable sound')+(replay?btn('speed',speed+'×',null,'Replay speed','rate-control'):btn('menu','','menu','Campaign menu'));
  $('scores').innerHTML=sides.map(side=>`<div>${faction(side)}<span>${label(side)}</span><b>${s.score[side]}</b><em title="Points from current holdings">+${rate(s,side)}</em></div>`).join('<small>VP</small>');
  $('command').innerHTML=faction(s.side)+`<div><small>${s.over?'Campaign complete':'Active side'}</small><h2>${label(s.side)} Command</h2></div><div id="role">${icon(players[s.side]==='human'?'person':'cpu',15)}${roles[players[s.side]]}${icon('down',12)}</div>`;
  if(replay)$('role').textContent='Replay';
  $('command').disabled=!!replay;
  $('tabs').innerHTML=['unit','forces','objectives'].map(t=>btn(t,pretty(t),{unit:'shield',forces:'people',objectives:'flag'}[t],'',t===tab?'active':'')).join('');
  const event=s.log.at(-1);
  $('ticker').innerHTML=icon('log',19)+'<b>Field log</b><i>T'+format(event.turn)+'</i><span>'+escapeHtml(activity||event.text)+'</span>'+icon('up',15);
}
function resize(){
  const w=$('viewport').clientWidth,h=$('viewport').clientHeight;
  scale=Math.min(w/Chart.W,h/Chart.H)*zoom;
  const dx=Math.max(0,(Chart.W*scale-w)/2),dy=Math.max(0,(Chart.H*scale-h)/2);
  // Leave the southern row accessible above the map controls, including
  // when a portrait screen first opens at a closer zoom.
  const bottom=Math.max($('maptools').offsetHeight,$('journal').offsetHeight)+(w<600?10:21);
  const lift=Math.max(0,(h-Chart.H*scale)/2+829*scale-h+bottom);
  shiftX=Math.min(dx,Math.max(-dx,shiftX));shiftY=Math.min(dy,Math.max(-dy,shiftY));
  const x=(w-Chart.W*scale)/2+shiftX,y=(h-Chart.H*scale)/2+shiftY-Math.max(0,lift-dy);
  $('world').style.transform=`translate(${x}px,${y}px) scale(${scale})`;
}
function magnify(mult,x=0,y=0){
  const prev=zoom;zoom=mult?Math.max(1,Math.min(3.5,prev*mult)):1;
  shiftX=x+(shiftX-x)*zoom/prev;shiftY=y+(shiftY-y)*zoom/prev;
  resize();clearTip();
}
function clearTip(){ $('tip').hidden=true;$('path').innerHTML=''; }
function mapTools(){
  $('maptools').innerHTML='<div class="float">'+btn('out','','minus','Zoom out')+btn('fit','','fit','Fit map')+btn('in','','plus','Zoom in')+'</div><div class="float">'+btn('layers','Map layers','layers')+btn('legend','','grid','Map key')+'</div>';
  $('layerbox').innerHTML=Object.entries({grid:'Hex grid',units:'Unit counters',supply:'Supply',coords:'Coordinates'}).map(([k,v])=>`<label><input type="checkbox" data-layer="${k}" ${opts[k]?'checked':''}>${v}</label>`).join('');
}
function initBoard(){
  Chart.draw($('relief'));
  const all=Object.values(hexes);
  const poly=h=>`<polygon points="${polygon(...point(h))}"/>`;
  $('grid').innerHTML=all.map(poly).join('');
  $('hits').innerHTML=all.map(h=>`<polygon role="button" aria-label="${h.id}" tabindex="${h.id===current().at?0:-1}" data-hex="${h.id}" points="${polygon(...point(h))}"/>`).join('');
  mapTools();resize();
}
function options(){
  if(replay||!human()||tab!=='unit'||!opts.units)return [];
  if(mode==='air')return list.filter(a=>a.kind==='air');
  return available().filter(a=>mode==='attack'?a.damage:mode==='move'?a.kind==='move'||a.damage:false);
}
function drawMap(){
  const reach=Sand.supplyMap(s,s.side),all=Object.values(hexes);
  $('grid').style.display=opts.grid?'':'none';
  $('lines').innerHTML=all.map(h=>{
    const [x,y]=point(h);
    return (opts.supply?`<polygon points="${polygon(x,y,54)}" fill="${reach.has(h.id)?'#57834236':'#75362632'}" stroke="${reach.has(h.id)?'#527348':'#974637'}" stroke-width="1.8"/>`:'')+
      (opts.coords?`<text class="coord" x="${x}" y="${y+42}">${h.id}</text>`:'');
  }).join('');
  $('towns').innerHTML=Object.keys(s.owner).map(p=>{
    const h=hexes[p],unit=opts.units&&unitAt(s,p),side=s.owner[p]||'neutral';
    const dy=unit?-43:(p==='F8'?39:-30);
    return `<g transform="${place(p)}" class="town ${side}">${unit?'':`<circle r="16" fill="#493e2a" opacity=".5" cy="2"/><circle r="15" stroke="#fff1c9" stroke-width="2.6" fill="currentColor"/><g transform="translate(-10,-10)" color="#ffefc7">${icon(h.base?'flag':'star',20)}</g>`}
      <text y="${dy}" class="${h.base?'hq':''}">${h.name}</text>
      ${h.port?`<g transform="translate(${p==='N4'? -87:-13*h.name.length/2-21},${dy-14})" class="anchor">${icon('anchor',20)}</g>`:''}</g>`;
  }).join('');
  const actions=options();
  for(const cell of $('hits').children){
    const p=cell.dataset.hex,u=unitAt(s,p),h=hexes[p],a=actions.find(o=>o.to===p);
    cell.toggleAttribute('data-order',!!a);
    cell.setAttribute('aria-label',[p,h.name||h.terrain,u&&opts.units?u.name+' '+u.hp+' strength':'',a?a.kind+' '+preview(a):''].filter(Boolean).join(', '));
  }
  $('targets').innerHTML=actions.map(a=>{
    const [x,y]=pos(a.to);
    return a.kind==='move'?`<polygon class="reachable" points="${polygon(x,y,53.7)}"/><circle class="dest" cx="${x}" cy="${y}" r="7"/>`:
      `<polygon class="danger" points="${polygon(x,y,53)}"/>`;
  }).join('');
  const network={axis:Sand.supplyMap(s,'axis'),allies:Sand.supplyMap(s,'allies')};
  $('pieces').innerHTML=opts.units?s.units.map(u=>{
    const own=u.side===s.side, active=tab==='unit'&&u.id===selected&&mode!=='air';
    const attack=actions.some(a=>a.to===u.at&&a.damage);
    const linked=network[u.side].has(u.at);
    const status=!linked?'!':u.dug?'▰':own&&u.done?'✓':own&&u.moved?'•':'';
    const [x,y]=pos(u.at);
    const iconSvg=FieldArt.icon(u.type,u.id).replace('<svg ','<svg width="52" height="26" x="-26" y="-24" ');
    return `<g data-piece="${u.id}" transform="translate(${x} ${y})" class="counter ${u.side} ${own&&u.done?'spent':''}">
      ${active?`<polygon class="selected" points="${polygon(0,0,54)}"/>`:''}
      ${active||attack?`<rect class="outline ${attack?'alert':''}" x="-38" y="-33" width="76" height="66" rx="7"/>`:''}
      <rect x="-34" y="-24" width="68" height="59" rx="5" fill="#3e301e77"/>
      <rect x="-34" y="-26" width="68" height="59" rx="5" fill="#48311c"/>
      <rect x="-34" y="-29" width="68" height="58" rx="5" fill="currentColor" stroke="#342918" stroke-width="2"/>
      <rect x="-31" y="-26" width="62" height="52" rx="3" fill="url(#bevel)" stroke="#ffedcdaa" stroke-width="1.6"/>
      <path d="M-30 4h60" stroke="#fff4ca66" stroke-width="1"/>
      <g color="#fff3d7" transform="scale(${u.side==='axis'?1:-1} 1)">${iconSvg}</g>
      <text class="code" x="-25" y="21">${u.id}</text>
      <text class="hp" x="25" y="22">${u.hp}</text>
      ${status?`<circle cx="29" cy="-23" r="11" fill="${!linked?'#aa311f':'#293e32'}" stroke="#f6e1ae" stroke-width="1.5"/><text class="state" x="29" y="-17">${status}</text>`:''}
    </g>`;
  }).join(''):'';
}
function costText(a){
  return ['fuel','ammo','supply'].filter(k=>a[k]).map(k=>a[k]+' '+k).join(' · ')||'No stores';
}
function formatDamage(a){
  const v=unitAt(s,a.to);
  return Math.min(v.hp,Math.max(1,a.damage-1))+'–'+Math.min(v.hp,a.damage+1);
}
function preview(a){
  if(a.kind==='move')return a.cost+' MP · '+costText(a);
  return formatDamage(a)+' damage · '+costText(a);
}
function hover(id,ev){
  const h=hexes[id],u=unitAt(s,id),v=$('viewport').getBoundingClientRect(),t=$('tip');
  const a=options().find(o=>o.to===id);
  let body=`<b>${id} · ${h.name||(h.road?'Coastal road':pretty(h.terrain))}</b>`;
  if(u&&opts.units)body+='<div>'+u.name+' · '+u.hp+'/10 · '+(supplied(s,u)?'Supplied':'Isolated')+'</div>';
  if(h.name)body+='<div>'+(s.owner[id]?label(s.owner[id]):'Neutral')+' · '+(h.base?'Headquarters':h.vp+' VP / turn')+(h.port?' · Port':'')+'</div>';
  if(a){
    body+='<div class="gold">'+pretty(a.kind)+' · '+preview(a)+'</div>';
    const route=a.path?[current().at,...a.path].map(p=>pos(p).join(',')).join(' '):'';
    $('path').innerHTML=route?`<polyline points="${route}" fill="none" stroke="#ffeeb7" stroke-width="8" stroke-linejoin="round"/><polyline class="course" points="${route}" fill="none" stroke="#573b24" stroke-width="4.5" stroke-linecap="round" stroke-dasharray="7 9" marker-end="url(#arrow)"/>`:'';
  }else{
    $('path').innerHTML='';
    body+='<div>'+Sand.moveCost(h)+' MP · '+(Sand.cover[h.terrain]+(h.name?1:0))+' cover</div>';
  }
  t.innerHTML=body;t.hidden=false;
  let x=ev.clientX-v.left+17,y=ev.clientY-v.top+18;
  if(x+t.offsetWidth>v.width-6)x-=t.offsetWidth+34;
  if(y+t.offsetHeight>v.height-6)y-=t.offsetHeight+36;
  t.style.left=Math.max(6,x)+'px';t.style.top=Math.max(6,y)+'px';
}
function unitPanel(u){
  const mine=u.side===s.side,h=hexes[u.at],linked=supplied(s,u),type=types[u.type];
  const actions=available(), can=kind=>human()&&actions.some(a=>a.kind===kind);
  const gun=u.type==='guns',strike=gun?'fire':'attack',canAir=human()&&list.some(a=>a.kind==='air');
  const actionBtn=(id,name,sym,enabled,why)=>btn(id,name,sym,enabled?name:why,(mode===id&&enabled?'chosen ':''),!enabled);
  const armour=Sand.cover[h.terrain]+(h.name?1:0)+(u.dug?2:0);
  const stats=[['move','Move',u.done||u.moved?0:Sand.mp(s,u,linked)],['attack','Attack',type.attack],['shield','Cover',armour]];
  const title=`<div class="unithead"><div><small class="${u.side}">${u.id} &nbsp; / &nbsp; ${escapeHtml(CampaignHistory.units[u.id].origin)} &nbsp; / &nbsp; ${type.name}</small><h1>${u.name}</h1></div><div class="cycle">${btn('prevUnit','','left','Previous unit')}${btn('nextUnit','','right','Next unit (N)')}</div></div>`;
  const figure=`<button data-act="chapter:formations/${u.id}" aria-label="View history of ${u.name}" title="Formation profile (I)" class="plate">
    ${theatre.stage(u)}<span class="enlarge">${icon('fit',14)}</span><span class="plate-caption"><span>${icon('pin',14)}${u.at} · ${h.name||(h.road?'Road':pretty(h.terrain))}</span><span class="${linked?'linked':'isolated'}"><i></i>${linked?'In supply':'Isolated'}</span></span></button>`;
  const health=`<div class="strength"><small>Strength</small><div>${Array.from({length:10},(_,i)=>'<i class="'+(i<u.hp?'full':'')+'"></i>').join('')}</div><b>${u.hp}<em>/10</em></b></div>`;
  const statsRow='<div class="stats">'+stats.map(([ic,name,n])=>'<div>'+icon(ic,16)+name+'<b>'+n+'</b></div>').join('')+'</div>';
  const orders=`<div class="orderhead"><small>Orders</small><span>${!mine?'Enemy formation':u.done?'Orders complete':u.moved?'Moved':u.dug?'Dug in':'1 CP each'}</span></div>
  <div class="ordergrid">
   ${actionBtn('move','Move','move',can('move'),'No reachable destinations')}
   ${actionBtn('attack',gun?'Fire':'Attack','attack',can(strike),'No target in range or insufficient ammo')}
   ${actionBtn('dig','Dig in','dig',can('dig'),'Requires an unmoved, unentrenched unit')}
   ${actionBtn('refit','Refit','refit',can('refit'),'Requires a damaged, supplied, unmoved unit and 2 supply')}
  </div>
  <button class="air ${mode==='air'?'chosen':''}" data-act="air" ${canAir?'':'disabled'} title="Strike within 3 hexes of a friendly unit">${icon('air',20)} Air strike <span>${s.airUsed?'Used':s.weather==='Sandstorm'?'Grounded':icon('fuel',15)+' 2 '+icon('ammo',15)+' 2'}</span></button>`;
  const hint=s.over?s.over.reason:!human()?(players[s.side]==='json'?'Enter a JSON batch to give orders.':paused?'Command paused. Resume or step one order.':'Automated command in progress.'):
    !s.cp?'No command points left. End your turn.':mode==='air'?'Choose a marked target for an air strike.':
    !mine?'Select a friendly unit to give orders.':mode==='attack'?'Select a red target to preview combat.':
    can('move')?'Select a highlighted hex to move.':can(strike)?'Choose a marked target to attack.':
    u.done||u.moved?'Select another formation to give orders.':'Choose a unit or issue an available order.';
  return title+figure+health+statsRow+orders+'<p class="hint">'+hint+'</p>';
}
function forces(){
  return sides.map(side=>{
    const troops=s.units.filter(u=>u.side===side);
    return `<div class="group"><small>${label(side)} forces</small><b>${troops.length} / 7</b></div>`+troops.map(u=>
      `<button class="unitrow" data-act="select:${u.id}"><div class="portrait ${u.side}">${FieldArt.icon(u.type,u.id)}</div><div><b>${u.name}</b><small>${u.id} · ${u.at} · ${!supplied(s,u)?'Isolated':u.dug?'Dug in':u.done?'Finished':u.moved?'Moved':types[u.type].name}</small></div><strong>${u.hp}</strong>${icon('right',14)}</button>`).join('');
  }).join('');
}
function objectives(){
  return `<h2>Victory points</h2><div class="rates">${sides.map(side=>`<div>${faction(side)}<span>${label(side)}<b>${s.score[side]} VP</b></span><em>+${rate(s,side)}</em></div>`).join('')}</div>
  <p>Hold sites through the end of each full turn. Destroy a formation for 2 VP. Take the enemy HQ or eliminate their army for instant victory.</p>`+
  Object.keys(s.owner).map(p=>{
    const h=hexes[p],side=s.owner[p]||'neutral';
    return `<div class="site-row"><button class="unitrow" data-act="locate:${p}"><div class="badge ${side}">${icon(h.base?'flag':'star')}</div><div><b>${h.name}</b><small>${p} · ${side==='neutral'?'Neutral':label(side)}${h.port?' port':''}</small></div><b>${h.base?'HQ':h.vp+' VP'}</b></button>${btn('chapter:places/'+p,'','book',h.name+' history')}</div>`;
  }).join('');
}
function panel(sliding=false){
  $('sheet').innerHTML=tab==='forces'?forces():tab==='objectives'?objectives():unitPanel(current());
  if(replay){
    $('sheet').querySelectorAll('.ordergrid button,.air').forEach(b=>b.disabled=true);
    const hint=$('sheet').querySelector('.hint');
    if(hint)hint.textContent=s.over?s.over.reason:'Replay · Live game preserved.';
    if(!sliding)$('controls').innerHTML='<div class="cp"><small>'+replay.title+'</small><b id="replayCount"></b></div><input aria-label="Replay position" type="range" id="scrub" min="0" max="'+replay.ids.length+'"><div class="bar">'+btn('back','','left','Previous order','undo')+btn('replayPlay',replay.running?'Pause':'Play',replay.running?'pause':'play','','primary')+btn('forward','','right','Next order','undo')+btn('exitReplay','','close','Exit replay','undo')+'</div>';
    $('scrub').value=s.history.length;$('replayCount').textContent=s.history.length+' / '+replay.ids.length;
    return;
  }
  const cp=`<div class="cp"><small>Command points</small><div>${Array.from({length:7},(_,i)=>'<i class="'+(i<s.cp?'full':'')+'"></i>').join('')}</div><b>${s.cp}<em> / 7</em></b></div>`;
  let controls;
  if(s.over)controls=btn('result','Campaign results','flag','','primary');
  else if(human())controls=btn('undo','','undo','Undo last order','undo',!undo.length)+'<button data-act="end" class="primary">End turn '+icon('end',22)+'</button>';
  else if(auto())controls=btn('speed',speed+'×',null,'Playback speed','undo')+btn('step','','step','Play one order','undo',!paused)+btn('pause',paused?'Resume':'Pause',paused?'play':'pause','','primary');
  else controls=btn('orders','Enter orders','cpu','','primary');
  $('controls').innerHTML=cp+'<div class="bar">'+controls+'</div>';
}
function render(sliding=false){
  theatre.clear();clearTip();list=Sand.legal(s);
  if(!current())selected=(s.units.find(u=>u.side===s.side)||s.units[0]).id;
  header();drawMap();panel(sliding);
}
function selectUnit(id,locate=false){
  selected=id;tab='unit';mode='move';opts.units=true;mapTools();render();$('sheet').scrollTop=0;
  const stop=$('hits').querySelector('[tabindex="0"]');
  if(stop)stop.setAttribute('tabindex','-1');
  $('hits').querySelector('[data-hex="'+current().at+'"]').setAttribute('tabindex','0');
  if(locate||zoom>1)centerOn(current().at,false);
}
function cycle(dir=1){
  const own=s.units.filter(u=>u.side===s.side);
  if(!own.length)return;
  const start=own.findIndex(u=>u.id===selected);
  selectUnit(own[(start+dir+own.length)%own.length].id);
}
function centerOn(id,mark=true){
  const [x,y]=pos(id);
  shiftX=(Chart.W/2-x)*scale;shiftY=(Chart.H/2-y)*scale;resize();
  if(mark)theatre.locate(id);
}
function inspect(id){
  clearTip();$('layerbox').hidden=true;
  const action=options().find(a=>a.to===id),u=unitAt(s,id);
  if(action){
    if(action.kind==='move')issue(action.id);
    else confirmStrike(action);
  }else if(u&&opts.units) selectUnit(u.id);
  else if(hexes[id].name)theatre.journal(s,'places',id,selected);
  else {
    const h=hexes[id];notify(id+' · '+(h.name||(h.road?'Coastal road':pretty(h.terrain)))+' · '+Sand.moveCost(h)+' MP · '+(Sand.cover[h.terrain]+(h.name?1:0))+' cover · '+(Sand.supplyMap(s,s.side).has(id)?'In supply':'Isolated'),2050);
  }
}
function stop(keepBatch=false){
  serial++;clearTimeout(timer);controller?.abort();controller=null;
  activity='';if(!keepBatch)pending=[];
}
function issue(id,fromAuto=false){
  const action=list.find(a=>a.id===id);
  if(!action||s.over||(!fromAuto&&!human()))return;
  const prior=s;
  s=Sand.apply(s,id);playSound(action.kind);
  if(!fromAuto&&id!=='end')undo.push(prior);
  if(id==='end'){
    undo=[];tab='unit';pending=[];selected=s.units.find(u=>u.side===s.side)?.id;
  }else if(action.unit){selected=action.unit;}
  if(!fromAuto&&auto())paused=false;
  mode='move';activity='';save();render();
  if(action.to&&zoom>1)centerOn(action.to,false);
  theatre.motion(prior,s,action,fromAuto?speed:1);
  if(s.over){stop();result();return;}
  if(fromAuto)return;
  if(auto())schedule();
}
function schedule(){
  clearTimeout(timer);
  if(!replay&&auto()&&!paused&&!modal.open)timer=setTimeout(()=>robot(false),800/speed);
}
async function robot(single){
  if(!auto()||modal.open||controller||(!single&&paused))return;
  const token=serial;
  try{
    if(!pending.length&&players[s.side]==='model'){
      controller=new AbortController();
      activity=label(s.side)+' · Waiting for model orders…';header();
      const response=await fetch('/api/plan',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({state:s}),signal:controller.signal});
      const plan=await response.json();
      if(serial!==token)return;
      controller=null;
      if(!response.ok)throw Error(plan.error||'Model could not plan this turn.');
      pending=plan.ids;
    }
    const id=players[s.side]==='bot'?Planner.choose(s):pending.shift();
    if(!list.some(a=>a.id===id))throw Error('The commander returned an illegal order.');
    issue(id,true);
    if(!single)schedule();
  }catch(error){
    if(serial!==token)return;
    paused=true;stop();render();show('Command paused','<p>'+escapeHtml(error.message)+'</p><p>Resume to retry, or change the active commander.</p>'+btn('controllers','Commanders','cpu','','primary'));
  }
}
function show(title,body,cls=''){
  stop(true);clearTip();$('layerbox').hidden=true;
  if(replay){clearTimeout(replayTimer);replay.running=false;panel();}
  modal.className=cls;
  modal.innerHTML='<div class="modalhead"><h2 id="dialogTitle">'+title+'</h2>'+btn('close','','close','Close')+'</div><div class="modalbody">'+body+'</div>';
  if(!modal.open)modal.showModal();
  modal.querySelector('.modalbody').scrollTop=0;
}
function close(){
  if(modal.open)modal.close();
  schedule();
}
function confirmStrike(a){
  focus=a.id;
  theatre.battle(s,a,current(),costText(a));
}
function mapKey(){
  show('Map key',`<div class="key-list">
    <div><span class="portrait axis">${FieldArt.icon('armor','X1')}</span><div><strong>Axis forces</strong><p>Rust counters face east. The code identifies the formation and the number shows its strength.</p></div></div>
    <div><span class="portrait allies">${FieldArt.icon('armor','B1')}</span><div><strong>Allied forces</strong><p>Blue counters face west. Select a counter, then open its illustration for a formation profile.</p></div></div>
    <div><div class="key-dot"></div><div><strong>Move</strong><p>Gold dots or a star inside the gold outline mark reachable hexes. Hover to trace a route.</p></div></div>
    <div>${icon('attack',25)}<div><strong>Attack</strong><p>Red outlines mark targets. Select a target to compare the two forces before confirming.</p></div></div>
    <div>${icon('anchor',23)}<div><strong>Supply and objectives</strong><p>Anchors mark supply ports. A flag marks headquarters, a star an objective. On the supply layer, green is in reach and rust is isolated.</p></div></div>
    <div><b>✓ · !</b><div><strong>Unit markers</strong><p>✓ finished &nbsp; • moved &nbsp; ▰ dug in &nbsp; ! isolated</p></div></div>
   </div><div class="bar">${btn('manual','Field manual','book')}${btn('close','Return to map','check','','primary')}</div>`,'legend');
}
function commandForm(fresh=false){
  const selections=sides.map(side=>`<label class="choose">${faction(side)}${label(side)}<select id="role_${side}">
    ${Object.keys(roles).map(k=>`<option value="${k}" ${players[side]===k?'selected':''} ${k==='model'&&!model[side]?'disabled':''}>${roles[k]}${k==='model'?' · '+escapeHtml(model[side]||'offline'):''}</option>`).join('')}</select></label>`).join('');
  show(fresh?'New campaign':'Commanders',`${fresh?theatre.titleBand('26 May 1942 &nbsp; / &nbsp; Western Desert','The Gazala front'):''}${fresh?'<p>Start on 26 May 1942. This replaces your local autosave. Export the current campaign first to keep it.</p>':''}
   ${selections}
   ${fresh?`<label class="choose">Campaign seed<input id="seed" type="number" min="1" max="2147483647" value="${1+Math.floor(Math.random()*2147483646)}"></label>`:''}
   <p><b>Computer</b> runs locally. <b>JSON orders</b> lets you copy the position into a chat and paste back a batch. Choose <b>LLM</b> for automatic play through a configured model.</p>
   <details><summary>Connect an LLM</summary><p>Set SANDFRONT_URL and SANDFRONT_MODEL for a chat completions endpoint, then launch <code>node server.mjs</code> and open the printed address. See AGENT_PLAY.md for per-side settings. A connected model receives the position each time it needs orders.</p></details>
   <div class="error" id="formError"></div><div class="bar">${btn('close','Cancel')}${btn(fresh?'start':'apply',fresh?'Start campaign':'Apply commanders','check','','primary')}</div>`,fresh?'muster':'');
}
function changePlayers(fresh){
  if(fresh){
    const seed=Number($('seed').value);
    try{s=Sand.newGame(seed);}catch(e){$('formError').textContent=e.message;return;}
    selected='X1';tab='unit';zoom=1;opts.units=true;resize();mapTools();
  }
  for(const side of sides)players[side]=$('role_'+side).value;
  stop();undo=[];paused=false;mode='move';save();render();close();
}
function result(){
  if(!s.over)return;
  const winner=s.over.winner;
  const scorecards=sides.map(side=>{
    const left=s.units.filter(u=>u.side===side);
    return `<div class="scorecard">${faction(side)}<small>${label(side)}</small><strong>${s.score[side]} VP</strong>
      <span>${left.length} of 7 formations left</span></div>`;
  }).join('');
  show('Campaign report',`<div class="final">${theatre.titleBand('Turn '+format(s.turn)+' &nbsp; / &nbsp; '+s.history.length+' orders',winner==='draw'?'Campaign drawn':label(winner)+' victory')}</div>
    <h3>${escapeHtml(s.over.reason)}</h3><div class="scorecards">${scorecards}</div>
    <div class="bar">${btn('save','Export','save')}${btn('new','New campaign','flag','','primary')}</div>
    <div class="bar">${btn('replay','Watch replay','play')}${btn('log','Field log','log')}</div>`,'report');
}
function manual(){
  show('Field manual','<div class="manualnav">'+Manual.map(([t],i)=>btn('page:'+i,t,null,'',manualPage===i?'chosen':'')).join('')+'</div><article>'+Manual[manualPage][1]+'</article>','manual');
}
function menu(){
  show('Campaign menu','<button class="panorama" data-act="journal">'+theatre.titleBand('History &nbsp; / &nbsp; Field guide','Campaign journal')+'</button><div class="menu">'+btn('land','Land game 1940–43','move')+btn('new','New campaign','flag')+btn('save','Export save','save')+btn('load','Load save','load')+btn('controllers','Commanders','cpu')+btn('orders','Agent brief & orders','log')+btn('manual','Field manual','book')+btn('log','Field log','clock')+btn('replay','Watch current replay','play','','',!s.history.length)+btn('sample','Watch LLM sample match','cpu')+'</div><p>Seed '+s.seed+' · '+s.history.length+' orders · '+(saved?'Local autosave':'Autosave unavailable. Export to keep your progress.')+'</p>','game-menu');
}
function exportGame(){
  const url=URL.createObjectURL(new Blob([JSON.stringify(s)],{type:'application/json'}));
  const el=document.createElement('a');el.download='sandfront-'+s.seed+'-t'+format(s.turn)+'.json';el.href=url;el.click();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
}
async function importGame(file){
  if(!file)return;
  try{
    if(file.size>2*1024*1024)throw Error('Save exceeds 2 MB.');
    const restored=JSON.parse((await file.text()).replace(/^\uFEFF/,''));
    Sand.validate(restored);
    stop();s=restored;paused=auto();undo=[];selected=s.units.find(u=>u.side===s.side)?.id;tab='unit';mode='move';zoom=1;opts.units=true;resize();mapTools();save();render();close();
    if(s.over)result();else notify('Campaign loaded · Turn '+s.turn);
  }catch(err){show('Could not load file','<p>'+escapeHtml(err.message)+'</p>'+btn('load','Choose another file','load'));}
  finally{$('import').value='';}
}
function jsonOrders(){
  const reply=JSON.stringify({side:s.side,turn:s.turn,ply:s.history.length,ids:['exact legal ID']});
  const prompt='Play '+label(s.side)+' in Sandfront. Return only JSON '+reply+'. Choose keys of legal. Values are previews. Batch independent actions in order. Each must stay legal. Include end last only to pass control.\n'+JSON.stringify(Sand.modelBrief(s));
  show('Agent brief & orders',`<p>Send this compact position to a model. Paste its reply below to play one or more orders for ${label(s.side)}.</p>
    <textarea id="brief" aria-label="Decision brief" readonly>${escapeHtml(prompt)}</textarea>
    ${btn('copy','Copy prompt','copy')}<h3>Orders</h3>
    <textarea id="ids" aria-label="Orders" placeholder='{"ids":["end"]}'></textarea><div class="error" id="formError"></div>
    <div class="bar">${btn('close','Cancel')}${btn('submit','Apply orders','check','','primary',!!s.over||auto())}</div>${auto()?'<p>Switch the active commander to JSON orders or Human before submitting.</p>':''}`,'agent');
}
function submitOrders(){
  try{
    const data=JSON.parse($('ids').value.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''));
    s=Sand.applyBatch(s,data);undo=[];tab='unit';mode='move';paused=false;
    selected=s.units.find(u=>u.side===s.side)?.id;
    save();render();close();if(s.over)result();
  }catch(err){$('formError').textContent=err.message;}
}
function playback(record){
  const frames=[Sand.newGame(record.seed)],actors=[null];
  for(const id of record.history){
    const prev=frames.at(-1);
    const action=Sand.legal(prev).find(a=>a.id===id);
    frames.push(Sand.apply(prev,id));
    actors.push(action.unit||unitAt(prev,action.to)?.id);
  }
  return {frames,actors};
}
function history(){
  const frames=replay?replay.frames.slice(0,s.history.length+1):playback(s).frames;
  const pictogram={attack:'attack',air:'air',fire:'attack',loss:'close',refit:'refit',supply:'supply',dig:'dig',capture:'flag',score:'star',command:'flag',victory:'star',move:'move'};
  let html='',turn=null;
  for(let i=frames.length-1;i>=0;i--){
    const additions=frames[i].log.slice(frames[i-1]?.log.length||0);
    for(const entry of additions.reverse()){
      if(turn!==entry.turn){
        turn=entry.turn;
        const date=new Date(Date.UTC(1942,4,26+3*(turn-1))).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
        html+='<h3>Turn '+format(turn)+'<small>'+date+'</small></h3>';
      }
      html+=`<button data-act="review:${i}" title="View the map after order ${i}"><span class="${entry.side}">${icon(pictogram[entry.kind]||'log',17)}<small>${label(entry.side)}</small></span><span>${escapeHtml(entry.text)}</span>${icon('right',15)}</button>`;
    }
  }
  show('Field log','<p>Choose an entry to see the board at that moment.</p><div class="history">'+html+'</div>','logs');
}
function beginReplay(sample,index=null){
  stop(true);
  const record=sample?globalThis.SampleMatch:s;
  replay={title:sample?'LLM sample':'Order replay',original:s,selected,tab,mode,ids:record.history,...playback(record),running:index===null};
  close();tab='unit';mode='move';seek(index??0,index===null);
}
function seek(i,run=false,sliding=false){
  clearTimeout(replayTimer);
  i=Math.max(0,Math.min(replay.ids.length,i));
  const prior=s;
  s=replay.frames[i];
  selected=replay.actors[i]||s.units.find(u=>u.side===s.side)?.id;
  replay.running=run&&i<replay.ids.length;
  render(sliding);
  if(!sliding&&i===prior.history.length+1){
    const action=Sand.legal(prior).find(a=>a.id===s.history.at(-1));
    if(action?.to&&zoom>1)centerOn(action.to,false);
    theatre.motion(prior,s,action,speed);
  }
  if(replay.running)replayTimer=setTimeout(()=>seek(i+1,true),800/speed);
}
function exitReplay(){
  clearTimeout(replayTimer);
  s=replay.original;selected=replay.selected;tab=replay.tab;mode=replay.mode;
  replay=null;render();schedule();
}
$('controls').addEventListener('input',e=>{
  if(e.target.id==='scrub'){
    seek(Number(e.target.value),false,true);
    const play=$('controls').querySelector('[data-act="replayPlay"]');
    play.innerHTML=icon('play')+'Play';play.setAttribute('aria-label','Play');
  }
});
async function run(act){
  if(act==='land'){
    if(location.protocol==='file:'){location.hash='';location.reload()}else location.href='/';
    return
  }
  const [key,value]=act.split(':');
  switch(key){
    case 'journal':theatre.journal(s,'timeline',null,selected);break;
    case 'chapter':{
      const [section,key]=value.split('/');
      theatre.journal(s,section,key,selected);break;
    }
    case 'showunit':close();selectUnit(value,true);theatre.locate(current().at);break;
    case 'find':
      close();centerOn(value);notify(value+' · '+(hexes[value].name||'Approximate historical location'),2200);break;
    case 'legend':mapKey();break;
    case 'review':
      if(replay){close();seek(Number(value));}else beginReplay(false,Number(value));
      if(current())centerOn(current().at);
      break;
    case 'replay':case 'sample':beginReplay(key==='sample');break;
    case 'exitReplay':exitReplay();break;
    case 'replayPlay':seek(s.history.length===replay.ids.length?0:s.history.length,!replay.running);break;
    case 'back':seek(s.history.length-1);break;
    case 'forward':seek(s.history.length+1);break;
    case 'close': close();break;
    case 'menu':menu();break;
    case 'new':commandForm(true);break;
    case 'start':changePlayers(true);break;
    case 'controllers':commandForm();break;
    case 'apply':changePlayers(false);break;
    case 'save':exportGame();break;
    case 'load':$('import').click();break;
    case 'orders':jsonOrders();break;
    case 'submit':submitOrders();break;
    case 'copy':
      try{await navigator.clipboard.writeText($('brief').value);$('modal').querySelector('[data-act=copy] span').textContent='Copied';}
      catch{$('brief').select();document.execCommand('copy');}
      break;
    case 'manual':manual();break;
    case 'page':manualPage=+value;manual();break;
    case 'sound':sound=!sound;save();header();playSound('move');break;
    case 'result':result();break;
    case 'log':history();break;
    case 'unit':case 'forces':case 'objectives':tab=key;mode='move';render();$('sheet').scrollTop=0;break;
    case 'select':selectUnit(value,true);break;
    case 'locate':centerOn(value);notify(value+' · '+hexes[value].name,1700);break;
    case 'prevUnit':cycle(-1);break;
    case 'nextUnit':cycle(1);break;
    case 'move':case 'attack':case 'air':
      if(!human())break;
      mode=key===mode&&key!=='move'?'move':key;opts.units=true;tab='unit';mapTools();render();break;
    case 'refit':case 'dig':issue(selected+'.'+key);break;
    case 'confirm':close();issue(focus);break;
    case 'undo':
      if(undo.length&&human()){
        s=undo.pop();mode='move';save();render();
      }break;
    case 'end':issue('end');break;
    case 'in':magnify(1.25);break;
    case 'out':magnify(.8);break;
    case 'fit':magnify(0);break;
    case 'layers':$('layerbox').hidden=!$('layerbox').hidden;break;
    case 'pause':stop(true);paused=!paused;render();schedule();break;
    case 'step':if(paused)await robot(true);break;
    case 'speed':speed=speed===1?2:speed===2?5:1;save();header();panel();schedule();break;
  }
}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-act]');
  if(b&&!b.disabled)run(b.dataset.act);
  if(!e.target.closest('#layerbox, [data-act="layers"]'))$('layerbox').hidden=true;
});
$('layerbox').addEventListener('change',e=>{
  opts[e.target.dataset.layer]=e.target.checked;render();
});
$('import').addEventListener('change',e=>importGame(e.target.files[0]));
modal.addEventListener('cancel',e=>{e.preventDefault();close();});
modal.addEventListener('click',e=>{
  if(e.target===modal&&e.clientX!==0){
    const b=modal.getBoundingClientRect();
    if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)close();
  }
});
$('viewport').addEventListener('wheel',e=>{
  e.preventDefault();
  const b=$('viewport').getBoundingClientRect();
  magnify(e.deltaY<0?1.15:1/1.15,e.clientX-b.left-b.width/2,e.clientY-b.top-b.height/2);
},{passive:false});
const touches=new Map();
let pinch=null;
function pair(){
  const [a,b]=Array.from(touches.values());
  const v=$('viewport').getBoundingClientRect();
  return {d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),x:(a.x+b.x-v.width)/2-v.left,y:(a.y+b.y-v.height)/2-v.top};
}
$('viewport').addEventListener('pointerdown',e=>{
  if(e.target.closest('button,#layerbox')||e.button!==0)return;
  $('viewport').setPointerCapture(e.pointerId);
  if(e.pointerType==='touch'){
    touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(touches.size>1){pinch=pair();drag=null;clearTip();return;}
  }
  drag={x:e.clientX,y:e.clientY,sx:shiftX,sy:shiftY,id:e.target.dataset.hex,pointer:e.pointerId};
});
$('viewport').addEventListener('pointermove',e=>{
  if(touches.has(e.pointerId)){
    touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pinch&&touches.size>=2){
      const next=pair();
      magnify(next.d/pinch.d,pinch.x,pinch.y);
      shiftX+=next.x-pinch.x;shiftY+=next.y-pinch.y;resize();pinch=next;
      return;
    }
  }
  if(drag){
    const x=e.clientX-drag.x,y=e.clientY-drag.y;
    if(Math.abs(x)+Math.abs(y)>5||drag.moved){
      drag.moved=true;shiftX=drag.sx+x;shiftY=drag.sy+y;resize();clearTip();
    }
  }else if(e.target.dataset.hex&&e.pointerType!=='touch')hover(e.target.dataset.hex,e);
  else clearTip();
});
function release(e){
  if(e.pointerId===drag?.pointer){
    if(e.type==='pointerup'&&drag.id&&!drag.moved)inspect(drag.id);
    drag=null;
  }
  touches.delete(e.pointerId);
  if(touches.size<2)pinch=null;
}
for(const name of ['pointerup','pointercancel','lostpointercapture'])$('viewport').addEventListener(name,release);
$('viewport').addEventListener('pointerleave',clearTip);
$('hits').addEventListener('focusin',e=>{
  const id=e.target.dataset.hex;
  if(!id)return;
  const b=e.target.getBoundingClientRect();
  hover(id,{clientX:b.right,clientY:b.y});
});
$('hits').addEventListener('focusout',clearTip);
$('hits').addEventListener('keydown',e=>{
  const id=e.target.dataset.hex;
  if(!id)return;
  if(e.key==='Enter'||e.key===' '){e.preventDefault();inspect(id);return;}
  const direction={ArrowRight:[1,0],ArrowLeft:[-1,0],ArrowUp:[e.shiftKey?-1:1,-1],ArrowDown:[e.shiftKey?-1:1,1]}[e.key];
  if(!direction)return;
  e.preventDefault();
  const [x,y]=pos(id),[dx,dy]=direction;
  const near=Sand.adjacent(id).filter(n=>Math.sign(pos(n)[1]-y)===dy);
  const target=near.find(n=>Math.sign(pos(n)[0]-x)===dx)||(dy?near[0]:null);
  if(!target)return;
  if(zoom>1)centerOn(target,false);
  $('hits').querySelector('[tabindex="0"]')?.setAttribute('tabindex','-1');
  const cell=$('hits').querySelector('[data-hex="'+target+'"]');
  cell.setAttribute('tabindex','0');cell.focus({preventScroll:true});
});
document.addEventListener('keydown',e=>{
  if(modal.open||e.altKey||e.ctrlKey||e.metaKey)return;
  const action={j:'journal',i:'chapter:formations/'+selected,n:'nextUnit',m:'move',a:'attack','+':'in','=':'in','-':'out','0':'fit','?':'manual'}[e.key.toLowerCase()];
  if(e.key==='Escape'){$('layerbox').hidden=true;mode='move';render();}
  if(action&&!document.querySelector('[data-act="'+action+'"]')?.disabled)run(action);
});
new ResizeObserver(resize).observe($('viewport'));
initBoard();render();
if(location.protocol.startsWith('http'))fetch('/api/status').then(r=>r.json()).then(r=>{
  for(const side of sides){
    model[side]=r[side]||null;
    const option=$('role_'+side)?.querySelector('option[value=model]');
    if(option){option.disabled=!model[side];option.textContent='LLM · '+(model[side]||'offline');}
  }
}).catch(()=>{});
if(!saved)notify('Could not restore autosave. Export to keep your progress.',5500);
})();
