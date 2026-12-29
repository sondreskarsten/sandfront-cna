<script lang="ts">
  import DutyMark from './DutyMark.svelte'
  import {labels, type Duty} from './role-journal'
  import type {DutyAction} from './duty-actions'

  let {duty,actions,jump,open}:{
    duty:Duty; actions:DutyAction[]; jump:(action:DutyAction)=>void; open:()=>void
  }=$props()
  let more=$state(false)
  const first=$derived(actions[0])
</script>

{#if first}
  <div class="orders" data-testid="role-actions" data-lead={duty}>
    <div class="bar">
      <button class="lead" data-testid="role-action" type="button" data-target={first.target}
        title={first.detail??first.label} onclick={()=>jump(first)}>
        <DutyMark {duty} size={25}/>
        <span>{first.label}</span><b aria-hidden="true">↓</b>
      </button>
      {#if actions.length>1}
        <button class="other" type="button" data-testid="more-role-actions"
          aria-expanded={more} onclick={()=>more=!more}>{more?'Less ↑':'More ▾'}</button>
      {/if}
    </div>
    {#if more}
      {#each actions.slice(1) as action}
        <button class="option" type="button" data-role-action={action.target}
          title={action.detail??action.label} onclick={()=>{more=false;jump(action)}}>{action.label} ↓</button>
      {/each}
    {/if}
  </div>
{:else}
  <button class="overview" type="button" onclick={open}>{labels[duty]} briefing →</button>
{/if}
<style>
  .orders{margin-top:9px}
  .bar{display:flex;gap:7px}
  .bar button,.overview,.option{font:600 15px/1.12 var(--body);cursor:pointer;padding:7px 10px;
    border:1px solid var(--role-ink);border-radius:3px;color:var(--role-ink);text-align:left}
  .bar .lead{display:flex;gap:9px;align-items:center;min-height:37px;min-width:0;
    flex:1;padding:5px 10px 5px 6px;background:linear-gradient(#ffffff38,transparent),var(--role-ink);
    color:#112833;box-shadow:inset 0 0 0 1px #fff5,0 1px 3px #061c29}
  .lead :global(svg){color:var(--role-ink);flex:none}
  .lead b{margin-left:auto;font-size:18px}
  .bar button:hover,.option:hover,.overview:hover{background:#fff1ce;color:#152e40}
  .option,.overview{display:block;width:100%;margin-top:5px}
  button:focus-visible{outline:2px solid white;outline-offset:2px}
</style>
