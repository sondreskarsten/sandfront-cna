<script lang="ts">
  import { onMount } from "svelte"
  import { sideName } from "./clock"
  import { isHex } from "./map"
  import type { Situation } from "./types"
  let {report,locate,close,pin,pinned,initial="ground"}:{pin?:()=>void;pinned:boolean;initial?:keyof Situation["pages"];report:Situation;locate:(h:string)=>void;close:()=>void}=$props()
  const pages={ground:"Ground",supplies:"Supplies",transport:"Transport",air:"Air",works:"Engineering"}
  type Tab=keyof typeof pages
  const tabs=Object.keys(pages) as Tab[]
  let tab=$state<Tab>("ground"),search=$state(""),onlyAlerts=$state(false)
  let limit=$state(30)
  let list:HTMLDivElement
  const rows=$derived(report.pages[tab])
  const alerts=$derived(rows.filter(r=>r.alert).length)
  const matches=$derived(rows.filter(row=>{
    if(onlyAlerts&&!row.alert)return false
    const label=[row.hex,row.place,row.id,row.title,row.detail,row.label].join(' ').toLowerCase()
    return search.trim().toLowerCase().split(/\s+/).every(k=>label.includes(k))
  }))
  function reset(){limit=30;if(list)list.scrollTop=0}
  function choose(k:Tab){tab=k;onlyAlerts=false;search='';reset()}
  function jump(h:string){locate(h);if(!pinned)close()}
  function present(dialog:HTMLDialogElement){dialog.showModal()}
  onMount(()=>choose(initial))
