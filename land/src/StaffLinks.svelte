<script lang="ts">
  import DutyMark from './DutyMark.svelte'
  import {coordination, type Coordination} from './coordination'
  import {labels, windowFor, type Duty, type Receipt} from './role-journal'
  import type {Roster} from './local-command'
  import type {View, Situation} from './types'

  let {view,duty,report,journal,roster,hex,consult,locate,read,compact=false}: {
    view:View; duty:Duty; report:Situation|null; journal:Receipt[]; roster:Roster; hex:string|null
    consult:(other:Duty,h?:string)=>void; locate:(h:string,other:Duty)=>void; read:(page:Coordination["page"],other:Duty)=>void
    compact?:boolean
  }=$props()
  const signals=$derived(coordination(view,duty,report,hex))
  const period=$derived(windowFor(view))
  const pages={ground:'Ground',works:'Engineering',supplies:'Supply',air:'Air',transport:'Transport'}
  let expanded=$state<Duty|null>(null)
  const info=$derived(signals.find(s=>s.duty===expanded))
  const latest=$derived(info && journal.slice().reverse().find(r=>r.duty===info?.duty && r.side===view.to_act &&
    r.stage===period.stage && r.turn===period.turn))
  const owner=(other:Duty)=>view.to_act?roster[view.to_act][other]:undefined
</script>

{#if signals.length}
  <div class="team" class:compact data-testid={compact?'field-links':'staff-links'}>
    {#if !compact}<h5>Across the staff</h5>{/if}
    <div class="links">
      {#each signals as signal (signal.duty)}
        <button type="button" class="link" data-partner={signal.duty} aria-expanded={info===signal}
          title={labels[signal.duty]+' · '+signal.caption+' · '+signal.value+' — '+signal.reason}
          onclick={()=>expanded=info===signal?null:signal.duty}>
          <DutyMark duty={signal.duty} size={compact?26:32}/>
          <span><span class="tag">{labels[signal.duty]}{signal.hex?" · "+signal.hex:""}</span>
            <strong>{signal.value}</strong>{#if !compact}<span class="caption">{signal.caption}</span>{/if}
          </span>
          <span class="chevron" aria-hidden="true">{info===signal?'−':'+'}</span>
        </button>
      {/each}
    </div>
    {#if info}
      {@const signal=info}
      <div class="brief" data-testid="coordination-brief">
        <strong>{owner(signal.duty)??labels[signal.duty]} · {signal.caption}{signal.hex?" · "+signal.hex:""}</strong>
        <div>{signal.reason}</div>
        {#if latest}<div class="last">✓ This stage · {latest.label}</div>{/if}
        <div class="tools">
          {#if signal.hex}
            <button type="button" data-testid="partner-locate" onclick={()=>locate(signal.hex!,signal.duty)}>Locate {signal.hex} ↗</button>
          {/if}
          {#if report}
            <button type="button" data-testid="partner-report" onclick={()=>read(signal.page,signal.duty)}>{pages[signal.page]} report ↗</button>
          {/if}
          <button type="button" data-testid="partner-consult" onclick={()=>consult(signal.duty,signal.hex)}>{labels[signal.duty]} brief →</button>
        </div>
      </div>
    {/if}
  </div>
{/if}
<style>
  .team{--accent:#805621;--hair:#b6a787;--bright:#19394a;--paper:#eddfc0;--ink:#3b392f;
    --link:#14526d;margin-top:14px;font:15px/1.25 var(--body);color:var(--ink)}
  .team.compact{--accent:#ffdf91;--hair:#dabc783d;--bright:#fff2cf;--paper:#071f2f75;--ink:#e1e5df;
    --link:#ffe0a2;margin-top:7px;font-size:14px}
  h5,.tag{font:600 12px/1.2 var(--body);text-transform:uppercase;letter-spacing:.09em;color:var(--accent)}
  h5{margin:0 0 6px}
  .links{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1px;
    border-block:1px solid var(--hair);background:var(--paper)}
  .link{display:flex;align-items:center;gap:8px;min-width:0;padding:9px 12px;
    cursor:pointer;text-align:left;color:var(--accent);border-radius:0}
  .link+button{border-left:1px solid var(--hair)}
  .link:hover,.link[aria-expanded=true]{background:#b7924233}
  .link:focus-visible,.tools button:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
  .link>span{min-width:0}
  .link :global(svg){flex:none;color:#ffe2a2}
  .link strong,.caption,.tag{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .link strong{font-size:17px;font-weight:600;color:var(--bright)}
  .caption{font-size:14px;color:var(--ink)}
  .compact .link{padding:5px 6px;gap:6px}
  .compact .tag{font-size:11px;letter-spacing:.03em}
  .compact .link strong{font-size:15px}
  .chevron{margin-left:auto;font:18px var(--body)}
  .brief{padding:9px 10px 4px;border-bottom:1px solid var(--hair);background:var(--paper)}
  .brief strong{display:block;margin-bottom:2px;color:var(--bright)}
  .last{margin-top:4px}
  .tools{display:flex;gap:0 13px;flex-wrap:wrap}
  .tools button{font:600 14px var(--body);color:var(--link);cursor:pointer;padding:6px 0}
  .tools button:hover{text-decoration:underline}
</style>
