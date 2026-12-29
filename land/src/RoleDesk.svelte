<script lang="ts">
  import {sideName} from './clock'
  import {isHex} from './map'
  import {duties,labels,dutyFor,windowFor,type Duty,type Receipt} from './role-journal'
  import {roleIntel} from './role-intel'
  import type {Roster} from './local-command'
  import type {Situation,View,Side} from './types'
  import type { DutyChoice } from "./duty-choices"
  import type { Order } from "./types"
  import DutyMark from './DutyMark.svelte'
  import StaffLinks from './StaffLinks.svelte'
  import type {DutyAction} from './duty-actions'

  let {pinned,pin,planning,view,side,choices,issue,roster,journal,situation,guide,delegated,close,locate,review,inspect,configure,initial,routes,jump,read,hex}:{
    pinned:boolean;pin:()=>void;planning:boolean
    initial?:Duty; routes:Partial<Record<Duty,DutyAction[]>>; hex:string|null;
    jump:(a:DutyAction,d:Duty)=>void; read:(p:keyof Situation["pages"],d:Duty)=>void
    choices:DutyChoice[];issue:(order:Order,v:View)=>void;view:View;side:Side;roster:Roster;journal:Receipt[];situation:Situation|null;
    guide:[string,string,string];delegated:boolean;close:()=>void;locate:(hex:string,other:Duty)=>void;
    review:(secondary?:Duty)=>void;inspect:(duty:Duty)=>void;configure:()=>void
  }=$props()
  const active=$derived(dutyFor(view))
  const period=$derived(windowFor(view))
  let chosen=$state<Duty|null>(null)
  const duty=$derived(chosen??initial??active)
  const shortcuts=$derived(routes[duty]??[])
  const current=$derived(duty===active)
  // A referred base with only unready aircraft should open on those squadrons.
  let filter=$derived.by(():"ready"|"prep"|"legs"=>{
    if(duty!=="air" || situation?.side!==side || situation.turn!==period.turn || situation.stage!==period.stage)return "ready"
    const local=situation.pages.air.filter(r=>r.hex===place)
    const rows=local.length?local:situation.pages.air
    return rows.length && rows.every(r=>r.alert)?"prep":"ready"
  })
  const legs=$derived(view.support?.routes??[])
  // An explicitly consulted desk keeps its site until the map focus changes.
  let place=$derived(hex)
  const info=$derived(roleIntel(view,duty,situation,filter==="legs"?undefined:filter,place))
  let siteList:HTMLElement
  let limit=$derived.by(()=>info.sites.length>4?4:info.sites.length)
  const mapped=$derived(info.sites.reduce((n,s)=>n+1+s.more.length,0))
  const supporting=$derived.by(()=>{
    const roles=new Set<Duty>()
    for(const d of duties)if(routes[d]?.length)roles.add(d)
    roles.delete(active)
    return roles
  })
  const recent=$derived(journal.filter(r=>r.side===side).slice().reverse())
  const activity=$derived(recent.filter(r=>r.duty===duty))
  const now=(r:Receipt)=>r.turn===period.turn && r.stage===period.stage
  const recorded=(d:Duty)=>recent.some(r=>r.duty===d && now(r))
  // dutyChoices only offers this exit after preview verifies reserve release.
  const finish=$derived(!planning && choices[0]?.label==="Finish assaults")
  function jumpToSites(){
    siteList.focus({preventScroll:true})
    pane.scrollTop+=siteList.getBoundingClientRect().top-pane.getBoundingClientRect().top-12
  }
  function status(d:Duty,small=false) {
    if(planning)return d===active?"Draft":""
    if(d===active)return delegated?(small?"Staff":"Staff on duty"):(small?"Now":"To decide")
    if(supporting.has(d))return small?"Option":"Options available"
    if(d==="rear" && finish)return small?"Next":"Next · Reserve release"
    return ""
  }
  const title:Record<Duty,string>={chief:"Commander-in-Chief",logistics:"Logistics Commander",rear:"Rear Area Commander",air:"Air Commander",front:"Front-Line Commander"}
  const book:Record<Duty,string>={chief:"Ground report",logistics:"Supply report",rear:"Engineering report",air:"Air report",front:"Ground report"}
  let pane:HTMLElement
  function select(d:Duty,h?:string){chosen=d;place=h??hex;pane.scrollTop=0}
  function route(fn:()=>void){if(!pinned)close();fn()}
  function present(dialog:HTMLDialogElement){
    dialog.showModal()
    dialog.querySelector<HTMLButtonElement>('nav [aria-pressed="true"]')?.focus()
  }
  const short:Record<Duty,string>={chief:'Chief',logistics:'Supply',rear:'Rear',air:'Air',front:'Front'}
