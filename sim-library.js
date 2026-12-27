// Read-only index of the supplied material. The search and read methods
// work in Node too. Keep the original records separate from corrections.
(() => {
  'use strict';
  // Guidance describes the playable rules. Preserve the supplied records,
  // flags and errata separately, including conflicting readings.
  const guidance = new Map([
    ['rule:17.35', {
      title:'Choosing an instructor',
      text:'Use a battalion in the same hex at full basic morale with at least one third of its assigned strength. Two of six points qualify. Tank units need a tank instructor. Use infantry for the rest. Keep both units at zero CP this stage.'
    }],
    ['rule:20.55', {
      title:'When reconnaissance upgrades open',
      text:'Reconnaissance upgrades open in turn 39, stage 1 (July 1941). The unit still needs suitable trained replacement points in its hex.'
    }],
    ['rule:29.1', {
      title:'June weather change',
      text:'Spring includes the second week of June. Start using summer weather in the third week, on turn 37 in 1941 or turn 85 in 1942.'
    }],
    ['chart:19.32', {
      title:'Third battalion of a Bersaglieri regiment',
      text:'The third unit of a Bersaglieri infantry regiment is a motorcycle infantry battalion or another Bersaglieri infantry battalion, not a company.'
    }],
    ['chart:19.33', {
      title:'Battalions of the Ramcke Brigade',
      text:'The five battalions of the Ramcke Brigade are heavy weapons parachute infantry battalions.'
    }],
    ['chart:50.2', {
      title:'When aircraft spend their ammunition',
      text:'Aircraft spend TacAir only in air combat, strafing and flak suppression. A plane that bombs spends its bombload.'
    }],
    ['chart:54.5', {
      title:'Truck points by rail and sea',
      text:'By rail and between ports, truck points count only when they are unattached or above the full strength of their parent.'
    }]
  ]);
  const labels = {
    rule:'Rules', chart:'Charts', scenario:'Scenarios', setup:'Scenario groups',
    sheet:'Formation sheets', unit:'Units', type:'Unit types', aircraft:'Aircraft',
    weapon:'Weapons', place:'Locations', schedule:'Reinforcements', amendment:'Corrections',
    flag:'Source flags', source:'Source files'
  };
  const norm = x => String(x).normalize('NFKD').replace(/[\u0300-\u036f]/g,'')
    .toLowerCase().replace(/[^a-z0-9.]+/g,' ').trim();
  const cap = x => String(x).replaceAll('_',' ').replace(/^./,c=>c.toUpperCase())
    .replace(/\b(cp|cpa|toe|hq|aa|id)\b/gi,s=>s.toUpperCase());
  const excerpt = (x,n=76) => x.length<=n ? x : x.slice(0,n).split(' ').slice(0,-1).join(' ')+'…';
  const rows = new Map(), byCase = new Map(), amendments = new Map(), flagged = new Map();
  const typeKeys = new Map(), weaponKeys = new Map();
  function build() {
    if (rows.size) return;
    const data = globalThis.SimData;
    if (!data) throw Error('Load sim-data.js before reading the campaign reference.');
    function add(kind,id,title,subtitle,file,record,links=[],slug=id) {
      const key = kind+':'+slug;
      if (rows.has(key)) throw Error('Duplicate library key '+key);
      const note = guidance.get(key);
      const summary = {key,kind,id:String(id),title:note?.title??title,subtitle};
      const row = {summary,file,record,links,heading:norm(summary.title),haystack:norm(
        [key,id,title,subtitle,labels[kind],note?.title,note?.text,JSON.stringify(record)].join(' '))};
      rows.set(key,row);
      if (kind==='rule'||kind==='chart') {
        if (!byCase.has(id)) byCase.set(id,[]);
        byCase.get(id).push(key);
      }
      if (kind==='amendment' && file!=='reinforcements') {
        for (const ref of [id,...(record.also_affects||[])]) {
          if (!amendments.has(ref)) amendments.set(ref,[]);
          amendments.get(ref).push(key);
        }
      }
      return key;
    }
    const chapters={};
    for (const [file,book] of Object.entries(data)) {
      if (!file.startsWith('sandfront_rules_')) continue;
      const list = [...book.rules,...Object.entries(book.headings||{}).map(([id,title])=>
        id==='5.2'?{...book.sequence_of_play,title:'Land sequence of play'}:{id,title,heading:true})];
      list.sort((a,b)=>Number(a.id)-Number(b.id));
      for (const r of list) {
        const section = r.id.split('.')[0];
        if (r.id.endsWith('.0')) chapters[section]=r.title;
        const chapter=chapters[section]||'Section '+section;
        add('rule',r.id,r.title||excerpt(r.text),r.id.endsWith('.0')?'Section '+section:chapter,file,r);
      }
    }
    for (const ch of data.tables_01.tables)
      add('chart',ch.id,ch.title,chapters[ch.id.split('.')[0]],'tables_01',ch);
    for (const g of data.scenarios.groups) {
      const group = add('setup',g.case,g.title,'Group '+g.group+' · Deployment and objectives','scenarios',g);
      g.scenarios.forEach((s,i) => {
        const key=add('scenario',s.case,s.name,g.title+' · Turn '+s.start[0]+' / '+s.start[1],
          'scenarios',s,Array.from(new Set([group,'setup:'+(59+(s.setup_group||g.group))+'.0','rule:'+s.victory])),g.group+'.'+(i+1));
        rows.get(group).links.push(key);
      });
    }
    data.units.sheets.forEach((sheet,i)=>{
      const id=String(i+1);
      const group=add('sheet',id,sheet.sheet,sheet.nation+' · '+sheet.units.length+' listings','units',sheet,['rule:4.45']);
      sheet.units.forEach((unit,j)=>{
        const key=add('unit',id+'.'+(j+1),unit.name,sheet.nation+' · '+sheet.sheet,'units',
          {...unit,sheet:sheet.sheet,nation:sheet.nation,image:sheet.image},[group]);
        rows.get(group).links.push(key);
      });
    });
    data.unit_types.unit_types.forEach((r,i)=>{
      const key=add('type',r.id_code,cap(r.type),r.nation+' · Code '+r.id_code,'unit_types',r,['rule:4.46'],i+1);
      typeKeys.set(r.nation+'/'+r.id_code,key);
    });
    data.aircraft.aircraft.forEach((r,i)=>add('aircraft',i+1,r.name,r.nation+' · '+cap(r.class),'aircraft',r,['rule:4.44']));
    data.weapons.weapons.forEach((r,i)=>{
      const key=add('weapon',i+1,r.name,r.nation+' · '+cap(r.class),'weapons',r,['rule:'+r.chart]);
      weaponKeys.set(r.nation+'/'+r.name,key);
    });
    data.locations.rows.forEach((entry,i)=>{
      const r=Object.fromEntries(data.locations.columns.map((k,j)=>[k,entry[j]]));
      add('place',i+1,r.place,r.hexes.join(' · ')||'Off map','locations',r);
    });
    for (const side of ['commonwealth','axis']) {
      data.reinforcements[side].forEach((r,i)=>{
        const title = r.units.map(u=>u.unit).filter(Boolean).join(', ') || 'Transport';
        add('schedule',r.turn+'/'+r.stage,excerpt(title),cap(side)+' · '+cap(r.action||r.nation||'arrival'),
          'reinforcements',{side,...r},['rule:4.43'],side+'.'+(i+1));
      });
    }
    for (const [category,arr,file] of [
      ['1979 errata',data.errata_1979.errata,'errata_1979'],
      ['Rule addenda',data.rulebook_addenda.rules,'rulebook_addenda'],
      ['Counter addenda',data.rulebook_addenda.counters,'rulebook_addenda'],
      ['Schedule corrections',data.reinforcements.errata_1979,'reinforcements']
    ]) arr.forEach((r,i)=>add('amendment',r.id||r.turn+'/'+r.stage,excerpt(r.text||r.ignore||r.units?.[0].unit||category),
      category,file,r,[],category.split(' ')[0]+'.'+(i+1)));
    for (const [file,f] of Object.entries(data)) {
      const {rules,tables,headings,sequence_of_play,sheets,aircraft,unit_types,weapons,groups,
        commonwealth,axis,errata,errata_1979,counters,rows:places,flags,...meta}=f;
      const refs=[];
      for (const [id,text] of Object.entries(flags||{})) {
        const key = add('flag',id,excerpt(text),file+'.json',file,{id,text},[],id+'.'+file);
        if (!flagged.has(id)) flagged.set(id,[]);
        flagged.get(id).push(key);
        refs.push(key);
      }
      add('source',file,file+'.json','File notes and provenance',file,meta,refs);
    }
  }
  function candidates(query,kind='') {
    build();
    if (rows.has(query) && (!kind || rows.get(query).summary.kind===kind)) return [query];
    const q=norm(query), tokens=q.split(' ');
    const found=[];
    for (const r of rows.values()) {
      if (kind && kind!==r.summary.kind) continue;
      if (q && !tokens.every(t=>r.haystack.includes(t))) continue;
      const {key,id,kind:cat}=r.summary;
      const rank=!q ? 0 : id===q+'.0'&&cat==='rule' ? 8 :
        norm(id)===q && ['rule','chart','flag','amendment','scenario','setup'].includes(cat) ? 7 : r.heading===q ? 6 :
        r.heading.startsWith(q) ? 5 : r.heading.includes(q) ? 4 :
        norm(id).startsWith(q) ? 3 : r.haystack.includes(q) ? 2 : 1;
      found.push({key,rank});
    }
    return found.sort((a,b)=>b.rank-a.rank).map(r=>r.key);
  }
  function search(query='',limit=20) {
    return candidates(query).slice(0,Math.max(0,limit)).map(k=>({...rows.get(k).summary}));
  }
  function read(key) {
    build();
    key=String(key);
    if (!rows.has(key)) key=byCase.get(key)?.[0] || flagged.get(key)?.[0] || amendments.get(key)?.[0];
    const item=rows.get(key);
    if (!item) return null;
    const {file,record,summary}=item;
    const {id,kind}=summary;
    const linked = new Set(item.links);
    const patches = new Set();
    function linkCase(v) {
      for (const other of byCase.get(v)||[]) linked.add(other);
    }
    if (['rule','chart','amendment','scenario','setup'].includes(kind)) linkCase(id);
    if (['rule','chart','scenario','setup','aircraft','weapon','sheet','unit','type'].includes(kind)) {
      const chartId=({aircraft:'4.44',weapon:record.chart,sheet:'4.45',unit:'4.45',type:'4.46'})[kind];
      for (const code of [chartId||id,record.erratum].filter(v=>typeof v==='string'))
        for (const patch of amendments.get(code)||[]) patches.add(patch);
    }
    if (kind==='schedule' && record.side==='commonwealth') for (const [k,v] of rows)
      if (v.summary.kind==='amendment' && v.file===file && v.summary.id===id) patches.add(k);
    for (const ref of record.refs||[]) linkCase(ref);
    if (typeof record.params?.table==='string') linkCase(record.params.table);
    if (record.params?.file) linked.add('source:'+record.params.file.replace(/\.json$/,''));
    if (kind==='rule' && Number(id)>=60) {
      for (const [k,v] of rows) if ((v.summary.kind==='scenario'||v.summary.kind==='setup') &&
        (v.summary.id===id || v.record.victory===id)) linked.add(k);
    }
    if (kind==='rule' && (record.heading||id.endsWith('.0'))) {
      const prefix=id.endsWith('.0') ? id.slice(0,-1) : id;
      for (const [v,list] of byCase) if (v.startsWith(prefix)) linked.add(list[0]);
      for (const [v,list] of amendments) if (v.startsWith(prefix)&&!byCase.has(v)) linked.add(list[0]);
    }
    if (record.game_turn || record.params?.sequence) {
      const visit=node=>{
        if (typeof node!=='object'||!node) return;
        for (const ref of node.refs||[]) linkCase(ref);
        for (const child of Object.values(node)) visit(child);
      };
      visit(record.game_turn||record.params.sequence);
    }
    if (kind==='unit') {
      const nation=record.nation==='German'?'German':record.nation.startsWith('Italian')?'Italian':'Commonwealth';
      linked.add(typeKeys.get(nation+'/'+record.id_code));
      for (const w of record.toe?.weapons||[]) linked.add(weaponKeys.get(nation+'/'+w.weapon));
    }
    if (kind==='amendment') for (const ref of record.also_affects||[]) linkCase(ref);
    const flags = [...new Set([...(record.flags||[]),...(kind==='flag'?[id]:[])])]
      .flatMap(code=>flagged.get(code)||[]).filter(k=>k!==key)
      .map(k=>({key:k,file:rows.get(k).file+'.json',...rows.get(k).record}));
    const corrections=[...patches].map(k=>({key:k,origin:rows.get(k).summary.subtitle,...rows.get(k).record}));
    const links=[...linked].filter(k=>k!==key && rows.has(k));
    return {...summary,file:file+'.json',record,corrections,flags,links,...(guidance.has(key)?{playNote:guidance.get(key).text}:{})};
  }
  globalThis.SimLibrary=Object.freeze({search,read,open});

  // DOM presentation is loaded lazily, so command-line tools need no DOM.
  const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
    .replaceAll('"','&quot;').replaceAll("'",'&#39;');
  const icon=(path)=>'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>';
  const back=icon('M19 12H5m6-6-6 6 6 6');
  const next=icon('M5 12h14m-6-6 6 6-6 6');
  const book=icon('M12 6C9 4 5 4 2 4v14c3 0 7 0 10 2 3-2 7-2 10-2V4c-3 0-7 0-10 2v14');
  const magnifier=icon('M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6');
  const dismiss=icon('M6 6l12 12M18 6 6 18');
  const simple=x=>x==null||typeof x!=='object';
  function cell(x) {
    if (x==null) return '<span class="sr-dim">—</span>';
    if (typeof x==='boolean') return x?'Yes':'No';
    if (typeof x==='string' && /^https?:\/\//.test(x))
      return '<a target="_blank" rel="noopener noreferrer" href="'+esc(x)+'">'+esc(x)+' ↗</a>';
    return esc(x);
  }
  function grid(head,body,numeric=false) {
    return '<div class="sr-grid'+(numeric?' sr-numeric':'')+'" tabindex="0" role="region" aria-label="Data table"><table>'+
      (head.length?'<thead><tr>'+head.map(v=>'<th scope="col">'+esc(cap(v))+'</th>').join('')+'</tr></thead>':'')+
      '<tbody>'+body.map(row=>'<tr>'+row.map(v=>'<td>'+format(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  }
  function format(v,columns=[]) {
    if (simple(v)) return cell(v);
    if (Array.isArray(v)) {
      if (!v.length) return '<span class="sr-dim">—</span>';
      if (v.every(simple)) return v.map(cell).join(' · ');
      if (v.every(Array.isArray)) return grid(columns,v);
      if (v.every(x=>x&&typeof x==='object'&&!Array.isArray(x))) {
        const head=[...new Set(v.flatMap(x=>Object.keys(x)))];
        if (head.length<=15 && v.every(x=>Object.values(x).every(y=>simple(y)||(Array.isArray(y)&&y.every(simple)))))
          return grid(head,v.map(x=>head.map(k=>x[k])));
      }
      return v.map((e,i)=>'<details class="sr-sub"'+(v.length<4||!i?' open':'')+'><summary>'+
        esc((i+1)+'  ·  '+(e?.name||e?.at||e?.title||e?.stage||e?.unit||'Entry '+(i+1)))+'</summary>'+format(e)+'</details>').join('');
    }
    const entries=Object.entries(v);
    if (entries.length>2 && entries.every(([,y])=>Array.isArray(y)&&y.every(simple)))
      return grid(columns.length?['',...columns]:[],entries.map(([k,y])=>[k,...y]));
    if (entries.length>3 && entries.every(([,y])=>y&&!Array.isArray(y)&&typeof y==='object'&&Object.values(y).every(simple))) {
      const keys=[...new Set(entries.flatMap(([,y])=>Object.keys(y)))];
      if (keys.length<=14) return grid(['',...keys],entries.map(([k,y])=>[k,...keys.map(id=>y[id])]));
    }
    const singles=entries.filter(([,y])=>simple(y)||(Array.isArray(y)&&y.every(simple)&&y.join('').length<110));
    const rest=entries.filter(e=>!singles.includes(e));
    return (singles.length?'<dl>'+singles.map(([k,y])=>'<dt>'+esc(cap(k))+'</dt><dd>'+format(y)+'</dd>').join('')+'</dl>':'')+
      rest.map(([k,y])=>'<div class="sr-block"><h4>'+esc(cap(k))+'</h4>'+format(y,k==='rows'&&Array.isArray(v.columns)?v.columns:[])+'</div>').join('');
  }
  function jump(key,label) {
    return '<button type="button" data-sr-jump="'+esc(key)+'">'+esc(label)+'</button>';
  }
  function article(x) {
    const r=x.record;
    const {kind,id,subtitle,file}=x;
    const copy={...r};
    for (const k of ['id','refs','text','flags','title','heading']) delete copy[k];
    if (copy.name===x.title) delete copy.name;
    if (copy.sheet===x.title) delete copy.sheet;
    if (copy.place===x.title) delete copy.place;
    if (kind==='sheet') delete copy.units;
    if (copy.params&&Object.keys(copy.params).length===0) delete copy.params;
    if (copy.params && kind==='rule') {
      copy[copy.erratum?'Original parameters':'Parameters']=copy.params;
      delete copy.params;
    }
    if (copy.erratum===r.id) delete copy.erratum;
    if (Array.isArray(copy.columns)&&Array.isArray(copy.rows)&&copy.rows.every(Array.isArray)) delete copy.columns;
    const page=r.page?' · p. '+(Array.isArray(r.page)?r.page.join('–'):r.page):'';
    if (page) delete copy.page;
    const title=(kind==='rule'&&!r.title&&!x.playNote)?subtitle:(kind==='amendment'||kind==='flag')?subtitle:x.title;
    const kicker=labels[kind]+(kind==='source'?'':'  /  '+id)+page;
    const links=x.links.map(key=>{
      const y=rows.get(key).summary;
      const label=y.kind==='rule'?'§'+y.id+(y.title.includes('…')?'':' '+y.title):
        y.kind==='amendment'?'§'+y.id+' · '+y.subtitle:
        y.kind==='chart'?'Chart '+y.id+' · '+y.title:y.title;
      return jump(key,label);
    }).join('');
    let fields;
    if (kind==='chart'&&id==='15.79') {
      delete copy.columns; delete copy.defender; delete copy.attacker;
      fields=format(copy);
      for (const side of ['attacker','defender']) {
        const {loss_percent:loss,...secondary}=r[side];
        const bands=[...new Set(Object.values(loss).flatMap(x=>Object.keys(x)))].sort((a,b)=>b-a);
        const head=['Column',...bands.map(b=>b+'%'),...Object.keys(secondary)];
        const body=r.columns.map(c=>[c,...bands.map(b=>loss[c][b]),...Object.values(secondary).map(row=>row[c])]);
        fields+='<h3>'+cap(side)+' · printed results</h3>'+grid(head,body,true);
      }
    } else if (kind==='chart'&&id==='17.4') {
      delete copy.results;
      const changes=['+4','+3','+2','+1','0','-1','-2','-3','-4','surrender'];
      const levels=Object.keys(r.results).sort((a,b)=>parseInt(b)-parseInt(a));
      fields=format(copy)+grid(['Cohesion',...changes],levels.map(v=>[v,...changes.map(c=>r.results[v][c])]),true);
    } else if (Array.isArray(r.columns)&&Array.isArray(r.rows)&&r.rows.every(Array.isArray)) {
      delete copy.rows;
      fields=format(copy)+grid(r.columns,r.rows);
    } else fields=format(copy);
    const patches=x.corrections.map(c=>'<div class="sr-correction">'+jump(c.key,c.origin+'  ·  '+c.id+(c.effect?'  /  '+cap(c.effect):''))+
      '<p>'+esc(c.text||c.ignore||c.units?.[0]?.unit||'See correction')+'</p></div>').join('');
    const corrections=patches && ['aircraft','type','sheet','weapon','unit'].includes(kind)?
      '<details><summary>Corrections for the full chart ('+x.corrections.length+')</summary>'+patches+'</details>':patches;
    const flags=x.flags.map(f=>'<div class="sr-flag">'+jump(f.key,'Note '+f.id)+'<p>'+esc(f.text)+'</p></div>').join('');
    const source=(r.text?'<p class="sr-text">'+esc(r.text)+'</p>':'')+corrections;
    const guide=x.playNote?'<div class="sr-correction"><strong>In Sandfront</strong><p>'+esc(x.playNote)+'</p></div>'+
      '<details><summary>Supplied rule and source notes</summary>'+source+fields+flags+'</details>':source;
    return '<div class="sr-title"><small>'+esc(kicker)+'</small><h2>'+esc(title)+'</h2>'+
      (title!==subtitle&&kind!=='source'?'<div class="sr-dim">'+esc(subtitle)+'</div>':'')+'</div>'+
      guide+
      (links?'<div class="sr-links"><h4>'+(kind==='sheet'?'Units and references':'Related entries')+'</h4>'+links+'</div>':'')+
      (x.playNote?'':fields+flags)+
      (kind!=='source'?'<div class="sr-provenance">'+book+jump('source:'+file.slice(0,-5),file)+'</div>':'');
  }
  function open(query='') {
    build();
    document.getElementById('sim-reference')?.close();
    const dialog=document.createElement('dialog');
    dialog.id='sim-reference';
    dialog.setAttribute('aria-labelledby','sr-name');
    const counts={};
    for (const row of rows.values()) counts[row.summary.kind]=(counts[row.summary.kind]||0)+1;
    const choices=Object.entries(labels).map(([kind,title])=>
      '<option value="'+kind+'">'+title+' ('+counts[kind]+')</option>').join('');
    dialog.innerHTML='<div class="sr-bar">'+book+'<h2 id="sr-name">Campaign reference</h2>'+
      '<small>Source material &nbsp; / &nbsp; 1979</small><button aria-label="Close reference" data-sr="close">'+dismiss+'</button></div>'+
      '<div class="sr-filters"><label>'+magnifier+'<input type="search" aria-label="Search the reference" placeholder="Find a rule, formation or place…" autofocus autocomplete="off"></label>'+
      '<select aria-label="Filter by collection"><option value="">All collections</option>'+choices+'</select></div>'+
      '<div class="sr-body"><div class="sr-left"><div class="sr-total" role="status"></div><div class="sr-list" aria-label="Search results"></div></div>'+
      '<div class="sr-right"><article tabindex="0" aria-label="Selected entry"></article>'+
      '<div class="sr-actions"><button data-sr="return">'+back+' Back</button><span></span>'+
      '<button data-sr="prev" aria-label="Previous result">'+back+'</button><button data-sr="next" aria-label="Next result">'+next+'</button></div></div></div>';
    const el=sel=>dialog.querySelector(sel);
    const input=el('input'), filter=el('select'), list=el('.sr-list'), reader=el('article');
    const history=[];
    let results=[],index=0,limit=60;
    function paint() {
      const count=results.length;
      el('.sr-total').textContent=count.toLocaleString('en-US')+(count===1?' entry':' entries');
      const current=results[index];
      el('[data-sr=prev]').disabled=index<=0;
      el('[data-sr=next]').disabled=index>=count-1;
      el('[data-sr=return]').disabled=!history.length;
      el('.sr-actions span').textContent=current?(index+1)+' / '+count:'';
      list.innerHTML=results.slice(0,limit).map((key,i)=>{
        const r=rows.get(key).summary;
        return '<button data-sr-index="'+i+'"'+(i===index?' aria-current="true"':'')+'><small>'+
          esc(labels[r.kind]+(r.kind==='source'?'':'   /   '+r.id))+'</small><b>'+esc(r.title)+'</b></button>';
      }).join('')+(count>limit?'<button data-sr="more">Show more results</button>':'');
      reader.innerHTML=current?article(read(current)):'<div class="sr-empty">'+magnifier+'<h2>No matching entries</h2><p>Try another case number, a shorter name or a different collection.</p><button data-sr="clear">Clear search</button></div>';
      reader.scrollTop=0;
      const selected=el('[aria-current=true]');
      selected?.scrollIntoView({block:'nearest',inline:'nearest'});
    }
    function searchNow() {
      results=candidates(input.value,filter.value);
      index=0; limit=60; list.scrollTop=0;list.scrollLeft=0;
      paint();
    }
    function select(i) {
      if (i<0||i>=results.length) return;
      index=i; limit=Math.max(index+1,limit);
      paint();
    }
    input.addEventListener('input',searchNow);
    filter.addEventListener('change',searchNow);
    dialog.addEventListener('keydown',e=>{
      e.stopPropagation();
      if (e.key==='Escape') {e.preventDefault();dialog.close();return;}
      if (e.target!==input) return;
      if (e.key==='ArrowDown'||e.key==='ArrowUp') {
        e.preventDefault();
        select(index+(e.key==='ArrowDown'?1:-1));
      } else if (e.key==='Enter') reader.focus();
    });
    dialog.addEventListener('click',e=>{
      e.stopPropagation();
      const btn=e.target.closest('button');
      if (!btn) return;
      const {sr,srIndex,srJump}=btn.dataset;
      if (sr==='close') return dialog.close();
      if (sr==='clear') {input.value='';filter.value='';searchNow();input.focus();return;}
      if (sr==='prev'||sr==='next') select(index+(sr==='prev'?-1:1));
      if (sr==='more') {
        const n=limit,scroll=reader.scrollTop;
        limit+=60;paint();reader.scrollTop=scroll;
        el('[data-sr-index="'+n+'"]')?.focus();
      }
      if (srIndex!==undefined) {
        select(Number(srIndex));
        el('[aria-current=true]')?.focus({preventScroll:true});
      }
      if (srJump) {
        history.push({q:input.value,kind:filter.value,index,limit,scroll:reader.scrollTop});
        input.value=srJump;filter.value='';searchNow();reader.focus({preventScroll:true});
      }
      if (sr==='return' && history.length) {
        const prev=history.pop();
        input.value=prev.q;filter.value=prev.kind;
        results=candidates(input.value,filter.value);
        limit=prev.limit;select(prev.index);reader.scrollTop=prev.scroll;
      }
    });
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    document.body.append(dialog);
    input.value=query;
    dialog.showModal();
    searchNow();
  }
})();
