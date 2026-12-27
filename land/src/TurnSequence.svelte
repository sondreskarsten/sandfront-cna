<script lang="ts">
  import { initEngine } from "./engine";
  import { Game } from "./pkg/cna_web.js";
  let { combined }: { combined: boolean } = $props();
  type Entry = { step:number; stage:number; player:"A"|"B"|null; key:string };
  let panel: HTMLDialogElement;
  let list: HTMLDivElement;
  let air = $state(false), logistics = $state(false), stage = $state(0);
  let steps = $state<Entry[]>([]);
  const periods = ["Start","Stage 1","Stage 2","Stage 3","End"];
  const names: Record<string,string> = {
    "malta raid":"Malta raid", "arrival":"Reinforcements", "fleet":"Fleet operations",
    "assignment":"Force assignment", "retreat":"Retreat before assault", "flak":"Anti-aircraft fire",
    "breakdown":"Vehicle breakdown", "release":"Reserve release", "stage end":"End of operations stage",
    "turn end":"End of turn", "assault":"Close assault", "maintenance":"Vehicle maintenance",
    "position":"Gun positions", "reserve":"Designate reserves"
  };
  const label = (key:string) => names[key] ?? key[0].toUpperCase()+key.slice(1);
  const mode = $derived(air ? logistics ? "Combined operations" : "Land and air" : logistics ? "Land and logistics" : "Land game");
  const period = $derived(steps.filter(s=>s.stage===stage));
  const columns = $derived(stage>0 && stage<4);
  function refresh() {
    steps=JSON.parse(Game.turnSequence(logistics,air));
    list.scrollTop=0;
  }
  async function open() {
    await initEngine();
    air=combined; logistics=combined; stage=0;
    refresh(); panel.showModal();
  }
</script>

<button class="sf-link" data-testid="sequence-open" onclick={open}>Compare turn orders</button>
<dialog bind:this={panel} aria-labelledby="sequence-title" data-testid="sequence">
  <header>
    <div><small>FIELD REFERENCE &nbsp; / &nbsp; §5.2</small><h2 id="sequence-title">One game turn</h2></div>
    <button class="close" onclick={()=>panel.close()}>Close</button>
  </header>
  <div class="module" role="group" aria-label="Compare rules">
    <button aria-pressed={air} onclick={()=>{air=!air;refresh()}}>{air?'✓ ':''}Air</button>
    <button aria-pressed={logistics} onclick={()=>{logistics=!logistics;refresh()}}>{logistics?'✓ ':''}Logistics</button>
    <strong aria-live="polite">{steps.length} steps</strong>
  </div>
  <p>{mode} · {air===logistics ? 'Playable' : 'Reference only'}. Some steps run automatically.</p>
  <div class="periods" role="group" aria-label="Part of turn">
    {#each periods as title,i}
      <button aria-pressed={stage===i} onclick={()=>{stage=i;list.scrollTop=0}}>{title}</button>
    {/each}
  </div>
  <div class="steps" bind:this={list} role="region" aria-label={periods[stage]} tabindex="0">
    {#snippet row(entry:Entry)}
      <div class="step" data-testid="sequence-step"><b>{entry.step}</b>{label(entry.key)}</div>
    {/snippet}
    {#if columns}
      <h3>Before movement</h3>
      <div class="before">
        {#each period.filter(s=>!s.player && s.key!=="stage end") as entry}{@render row(entry)}{/each}
      </div>
      <div class="halves">
        {#each ["A","B"] as half}
          <div><h3>Player {half}</h3>
            {#each period.filter(s=>s.player===half) as entry}{@render row(entry)}{/each}
          </div>
        {/each}
      </div>
      {#each period.filter(s=>s.key==="stage end") as entry}{@render row(entry)}{/each}
    {:else}
      {#each period as entry}{@render row(entry)}{/each}
    {/if}
  </div>
  <footer>{columns?'Player A takes the first half of the stage. Player B follows.':'Compare schedules here. Your selected campaign stays unchanged.'}</footer>
</dialog>

<style>
  dialog {
    box-sizing:border-box; width:min(41rem,calc(100vw - 20px)); max-width:none;
    max-height:calc(100dvh - 28px); padding:0; margin:auto; border:1px solid #cca360;
    border-radius:8px; color:#f4ead4; background:#112b3b; text-align:left;
    box-shadow:0 16px 64px #0009; font:16px/1.35 "Arial Narrow",sans-serif;
  }
  dialog[open] { display:flex; flex-direction:column }
  dialog::backdrop { background:#00101cbb }
  header,.module,.periods {display:flex; gap:8px; align-items:center}
  header {justify-content:space-between; padding:16px 20px; border-bottom:1px solid #8c784e; background:#0a1f2c}
  small,h3 {color:#efc384; font:bold 12px/1.4 sans-serif; text-transform:uppercase; letter-spacing:.1em}
  h2 {font:normal 26px Georgia,serif; margin:2px 0 0; color:#fff1cf}
  dialog button {
    transition:none;
    cursor:pointer; font:inherit; font-size:15px; background:#16394b; color:inherit;
    padding:7px 14px; border:1px solid #608293; border-radius:4px; min-height:40px;
  }
  dialog button:hover {border-color:#ffc371}
  dialog button[aria-pressed=true] {background:#efc17e; color:#11232c; border-color:#f5d39b; font-weight:600}
  dialog :focus-visible {outline:2px solid #8bf4e5; outline-offset:1px}
  .module {padding:14px 20px 4px}
  strong {margin-left:auto; color:#abe2db; white-space:nowrap}
  dialog p {padding:3px 20px 10px; margin:0; font-size:14px; color:#cfdfdf}
  .periods {padding:0 20px; gap:3px}
  .periods button {flex:1; padding:6px 0; border-radius:4px 4px 0 0; white-space:nowrap}
  .steps {overflow-y:auto; overscroll-behavior:contain; padding:12px 20px; background:#f4e7cd; color:#172e37; border-top:2px solid #e9ba71}
  .step {display:flex; gap:10px; align-items:baseline; padding:6px 0; border-bottom:1px solid #644e3026}
  b {min-width:3ch; text-align:right; font-size:.86em; color:#855422; font-variant-numeric:tabular-nums}
  h3 {margin:4px 0; color:#296066}
  .before {column-count:2; column-gap:24px}
  .before .step {break-inside:avoid}
  .halves {display:grid; grid-template-columns:1fr 1fr; gap:24px; margin:16px 0}
  footer {padding:12px 20px; color:#cfdfdf; font-size:14px}
  @media(max-width:560px) {
    header,.module,.periods,dialog p,footer,.steps {padding-left:10px; padding-right:10px}
    dialog button, .periods button {font-size:14px}
    dialog button {padding:6px 9px}
    .periods button:first-child,.periods button:last-child {flex:.75}
    .before {column-count:1}
    .halves {grid-template-columns:1fr; gap:14px}
    .module {gap:5px}
    strong {font-size:14px}
    footer {font-size:13px}
  }
  @media(max-height:520px) {
    dialog[open] {display:block; overflow:auto}
    .steps {overflow:visible}
  }
</style>
