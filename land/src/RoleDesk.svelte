<script lang="ts">
  import {onMount} from 'svelte'
  import {sideName} from './clock'
  import {isHex} from './map'
  import {duties,labels,dutyFor,windowFor,type Duty,type Receipt} from './role-journal'
  import {roleIntel} from './role-intel'
  import type {Roster} from './local-command'
  import type {Situation,View,Side} from './types'
  import type { DutyChoice } from "./duty-choices"
  import type { Order } from "./types"
  import DutyMark from './DutyMark.svelte'

  let {view,side,choices,issue,roster,journal,situation,guide,delegated,close,locate,review,inspect,configure}:{
    choices:DutyChoice[];issue:(order:Order,v:View)=>void;view:View;side:Side;roster:Roster;journal:Receipt[];situation:Situation|null;
    guide:[string,string,string];delegated:boolean;close:()=>void;locate:(hex:string)=>void;
    review:(secondary?:Duty)=>void;inspect:(duty:Duty)=>void;configure:()=>void
  }=$props()
  const active=$derived(dutyFor(view))
  const period=$derived(windowFor(view))
  let chosen=$state<Duty|null>(null)
  const duty=$derived(chosen??active)
  const current=$derived(duty===active)
  let filter=$state<"ready"|"prep"|"legs">("ready")
  const legs=$derived(view.support?.routes??[])
  const info=$derived(roleIntel(view,duty,situation,filter==="legs"?undefined:filter))
  const supporting=$derived.by(()=>{
    const roles=new Set<Duty>()
    if(!view.support && view.raids?.length)roles.add('chief')
    for(const cmd of view.support?.commands??[]){
      if(cmd.id!=='back')roles.add(dutyFor(view,{campaign:cmd.id}))
    }
    roles.delete(active)
    return roles
  })
  const recent=$derived(journal.filter(r=>r.side===side).slice().reverse())
  const activity=$derived(recent.filter(r=>r.duty===duty))
  const now=(r:Receipt)=>r.turn===period.turn && r.stage===period.stage
  const recorded=(d:Duty)=>recent.some(r=>r.duty===d && now(r))
  const title:Record<Duty,string>={chief:"Commander-in-Chief",logistics:"Logistics Commander",rear:"Rear Area Commander",air:"Air Commander",front:"Front-Line Commander"}
  const book:Record<Duty,string>={chief:"Ground report",logistics:"Supply report",rear:"Engineering report",air:"Air report",front:"Ground report"}
  let dialog:HTMLDialogElement
  let pane:HTMLElement
  function select(d:Duty){chosen=d;pane.scrollTop=0}
  function route(fn:()=>void){dialog.close();close();fn()}
  onMount(()=>{dialog.showModal();dialog.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus()})
</script>

<dialog id="command-staff" bind:this={dialog} data-testid="command-room" aria-label={sideName(side)+' command staff'}
  class:cw={side==='cw'} onclose={close}>
  <header>
    <div><div class="eyebrow">{sideName(side)} · Turn {period.turn} · Stage {period.stage}</div>
      <h2>Command staff</h2>
    </div>
    <button class="roster" onclick={()=>route(configure)}>Assign roles</button>
    <button class="exit" aria-label="Return to map" onclick={()=>dialog.close()}>×</button>
  </header>
  <div class="room">
    <nav aria-label="Staff responsibilities">
      {#each duties as d (d)}
        {@const done=recorded(d)}
        <button class:live={active===d} data-duty={d} aria-pressed={d===duty}
          onclick={()=>select(d)}>
          <DutyMark duty={d} size={40}/>
          <span><b>{labels[d]}</b>
            {#if roster[side][d]}<span class="player">{roster[side][d]}</span>{/if}
            <span class="state">
              {#if active===d}<em>{delegated?'Staff on duty':'To decide'}</em>
              {:else if supporting.has(d)}<em>Options available</em>
              {:else if !done}Standing by{/if}
              {#if done}<span class="tally">✓ Activity this stage</span>{/if}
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
      <p class="focus">{info.focus}</p>
      <div class="metrics">
        {#each info.metrics as m}
          <div><strong>{m.value}</strong><span>{m.label}</span></div>
        {/each}
      </div>
      {#if current}
        <div class="decision" data-testid="duty-decision">
          <div class="eyebrow">{delegated?'Delegated · paused':'Decision now'}</div>
          <h4>{choices[0]?.label==='Finish assaults'?'Assaults resolved':guide[0]}</h4>
          <p>{guide[1]}</p>
          {#each choices as choice}
            <button data-testid="duty-issue" onclick={()=>route(()=>issue(choice.order,view))}>{choice.label}</button>
          {/each}
          <button data-testid="duty-review" class:secondary={choices.length>0} onclick={()=>route(review)}>Review orders →</button>
        </div>
      {:else}
        <div class="waiting">
          {#if supporting.has(duty)}
            <button class="option" data-testid="duty-option" onclick={()=>route(()=>review(duty))}>
              {duty==="chief"&&!view.support?"Review raids and fuel":"Review options"} →
            </button>
          {:else}<span>Current decision</span>{/if}
          <button data-testid="duty-return" onclick={()=>select(active)}>{roster[side][active]?roster[side][active]+' · ':''}{labels[active]} · {guide[0]} →</button>
        </div>
      {/if}
      <div class="columns" class:wide={!activity.length}>
        <div>
          <h5>{info.airCounts?"Squadrons":"On the map"}</h5>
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
                <button class="site" data-site={hex} onclick={()=>route(()=>locate(hex))}>
                  <span><b>{leg.mission}</b><span>{leg.from} → {leg.to}</span></span>
                  <strong>{hex} ↗</strong>
                </button>
              {:else}
                <div class="site"><span><b>{leg.mission}</b><span>{leg.from} → {leg.to}</span></span></div>
              {/if}
            {/each}
          {:else}
          {#if info.airCounts && info.sites.length}
            <p class="muted sample">One squadron per base, up to four bases. See the Air report for all squadrons.</p>
          {/if}
          {#each info.sites.filter(s=>isHex(s.hex)) as site}
            <button class="site" class:alert={site.alert} data-site={site.hex} onclick={()=>route(()=>locate(site.hex))}>
              <span><b>{site.title}</b><span>{site.detail}</span></span>
              <strong>{site.hex} ↗</strong>
            </button>
          {:else}<p class="muted">{info.airCounts?"No matching squadrons on the map.":"No locations flagged for this role."}</p>{/each}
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
</dialog>
<style>
  dialog{--navy:#112c3d;--gilt:#f8d486;--edge:#a48147;--accent:#ad5429;
    width:min(976px,94vw);max-height:min(770px,92dvh);overflow:hidden;color:#282419;
    background:#f6edd9;border:2px solid var(--edge);box-shadow:0 18px 65px #050e17b0;
    font:16px/1.28 var(--body);border-radius:6px}
  dialog.cw{--accent:#32688b}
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
  .sample{font-size:14px}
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
  button.site:hover{background:#ead8ac}
  .book{color:#19526a;text-decoration:underline;text-underline-offset:3px;margin-top:10px;font-size:15px}
  @media(max-height:760px){nav button{min-height:64px;padding:9px}section{padding-top:12px}.metrics{margin:9px 0}.decision{padding:10px 14px}}
</style>