</script>

{#snippet content()}
  <header>
    <div><div class="eyebrow">{sideName(side)} · Turn {period.turn} · Stage {period.stage}</div>
      {#if !pinned}<h2>Command staff</h2>{/if}
    </div>
    {#if !pinned}<button class="roster" disabled={planning} onclick={()=>route(configure)}>Assign roles</button>{/if}
    <button class="pin" data-testid="pin-staff" onclick={pin}>{pinned?'Expand':'Pin to map'}</button>
    <button class="exit" aria-label="Return to map" onclick={close}>×</button>
  </header>
  <div class="room">
    <nav aria-label="Staff responsibilities">
      {#each duties as d (d)}
        {@const done=recorded(d)}
        <button class:live={active===d} data-duty={d} aria-pressed={d===duty}
          title={title[d]+(status(d)?' · '+status(d):'')+(done?' · Activity this stage':'')}
          aria-label={title[d]+(status(d)?' · '+status(d):'')+(done?' · Activity this stage':'')}
          onclick={()=>select(d)}>
          <DutyMark duty={d} size={pinned?28:40}/>
          <span><b>{pinned?short[d]:labels[d]}</b>
            {#if roster[side][d]}<span class="player">{roster[side][d]}</span>{/if}
            <span class="state">
              {#if status(d)}<em>{status(d,pinned)}</em>
              {:else if !done && !pinned}Standing by{/if}
              {#if done}<span class="tally">✓{pinned?"":" Activity this stage"}</span>{/if}
            </span>
          </span>
        </button>
      {/each}
    </nav>
    <section bind:this={pane} data-testid="duty-report" data-role={duty}>
      <div class="identity">
        <h3>{title[duty]}</h3>
        {#if roster[side][duty]}<b>{roster[side][duty]}</b>{/if}
      </div>
      <p class="focus">{#if finish && duty==="front"}Finishing hands reserve release to {roster[side].rear || "the Rear Area Commander"}. Review the field log first.{:else}{info.focus}{/if}
        {#if info.sites.length && !(info.airCounts && filter==="legs" && legs.length)}
          <button class="jump" data-testid="desk-sites" onclick={jumpToSites}>{info.sites.length} {info.sites.length===1?"location":"locations"} ↓</button>
        {/if}
      </p>
      <div class="metrics" aria-label="Army figures">
        {#each info.metrics as m}
          <div><strong>{m.value}</strong><span>{m.label}</span></div>
        {/each}
      </div>
      {#if planning}
        <div class="waiting">Order in preview · Confirm or cancel on the map.</div>
      {:else if current}
        <div class="decision" data-testid="duty-decision">
          <div class="eyebrow">{delegated?'Delegated · paused':'Decision now'}</div>
          <h4>{finish?'Assaults resolved':guide[0]}</h4>
          {#if !pinned && !finish}<p>{guide[1]}</p>{/if}
          {#each choices as choice}
            <button data-testid="duty-issue" onclick={()=>route(()=>issue(choice.order,view))}>{choice.label}</button>
          {/each}
          <button data-testid="duty-review" class:secondary={choices.length>0}
            onclick={()=>route(()=>shortcuts[0]?jump(shortcuts[0],duty):review())}>{shortcuts[0]?.label??'Review orders'} →</button>
          {#each shortcuts.slice(1) as shortcut}
            <button class="secondary" title={shortcut.detail} onclick={()=>route(()=>jump(shortcut,duty))}>{shortcut.label} →</button>
          {/each}
        </div>
      {:else}
        <div class="waiting">
          {#if supporting.has(duty)}
            {#each shortcuts as shortcut,i}
              <button class="option" data-testid={i===0?'duty-option':undefined} title={shortcut.detail}
                onclick={()=>route(()=>jump(shortcut,duty))}>{shortcut.label} →</button>
            {/each}
          {:else}<span>Current decision</span>{/if}
          <button data-testid="duty-return" onclick={()=>select(active)}>{roster[side][active]?roster[side][active]+' · ':''}{labels[active]} · {guide[0]} →</button>
        </div>
      {/if}
      {#key duty}
        <StaffLinks {view} {duty} report={situation} {roster} {journal} hex={place}
          consult={select} locate={(h,d)=>route(()=>locate(h,d))} read={(p,d)=>route(()=>read(p,d))}/>
      {/key}
      {#if view.scenario==="grazianis-offensive" && (duty==="chief" || duty==="logistics" || duty==="front")}
        <details class="objectives" data-testid="staff-objectives">
          <summary>Turn 6 · Objectives and supply</summary>
          <p>At the end of stage 3, combat units must hold the objectives and trace a supply route. Captured stock alone proves neither.</p>
          {#if side==="axis"}
            <p><b>Tactical</b> · Hold these four places with a route to Tobruk.</p>
          {:else}
            <p><b>Tactical</b> · Hold these three places with a truck route to Alexandria or Cairo.</p>
          {/if}
          <div>
            {#each side==="axis"?[["Sidi Barrani","C4131"],["Sollum","C4021"],["Fort Maddalena","C3019"],["Giarabub","C1014"]]:[["Sollum","C4021"],["Halfaya Pass","C3922"],["Siwa","C0127"]] as [name,h]}
              <button data-goal={h} title={"Locate "+h} onclick={()=>route(()=>locate(h,duty))}>{name} ↗</button>
            {/each}
          </div>
          {#if side==="axis"}
            <p><b>Decisive</b> · Mersa Matruh and Siwa from Tobruk.</p>
            <p><b>Strategic</b> · A hex of Alexandria or Cairo supplied from map D.</p>
          {:else}
            <p><b>Decisive</b> · Bardia, Fort Maddalena, Sidi Omar, Sollum and Siwa.</p>
            <p><b>Strategic</b> · Tobruk. Both levels use the same supply sources.</p>
          {/if}
          <p class="muted">§60.81 · Final scoring checks each route.</p>
        </details>
      {/if}
      <div class="columns" class:wide={!activity.length}>
        <div>
          <h5 tabindex="-1" bind:this={siteList}>{info.airCounts?"Squadrons":"On the map"}{#if place && info.sites[0]?.hex===place} · {place} first{/if}</h5>
          {#if info.airCounts}
            <div class="filters" role="group" aria-label="Squadron readiness">
              <button aria-pressed={filter==="ready"} data-testid="air-ready" onclick={()=>filter="ready"}>Ready · {info.airCounts.ready}</button>
              <button aria-pressed={filter==="prep"} data-testid="air-prep" onclick={()=>filter="prep"}>Needs preparation · {info.airCounts.prep}</button>
              {#if legs.length}
                <button aria-pressed={filter==="legs"} data-testid="air-legs" onclick={()=>filter="legs"}>Flight legs · {legs.length}</button>
              {/if}
            </div>
          {/if}
          {#if info.airCounts && filter==="legs" && legs.length}
            {#each legs as leg}
              {@const hex=isHex(leg.to)?leg.to:isHex(leg.from)?leg.from:null}
              {#if hex}
                <button class="site" data-site={hex} onclick={()=>route(()=>locate(hex,duty))}>
                  <span><b>{leg.mission}</b><span>{leg.from} → {leg.to}</span></span>
                  <strong>{hex} ↗</strong>
                </button>
              {:else}
                <div class="site"><span><b>{leg.mission}</b><span>{leg.from} → {leg.to}</span></span></div>
              {/if}
            {/each}
          {:else}
          {#if info.airCounts && filter!=="legs"}
            {@const offMap=info.airCounts[filter]-mapped}
            <p class="muted sample">{mapped} mapped · {info.sites.length} {info.sites.length===1?"base":"bases"}{offMap?" · "+offMap+" off map in Air report":""}</p>
          {/if}
          {#key duty+filter}
          {#each info.sites.slice(0,limit) as site (site.hex)}
            <button class="site" class:referred={site.hex===place} class:alert={site.alert} data-site={site.hex} onclick={()=>route(()=>locate(site.hex,duty))}>
              <span><b>{site.title}</b><span>{site.detail}</span></span>
              <strong>{site.hex} ↗</strong>
            </button>
            {#if site.more.length}
              <details class="stack" data-stack={site.hex}>
                <summary>+{site.more.length} at {site.hex} · {site.more[0].title}{site.more.length>1?" …":""}</summary>
                {#each site.more as other}
                  <div class="observation" class:alert={other.alert}><b>{other.title}</b> {other.detail}</div>
                {/each}
              </details>
            {/if}
          {:else}<p class="muted">{info.airCounts?"No matching squadrons on the map.":"No locations flagged for this role."}</p>{/each}
          {/key}
          {#if info.sites.length>limit}
            <button class="more" data-testid="more-sites" onclick={()=>limit=Math.min(limit+12,info.sites.length)}>Show {Math.min(12,info.sites.length-limit)} more · {limit} of {info.sites.length}</button>
          {/if}
          {/if}
          {#if situation}
            <button class="book" onclick={()=>route(()=>inspect(duty))}>{book[duty]} ↗</button>
          {/if}
        </div>
        <div>
          {#if activity.length}<h5>Recent orders</h5>{/if}
          <div data-testid="duty-journal">
            {#each activity as item}
              <div class="entry">
                <span aria-hidden="true">✓</span>
                <div><b>{item.label}{item.count>1?' ×'+item.count:''}</b>
                  <span>{item.source} · {now(item)?'This stage':'Turn '+item.turn+' · Stage '+item.stage}</span>
                </div>
              </div>
            {:else}<p class="muted">No recent activity recorded for this role.</p>{/each}
          </div>
        </div>
      </div>
    </section>
  </div>
{/snippet}

{#if pinned}
  <div class="paper dock" class:cw={side==='cw'} id="command-staff" data-testid="command-room">
    {@render content()}
  </div>
{:else}
  <dialog use:present class="paper" id="command-staff" data-testid="command-room"
    aria-label={sideName(side)+' command staff'} class:cw={side==='cw'} onclose={close}>
    {@render content()}
  </dialog>
{/if}
<style>
  .paper{--navy:#112c3d;--gilt:#f8d486;--edge:#a48147;--accent:#ad5429;
    width:min(976px,94vw);max-height:min(770px,92dvh);overflow:hidden;color:#282419;
    background:#f6edd9;border:2px solid var(--edge);box-shadow:0 18px 65px #050e17b0;
    font:16px/1.28 var(--body);border-radius:6px}
  .paper.cw{--accent:#32688b}
  dialog::backdrop{background:#06182585;backdrop-filter:blur(2px)}
  header{display:flex;align-items:center;gap:18px;padding:16px 23px;flex:none;
    background:linear-gradient(172deg,#22465a,var(--navy) 75%);color:#fff2d5;
    border-bottom:3px double var(--edge)}
  .eyebrow,h5{font:600 12px/1.2 var(--body);text-transform:uppercase;letter-spacing:.15em;color:var(--gilt)}
  h2,h3,h4{font:500 27px/1.12 var(--sf-serif,var(--heading));margin:4px 0}
  h2{font-size:29px;margin-bottom:0}
  h4{font-size:22px}
  .roster{margin-left:auto;color:var(--gilt);border-bottom:1px solid #eaba6d70}
  .exit{font-size:27px;line-height:1;width:32px;height:32px;color:#ffe6b3}
  .room{display:grid;grid-template-columns:242px minmax(0,1fr);min-height:0;height:min(617px,calc(92dvh - 91px))}
  nav{display:flex;flex-direction:column;background:linear-gradient(114deg,#193a4b,#0e2536 86%);
    color:#f6eacd;overflow:auto;padding:13px 10px;gap:6px;border-right:2px solid var(--edge)}
  nav button{color:inherit;display:flex;align-items:center;gap:12px;width:100%;
    padding:12px 9px;text-align:left;min-height:76px;border:1px solid transparent;border-bottom-color:#b1cbd02e}
  nav button:hover{background:#27485b}
  nav button[aria-pressed=true]{background:linear-gradient(90deg,#375260,#1d3c50);border:1px solid #d7ac69;box-shadow:inset 3px 0 var(--gilt)}
  nav button>span{min-width:0}
  nav b{font:600 16px/1.2 var(--body)}
  nav :global(svg){color:#b8c8c8}
  nav .live :global(svg),nav button[aria-pressed=true] :global(svg){color:var(--gilt)}
  .player,.identity b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;display:block;font-size:14px}
  .player{color:#d5e1e4}
  .state{display:flex;flex-wrap:wrap;column-gap:8px;font-size:13px;font-weight:500;color:#bed1d6;margin-top:4px}
  em{color:var(--gilt);font-style:normal}
  .tally{color:#a8debf}
  section{overflow:auto;scrollbar-gutter:stable;padding:18px 12px 22px 23px;min-width:0;
    background:linear-gradient(123deg,#fff9eb99,transparent 60%),#f5ecd7}
  .identity,.waiting,.site{display:flex;align-items:center;justify-content:space-between;gap:12px}
  .identity b{max-width:40%;color:#6a4a1e}
  .objectives{margin:12px 0;color:#21384a;border-block:1px solid #b7a071;padding:7px 0}
  .objectives summary{cursor:pointer;font-weight:600}
  .objectives p{margin:7px 0;font-size:15px}
  .objectives div{display:flex;flex-wrap:wrap;gap:4px}
  .objectives button{padding:5px 8px;background:#1b4359;color:#fff1cc;border-radius:3px;font-size:14px}
  .objectives button:hover{background:#2e5a76}
  .focus,.muted{color:#5c513e;font-size:15px}
  .metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border-block:1px solid #b8a378;
    background:#f0e4c79e;margin:14px 0;padding:9px 0}
  .metrics>div{text-align:center;padding:0 6px}
  .metrics>div+div{border-left:1px solid #cdbb95}
  .metrics strong{display:block;font:600 23px/1.1 var(--heading);color:#133e4b;overflow-wrap:anywhere}
  .metrics span,.site span span,.entry div span{display:block;font-size:14px;color:#65583e;font-weight:400}
  .decision,.waiting{padding:14px 16px;border-left:5px solid var(--accent);
    background:linear-gradient(110deg,#17394b,#142936);color:#fff4d8;border-radius:2px}
  .decision p{font-size:15px;color:#e4ecec;line-height:1.28}
  .decision button{font-size:15px;margin-top:10px;background:linear-gradient(#fed584,#dfa544);
    color:#20190c;padding:7px 14px;border-radius:3px;border:1px solid #e9b85c}
  .waiting{font-size:15px;flex-wrap:wrap}
  .waiting .option{padding:6px 10px;background:#f4c773;color:#1b2632;border-radius:3px}
  .waiting button{color:var(--gilt);text-align:left}
  .decision button{margin-right:9px}
  .decision .secondary{background:none;border-color:transparent;color:#f9d893;padding-inline:4px}
  .wide.columns{grid-template-columns:1fr;gap:6px}
  .wide .site>span{display:flex;flex-wrap:wrap;gap:3px 14px;align-items:baseline}
  .wide .site b{min-width:154px}
  .sample{font-size:14px;margin:4px 0}
  .focus{margin:5px 0;overflow-wrap:anywhere}
  .jump,.more,.stack summary{color:#19526a;cursor:pointer;font-weight:600;font-size:14px}
  .jump{white-space:nowrap;text-decoration:underline;text-underline-offset:2px}
  .stack,.more{background:#eae0c7;border-left:2px solid #b29b72;padding:4px 8px;font-size:14px}
  .more{width:100%;padding:7px}
  .more:hover,.stack summary:hover{background:#ead8ac}
  .observation{padding:4px 0;border-top:1px solid #c7af805e}
  .observation.alert b{color:#883819}
  .columns>div,.site>span{min-width:0;overflow-wrap:anywhere}
  .columns h5:focus{outline:2px solid #32688b;outline-offset:2px}
  .filters{display:flex;flex-wrap:wrap;margin:10px 0;gap:6px}
  .filters button{border:1px solid #938870;padding:5px 9px;border-radius:3px;color:#254454;font-size:14px}
  .filters button[aria-pressed=true]{color:#fff0ca;background:#254454}
  .columns{display:grid;grid-template-columns:1.16fr 1fr;gap:24px}
  h5{margin:18px 0 6px;color:#594323;border-bottom:1px solid #b7a071;padding-bottom:6px}
  .entry,.site{display:flex;text-align:left;padding:8px 0;border-bottom:1px solid #c7af805e;font-size:15px;width:100%}
  .entry{gap:7px;align-items:baseline}
  .entry>span{color:#2a684a;font-weight:800}
  .site strong{white-space:nowrap;color:#356070;font-size:14px}
  .site.alert b{color:#883819}
  button.site.referred{border-left:3px solid #267270;padding-left:8px;background:#38787010}
  button.site:hover{background:#ead8ac}
  .book{color:#19526a;text-decoration:underline;text-underline-offset:3px;margin-top:10px;font-size:15px}
  @media(max-height:760px){nav button{min-height:64px;padding:9px}section{padding-top:12px}.metrics{margin:9px 0}.decision{padding:10px 14px}}
  .pin{font:600 15px var(--body);color:#ffe2a2;padding:8px 13px;border:1px solid #c7a562;border-radius:3px;background:#26485a}
  .pin:hover{background:#3b6375}
  .dock{width:100%;min-height:0;max-height:none;flex:1;display:flex;flex-direction:column;border:0;box-shadow:none;border-radius:0}
  .dock header{padding:6px 9px 7px 12px;gap:5px;border:0}
  .dock header .eyebrow{font-size:11px;letter-spacing:.065em}
  .dock .pin{margin-left:auto;padding:5px 8px;font-size:14px}
  .dock .room{grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr);flex:1;height:auto}
  .dock nav{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));border:0;border-bottom:2px solid var(--edge);gap:1px;padding:1px 5px 6px}
  .dock nav button{min-height:0;flex-direction:column;text-align:center;gap:3px;padding:5px 0;border-radius:3px}
  .dock nav b{font-size:13px}
  .dock nav .player{display:none}
  .dock nav .state{justify-content:center;font-size:11px;column-gap:2px;min-height:14px;margin-top:1px}
  .dock nav button.live{border-bottom:3px solid var(--gilt)}
  .dock nav button[aria-pressed=true]{box-shadow:none}
  .dock section{padding:11px 10px 20px 13px;overscroll-behavior:contain;overflow-wrap:anywhere}
  .dock .identity{flex-wrap:wrap;gap:0}
  .dock h3{font-size:22px}
  .dock .focus{font-size:14px}
  .dock .metrics{margin:9px 0;padding:6px 0}
  .dock .metrics strong{font-size:19px}
  .dock .metrics span{font-size:13px}
  .dock .decision,.dock .waiting{padding:9px 10px;gap:5px}
  .dock .decision button{padding:6px 7px;margin:5px 4px 0 0}
  .dock .decision .secondary{padding-inline:0}
  .dock .columns{grid-template-columns:minmax(0,1fr);gap:5px}
  .dock .site>span{min-width:0}
  .dock .wide .site b{min-width:0}
  .dock .entry{gap:4px}
  .dock :global(.team .links){grid-template-columns:minmax(0,1fr)}
  .dock :global(.team .link){padding:6px 8px;border:0}
</style>
