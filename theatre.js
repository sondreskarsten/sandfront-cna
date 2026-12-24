// Presentation only. The journal and map effects never issue orders.
'use strict';
globalThis.createTheatre = function({icon,btn,escapeHtml:esc,show,format}) {
  const $=id=>document.getElementById(id);
  const {hexes,label,unitAt,types}=Sand;
  const {events,places,units}=CampaignHistory;
  const army=Sand.newGame().units, towns=Object.keys(places);
  const point=id=>Chart.point(hexes[id]);
  const find=(id,s)=>s.units.find(u=>u.id===id);
  const equipment={X1:'Medium panzer',X2:'Support panzer',X3:'Riveted medium tank',X4:'Canvas cargo truck',X5:'Rifle patrol',X6:'Light machine-gun team',X7:'Field howitzer',B1:'Cruiser tank',B2:'Twin-gun medium tank',B3:'Light tank',B4:'Cab-over lorry',B5:'Rifle patrol',B6:'Képi patrol',B7:'Field gun'};
  const mark=entry=>entry.url?`<a href="${esc(entry.url)}" target="_blank" rel="noopener noreferrer" class="credit">${icon('book',15)} ${esc(entry.source)} <span aria-hidden="true">↗</span></a>`:'';
  const locationName=p=>hexes[p]?.name||({M5:'El Alamein',M6:'Ruweisat Ridge'})[p]||'Western Desert';
  const latest=turn=>Math.max(0,events.findLastIndex(e=>e.turn<=turn));
  const nudge=matchMedia('(prefers-reduced-motion: reduce)');
  const typeLabel=u=>types[u.type].name;
  const stage=(u,flip=false)=>`<div class="specimen ${flip?'reverse':''}">${FieldArt.plate(u.type,u.id)}</div>`;
  const titleBand=(eyebrow,title)=>`<div class="frontispiece"><small>${eyebrow}</small><strong>${title}</strong></div>`;
  // Render a section of the same relief used on the board. This deliberately
  // omits counters so the journal cannot imply that a historical event fired.
  function inset(p){
    const canvas=$('locatorMap');
    if(!canvas||!hexes[p])return;
    const ctx=canvas.getContext('2d'),relief=$('relief');
    const ratio=relief.width/parseFloat(relief.style.width),border=-parseFloat(relief.style.left);
    const [x,y]=point(p),w=610,h=300,ox=Math.max(-30,Math.min(Chart.W-w+20,x-w/2)),oy=y-148;
    ctx.drawImage(relief,(ox+border)*ratio,(oy+border)*ratio,w*ratio,h*ratio,0,0,canvas.width,canvas.height);
    ctx.scale(canvas.width/w,canvas.height/h);
    ctx.translate(-ox,-oy);
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';
    for(const [code,v] of Object.entries(hexes))if(v.name&&code!==p){
      const [a,b]=point(code);
      if(a<ox+95||a>ox+w-95||Math.abs(b-y)>40||Math.hypot(a-x,b-y)<166)continue;
      ctx.fillStyle='#5c432d';ctx.beginPath();ctx.arc(a,b,5,0,2*Math.PI);ctx.fill();
      ctx.font='600 21px Oswald';ctx.lineWidth=5;ctx.strokeStyle='#f7e7bc';
      ctx.strokeText(v.name,a,b+21);ctx.fillText(v.name,a,b+21);
    }
    ctx.translate(x,y);
    ctx.strokeStyle='#982e1f';ctx.lineWidth=3;
    for(const r of [17,27]){ctx.beginPath();ctx.arc(0,0,r,0,2*Math.PI);ctx.stroke();}
    for(let i=0;i<4;i++){ctx.rotate(Math.PI/2);ctx.beginPath();ctx.moveTo(0,21);ctx.lineTo(0,35);ctx.stroke();}
    ctx.fillStyle='#982e1f';ctx.beginPath();ctx.arc(0,0,7,0,2*Math.PI);ctx.fill();
    ctx.font='600 25px Oswald';ctx.fillStyle='#30261c';ctx.strokeStyle='#ffedc3';ctx.lineWidth=7;
    const display=locationName(p);
    const anchor=Math.max(ox+104-x,Math.min(ox+w-104-x,0));
    ctx.strokeText(display,anchor,50);ctx.fillText(display,anchor,50);
  }
  const locator=p=>`<div class="miniature"><canvas width="915" height="450" id="locatorMap" role="img" aria-label="Map locator for ${locationName(p)}"></canvas><small>${p}</small></div>`;
  const jumper=(p,title)=>btn('find:'+p,title||'Locate '+locationName(p),'pin','','jump');
  function journal(s,category='timeline',value=null,selected=null){
    const seq=category==='timeline'?events:category==='formations'?army:towns;
    let idx=category==='timeline'?(value==null?latest(s.turn):Number(value)):seq.findIndex(t=>(t.id||t)===value);
    if(!seq[idx])idx=0;
    const target=n=>'chapter:'+category+'/'+(category==='timeline'?n:(seq[n]?.id||seq[n]||''));
    const nav=[['timeline','Timeline','clock'],['formations','Formations','shield'],['places','Places','pin']].map(([t,name,glyph])=>
      btn('chapter:'+t+(t==='formations'&&selected?'/'+selected:''),name,glyph,'',category===t?'current':'')).join('');
    const lead=seq[idx];
    let content='',choices='',p;
    if(category==='timeline'){
      const e=lead;p=e.hex;
      choices=events.map((item,i)=>`<button data-act="${target(i)}" class="chronicle ${i===idx?'current':''}"><small>${esc(item.date)}</small><b>${esc(item.title)}</b></button>`).join('');
      content=`<small>Historical event &nbsp; / &nbsp; ${esc(e.date)}</small><h2>${esc(e.title)}</h2><p>${esc(e.text)}</p>${locator(p)}
      <div class="crosslinks">${jumper(p,places[p]?undefined:'Locate area · approximate')}${places[p]?btn('chapter:places/'+p,'Site notes','book'):''}</div>${mark(e)}`;
    }else if(category==='formations'){
      const u=lead,f=units[u.id],live=find(u.id,s);
      choices=army.map((a,i)=>`${i===0||i===7?'<small class="subsection">'+label(a.side)+'</small>':''}<button data-act="${target(i)}" class="directory ${i===idx?'current':''}"><span class="portrait ${a.side}">${FieldArt.icon(a.type,a.id)}</span><b>${a.name}</b><span>${a.id}</span></button>`).join('');
      content=`<small class="${u.side}">${esc(f.origin)} &nbsp; / &nbsp; ${typeLabel(u)} &nbsp; / &nbsp; ${u.id}</small><h2>${esc(f.formation)}</h2>
        <figure class="exhibit">${stage(u)}<figcaption>Artist’s impression &nbsp; · &nbsp; ${equipment[u.id]}</figcaption></figure>
        <p>${esc(f.text)}</p>${mark(f)}
        <div class="onboard"><div><small>On your map</small><strong>${live?live.at+' · '+live.hp+'/10 strength':'Formation lost'}</strong></div>${live?btn('showunit:'+u.id,'Select unit','pin','','jump'):''}</div>`;
    }else{
      p=lead;
      const info=places[p],site=hexes[p],owner=s.owner[p],garrison=unitAt(s,p);
      choices=towns.map((key,i)=>`<button data-act="${target(i)}" class="directory ${i===idx?'current':''}"><span class="badge ${s.owner[key]||'neutral'}">${icon(hexes[key].port?'anchor':'star',17)}</span><b>${locationName(key)}</b><span>${key}</span></button>`).join('');
      content=`<small>${site.port?'Coastal port':'Desert position'} &nbsp; / &nbsp; ${p}</small><h2>${site.name}</h2>${locator(p)}<p>${esc(info.text)}</p>${mark(info)}
        <div class="onboard"><div><small>On your map</small><strong>${owner?label(owner):'Neutral'} · ${site.base?'Headquarters':site.vp+' VP'}${garrison?' · '+garrison.name:''}</strong></div>${jumper(p,'Locate')}</div>`;
    }
    const head=category==='timeline'?titleBand('Western Desert &nbsp; / &nbsp; May – July 1942','The Gazala front'):'';
    show('Campaign journal',head+`<div class="journal-tabs">${nav}</div>
      <div class="archive"><div class="directory-list">${choices}</div><article class="journal-entry">${content}</article></div>
      <div class="archive-nav">${btn(target(idx-1),'Previous','left','','',idx===0)}<span>${format(idx+1)} &nbsp; / &nbsp; ${format(seq.length)}</span>${btn(target(idx+1),'Next','right','','',idx===seq.length-1)}</div>`,'journal '+category);
    if(p)inset(p);
    const active=document.querySelector('.directory-list .current'),box=active?.parentElement;
    if(box){
      box.scrollTop=active.offsetTop-box.clientHeight/2+active.clientHeight/2;
      box.scrollLeft=active.offsetLeft-box.clientWidth/2+active.clientWidth/2;
    }
    const activeTab=document.querySelector('.journal-tabs .current');
    activeTab.setAttribute('aria-pressed','true');active?.setAttribute('aria-current','true');
  }
  function heading(s){
    $('journal').innerHTML=`<span class="journal-thumb" aria-hidden="true"></span><span><small>Campaign journal</small><strong>${esc(events[latest(s.turn)].title)}</strong></span>${icon('right',15)}`;
    $('sky').className=s.weather.toLowerCase();
  }
  const plane=`<path fill="currentColor" d="M-46 -4L-35 -4L-18 -7L-11 -39Q-8 -48 0 -46L6 -9L28 -7L34 -12L37 -11L39 -3L46 -2L47 0L46 2L39 3L37 11L34 12L28 7L6 9L0 46Q-8 48 -11 39L-18 7L-35 4L-46 4L-44 16L-48 16L-54 3L-58 2L-58 -2L-54 -3L-48 -16L-44 -16Z"/><path stroke="#fff0b5" fill="#37423a" stroke-width="2" d="M-10 -3L8 -4L15 0L8 4L-10 3Z"/>`;
  function strikeSide(u,air,flip,loss){
    const hp=air?10:u.hp;
    return `<section class="fighter ${u.side}">
      <small>${air?'Air support':u.id+' · '+typeLabel(u)}</small>
      <h3>${air?'Strike flight':u.name}</h3>
      ${air?'<div class="specimen">'+FieldArt.flight(u.side)+'</div>':stage(u,flip)}
      <div class="engagement-strength">${air?'':Array.from({length:10},(_,i)=>'<i class="'+(i>=hp?'empty':i>=hp-loss?'risk':'')+'"></i>').join('')}</div>
      <span>${air?'Airborne':hp+' / 10 strength'}</span>
    </section>`;
  }
  function battle(s,a,attacker,cost){
    const target=unitAt(s,a.to),air=a.kind==='air',gun=a.kind==='fire';
    const low=Math.min(target.hp,Math.max(1,a.damage-1)),high=Math.min(target.hp,a.damage+1);
    const back=Math.min(a.counter,attacker.hp);
    const retaliation=low>=target.hp||!back?'0':high===target.hp?'0 or '+back:back;
    const title=air?'Air strike':gun?'Artillery fire':'Assault';
    const advice=air||gun?'The target cannot return fire.':low===target.hp?'If you attack, your formation will advance into '+a.to+'.':'If the defender survives, it returns fire. Otherwise your formation advances.';
    const figures=`<div class="engagement">${strikeSide(air?{side:s.side}:attacker,air,false,retaliation==='0'?0:back)}<span>${icon('attack',23)}</span>${strikeSide(target,false,true,high)}</div>`;
    show(title+' at '+a.to,figures+`
      <div class="forecast"><div><small>Target damage</small><strong>${low===high?low:low+'–'+high}</strong></div><div><small>Return damage</small><strong>${retaliation}</strong></div>
      <div><small>${air?'Air wing':'Support / cover'}</small><strong>${air?'Ready':'+'+a.support+' / '+a.protection}</strong></div></div>
      <p>${advice}</p><div class="costrow"><small>Order cost</small> 1 CP &nbsp; · &nbsp; ${cost}</div>
      <div class="bar">${btn('close','Cancel')}${btn('confirm','Confirm '+(air?'strike':gun?'fire':'attack'),'attack','','primary')}</div>`,'battle');
  }
  // All effects compare the two already-resolved positions. Interrupting or
  // disabling an animation never affects the result, order cost or replay.
  let frame=0,fadeTimer=0,locTimer=0;
  function clear(){
    cancelAnimationFrame(frame);
    clearTimeout(fadeTimer);clearTimeout(locTimer);
    $('turnCard').classList.remove('arrive');
    $('effects').replaceChildren();$('locator').replaceChildren();
    document.querySelectorAll('.counter.in-transit').forEach(g=>g.classList.remove('in-transit'));
  }
  function locate(id){
    clearTimeout(locTimer);
    const [x,y]=point(id);
    $('locator').innerHTML=`<g transform="translate(${x} ${y})">
      <circle r="54" class="locator-halo"/><path d="M-57 -26v-26h26m62 0h26v26m0 52v26h-26m-62 0h-26v-26" fill="none" stroke="#542f1b" stroke-width="7"/>
      <path d="M-57 -26v-26h26m62 0h26v26m0 52v26h-26m-62 0h-26v-26" fill="none" stroke="#ffd277" stroke-width="4"/></g>`;
    locTimer=setTimeout(()=>$('locator').replaceChildren(),3300);
  }
  function weatherText(s){
    return {Clear:'Clear skies',Sandstorm:'Sandstorm',Heat:'Extreme heat'}[s.weather];
  }
  function turnCard(s,delay){
    const n=$('turnCard');
    n.innerHTML=`<small>Turn ${format(s.turn)} &nbsp; · &nbsp; ${weatherText(s)}</small><strong>${label(s.side)} command</strong>`;
    n.dataset.side=s.side;
    n.classList.add('arrive');
    fadeTimer=setTimeout(()=>n.classList.remove('arrive'),delay);
  }
  function pulse(x,y,value,color,wide=false){
    const w=wide?124:60;
    return `<g class="loss-mark" transform="translate(${x} ${y})"><rect x="${-w/2}" y="-18" width="${w}" height="35" rx="6" fill="${color}" stroke="#ffefc7" stroke-width="2"/><text fill="#fff2d6" text-anchor="middle" y="8">${value}</text></g>`;
  }
  const at=(x,y,contents)=>`<g transform="translate(${x} ${y})">${contents}</g>`;
  const range=(t,start,stop)=>Math.min(1,Math.max(0,(t-start)/(stop-start)));
  function motion(before,after,action,speed=1){
    if(!action||after.over)return;
    clear();
    const simple=nudge.matches,fx=$('effects');
    if(action.kind==='end'){turnCard(after,Math.max(380,1160/speed));return;}
    const u=find(action.unit,before),v=action.to&&unitAt(before,action.to);
    const from=u?.at||action.to,to=action.to||from,existing=u&&find(u.id,after);
    if(!hexes[to])return;
    const [x,y]=point(to),[sx,sy]=point(from);
    const hit=action.damage>0,move=action.kind==='move',air=action.kind==='air';
    const arrival=move||existing?.at===to&&from!==to;
    const animation=arrival?document.querySelector('[data-piece="'+u.id+'"]'):null;
    const waypoints=[from,...(action.path||[to])].map(point);
    const duration=Math.max(155,(hit?1090:move?790:770)/speed);
    let chips='';
    if(hit){
      const dmg=v.hp-(find(v.id,after)?.hp||0);
      chips+=pulse(x,y-48,find(v.id,after)?'−'+dmg:'Lost','#902e21');
      if(u&&u.hp!==(existing?.hp||0))chips+=pulse(sx,sy-48,existing?'−'+(u.hp-existing.hp):'Lost','#803b27');
    }else if(move&&before.owner[to]!==after.owner[to])chips+=pulse(x,y-48,'Captured','#3b5035',true);
    else if(!move)chips+=pulse(x,y-48,action.kind==='refit'?'+'+(existing.hp-u.hp):'Dug in','#3b5035',action.kind==='dig');
    const burst=Array.from({length:12},(_,i)=>{
      const angle=i*2.4,rad=18+Math.sin(i*19)*15;
      return `<circle cx="${Math.cos(angle)*rad}" cy="${Math.sin(angle)*rad}" r="${8+i*.39}" fill="${['#ebc788','#795843','#634737','#ffdf90'][i%4]}"/>`;
    }).join('');
    const start=performance.now();
    const right=before.side==='axis'?1:-1;
    if(animation&&!simple)animation.classList.add('in-transit');
    const sprite=animation?animation.innerHTML:'';
    const tick=now=>{
      const t=range(now,start,start+duration);
      if(t>=1){animation?.classList.remove('in-transit');fx.replaceChildren();return;}
      let html='';
      if(hit&&!simple){
        if(air&&t<.78){
          const travel=(t-.35)*1100;
          html+=at(x+right*travel,y-travel*.24,`<g transform="rotate(${right>0?-14:194})"><g color="#49372a" opacity=".28" transform="translate(5 16)">${plane}</g><g color="#292f2b">${plane}</g></g>`);
        }else if(!air&&t<.4){
          const r=range(t,0,.35),height=action.kind==='fire'?100:22;
          const tx=sx+(x-sx)*r,ty=sy+(y-sy)*r-4*height*r*(1-r);
          html+=`<path d="M${sx} ${sy} Q${(x+sx)/2} ${(sy+y)/2-height*2} ${x} ${y}" fill="none" stroke="#753d1b" stroke-width="3" stroke-dasharray="8 7"/><circle cx="${tx}" cy="${ty}" r="7" fill="#fff0a8" stroke="#a45425" stroke-width="3"/>`;
        }
        if(t>.29&&t<.79){
          const f=range(t,.29,.79);
          html+=at(x,y,`<g transform="scale(${.38+1.35*f})" opacity="${1-f}">${burst}<circle r="${Math.max(0,23-52*f)}" fill="#ffe5a0"/></g>`);
        }
      }
      if(animation&&!simple){
        const leg=range(t,move?0:.42,move?.76:.95);
        const along=(.5-.5*Math.cos(leg*Math.PI))*(waypoints.length-1);
        const i=Math.min(waypoints.length-2,Math.floor(along)),fract=along-i;
        const [ax,ay]=waypoints[i],[bx,by]=waypoints[i+1];
        const px=ax+(bx-ax)*fract,py=ay+(by-ay)*fract;
        if(leg>0&&leg<1)for(let j=1;j<6;j++){
          html+=`<circle cx="${px-(bx-ax)*.115*j}" cy="${py-(by-ay)*.115*j+Math.sin(j*45)*5}" r="${6+j*2}" fill="#fff1cf" opacity="${.58-j*.085}"/>`;
        }
        html+=at(px,py,'<g class="counter '+u.side+'">'+sprite+'</g>');
      }
      if(chips&&(simple||t>(hit?.35:move?.54:.02))){
        html+=`<g opacity="${1-range(t,.86,1)}" transform="translate(0 ${simple?0:-t*24})">${chips}</g>`;
      }
      fx.innerHTML=html;frame=requestAnimationFrame(tick);
    };
    tick(start);
  }
  return {journal,heading,battle,stage,titleBand,clear,locate,motion};
};