</script>
{#snippet content()}
  <section>
    <header>
      <div>
        <small>{sideName(report.side)} &nbsp; / &nbsp; Turn {report.turn} · Stage {report.stage}</small>
        {#if !pinned}<h2>Field report</h2>{/if}
      </div>
      {#if pin}<button class="pin" data-testid="pin-field" onclick={pin}>{pinned?'Expand':'Pin to map'}</button>{/if}
      <button aria-label="Close field report" onclick={close}>×</button>
    </header>
    <nav aria-label="Field report section">
      {#each tabs as k}
        <button aria-pressed={tab===k} data-page={k} onclick={()=>choose(k)}>{pages[k]}</button>
      {/each}
    </nav>
    <div class="totals">
      {#if tab==='supplies'}
        {#each Object.entries(report.stocks) as [k,n]}
          <div><b>{n.toLocaleString('en-US')}</b> {k}</div>
        {/each}
      {:else}
        <div><b>{report.pages.ground.length}</b> formations</div>
        <div><b>{report.trucks.toLocaleString('en-US')}</b> trucks</div>
        <div><b>{report.ready} / {report.aircraft}</b> aircraft ready</div>
      {/if}
    </div>
    <div class="tools">
      <input type="search" placeholder="Find unit, place or hex…" aria-label="Search field report" bind:value={search} oninput={reset}/>
      {#if alerts}
        <button aria-pressed={onlyAlerts} onclick={()=>{onlyAlerts=!onlyAlerts;reset()}}>{alerts} flagged</button>
      {/if}
      <span>{matches.length} / {rows.length}</span>
    </div>
    <div class="entries" bind:this={list}>
      {#each matches.slice(0,limit) as row}
        {@const mapped=isHex(row.hex)}
        <button class="entry" data-location={row.hex} disabled={!mapped} onclick={()=>jump(row.hex)}>
          <span class="place"><b>{row.hex}</b>{#if row.place&&row.place!==row.title}<small>{row.place}</small>{/if}</span>
          <span class="unit"><strong>{row.title}</strong><span>{row.detail}</span></span>
          <span class="state" class:alert={row.alert}>{row.label}</span>
          {#if mapped}<span aria-hidden="true" class="arrow">↗</span>{/if}
        </button>
      {:else}
        <p>{rows.length?'No matching records.':'No entries for this command.'}</p>
      {/each}
      {#if matches.length>limit}
        <button class="more" onclick={()=>limit+=40}>Show more ↓</button>
      {/if}
    </div>
    <footer>{tab==='supplies'?'Depot stock excludes loads carried by units and trucks.':'Select a location to centre the map. This issues no orders.'}</footer>
  </section>
{/snippet}
{#if pinned}
  <div class="dock" data-testid="field-book">{@render content()}</div>
{:else}
  <dialog use:present data-testid="field-book" aria-label="Field report" onclose={close}>
    {@render content()}
  </dialog>
{/if}

<style>
  dialog{width:min(805px,96vw);padding:0;border:1px solid #988563;background:#f5efdf;color:#24322a;border-radius:5px;box-shadow:0 20px 85px #191f1a55}
  dialog::backdrop{background:#0b161bb8}
  section{display:flex;flex-direction:column;max-height:90dvh;height:min(728px,90dvh)}
  header,.tools,.totals,nav,.entry{display:flex;align-items:center}
  header{background:#253730;color:#fcf7e7;padding:18px 24px 13px;justify-content:space-between}
  header small{color:#f5c66e;letter-spacing:.12em;text-transform:uppercase;font-size:12px}
  header h2{font-size:30px}
  header button{font:26px/1 var(--body);width:38px;height:38px;color:#fff6d9;border:1px solid #a9a38270;border-radius:3px}
  nav{background:#253730;color:#ebe5d1;padding:0 12px;gap:2px}
  nav button{padding:12px 13px 10px;font-size:16px;white-space:nowrap;border-bottom:3px solid transparent}
  nav button[aria-pressed=true]{color:#ffcd69;border-color:#ffcd69}
  nav button:hover,header button:hover{background:#46584e}
  .totals{padding:13px 22px;gap:10px 22px;flex-wrap:wrap;background:#e9dfc9;border-bottom:1px solid #ccc0a7;font-size:15px}
  .totals b{font:600 19px var(--heading);margin-right:3px}
  .tools{padding:12px 20px;gap:12px;border-bottom:1px solid #d1c2a7;font-size:14px}
  input{background:#fffaf0;border:1px solid #b5a484;border-radius:3px;padding:8px 12px;flex:1;min-width:60px}
  .tools button{padding:7px 10px;color:#9b3e24;border:1px solid #bda185;border-radius:3px}
  .tools button[aria-pressed=true]{background:#923b24;color:#fff6e0}
  .entries{overflow:auto;flex:1;overscroll-behavior:contain}
  .entry{width:100%;border-bottom:1px solid #daccb0;padding:12px 22px;text-align:left;gap:14px;font-weight:400}
  .entry:nth-child(even){background:#faf5e9}
  .entry:not(:disabled):hover{background:#efd598;filter:none}
  .entry:disabled{opacity:1}
  .place{width:110px;flex-shrink:0;overflow-wrap:anywhere;color:#5b5140}
  .place b{font-weight:600;letter-spacing:.02em}
  .place small,.unit span{display:block;font-size:14px;line-height:1.28}
  .unit{flex:1;min-width:0;overflow-wrap:anywhere}
  .unit strong{font-size:17px;font-weight:600}
  .unit span{color:#62594d}
  .state{font-size:14px;font-weight:600;max-width:120px;text-align:right}
  .alert{color:#9b3e24}
  .arrow{color:#735d36}
  .more,p{display:block;margin:25px auto;text-align:center}
  footer{border-top:1px solid #c7baa1;padding:11px 20px;font-size:14px;color:#51483a}
  @media(max-width:580px){
    header{padding:14px 14px 8px}header h2{font-size:25px}
    nav{padding:0 6px;justify-content:space-around}
    nav button{font-size:clamp(11px,3.48vw,15px);padding:10px 2px}
    .tools{padding:9px;gap:7px}.tools button{padding:7px}
    .totals{font-size:12px;padding:9px;justify-content:space-between;gap:5px}
    .totals b{display:block;font-size:15px}
    .entry{padding:11px;gap:4px 8px;display:grid;grid-template-columns:1fr auto auto}
    .place{width:auto;grid-column:1;font-size:14px}.place small{display:inline;margin-left:8px}
    .unit{grid-row:2;grid-column:1/-1}
    .state{font-size:13px;max-width:138px}
    .unit strong{font-size:16px}.unit span,footer{font-size:13px}
  }
  header .pin{margin-left:auto;margin-right:12px;width:auto;font:600 15px var(--body);color:#ffe2a2;padding:6px 12px}
  .dock{background:#f5efdf;color:#24322a;min-height:0;flex:1}
  .dock section{height:100%;max-height:none}
  .dock header,.dock nav{background:#112c3d}
  .dock header{padding:6px 9px 7px 12px;gap:5px}
  .dock header small{font-size:11px;letter-spacing:.055em}
  .dock header .pin{font-size:14px;padding:5px 8px;margin-right:0}
  .dock header button{height:32px;border-color:#c7a562}
  .dock nav{padding:0 6px;flex-wrap:wrap;justify-content:center}
  .dock nav button{font-size:14px;padding:7px 6px}
  .dock .totals{font-size:13px;gap:4px 10px;padding:8px 12px}
  .dock .totals b{font-size:16px}
  .dock .tools{padding:8px 10px;gap:5px;flex-wrap:wrap}
  .dock .tools input{padding:7px}
  .dock .tools button{padding:7px 5px}
  .dock .entry{display:grid;grid-template-columns:1fr auto auto;gap:4px 8px;padding:10px 12px}
  .dock .place{width:auto;font-size:14px}
  .dock .unit{grid-column:1/-1;grid-row:2}
  .dock .state{max-width:134px;overflow-wrap:anywhere}
  .dock footer{font-size:13px;padding:8px 12px}
</style>
