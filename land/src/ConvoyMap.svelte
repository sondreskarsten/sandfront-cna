<script lang="ts">
  import type { LaneRow, TheatreOrder } from "./types";
  import { bookedAt, stageRoom, tons, type CargoMenu } from "./convoy-map";
  let { menu, lanes, inspected, execute, locate }: {
    menu: CargoMenu; lanes: LaneRow[]; inspected?: number;
    execute: (order: TheatreOrder) => void; locate: (hex: string) => void;
  } = $props();
  let choice = $state("");
  let panel: HTMLElement;
  let receipt = $state("");
  export function focusChoice(turn?: number, loaded?: string) {
    if (loaded) receipt = "Booked · " + loaded.replace(/^Load /, "");
    const previous = turn && panel.querySelector<HTMLElement>('[data-map-order="custom-' + turn + '"]');
    const next = previous || panel.querySelector<HTMLElement>('select, [data-map-order]:enabled');
    next?.focus({preventScroll:true});
  }
  const selected = $derived(menu.kind === "load" ? menu.options.find(c => c.id === choice) : undefined);
</script>

{#snippet port(row: LaneRow)}
  <span class="number">{row.lane}</span>
  {#if row.hex && /^[A-EM]\d{4}$/.test(row.hex)}
    {@const dest = row.hex}
    <button class="port" title={"Locate " + row.port + " · " + dest}
      aria-label={"Locate " + row.port} onclick={()=>locate(dest)}>
      <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5"/><path d="M8 0v5m0 6v5M0 8h5m6 0h5"/></svg>{row.port}
    </button>
  {:else}
    <span class="off">{row.port} <small>off map</small></span>
  {/if}
{/snippet}

<section bind:this={panel} class="shipping" data-testid="lane-strip" data-cargo={menu.kind} aria-label="Convoy lanes">
  <header>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11l9-3 9 3-3 7-6 2-6-2zM6 10V5h12v5M10 5V2h4v3M12 9v11"/></svg>
    <h2>{menu.kind==="split" ? "Split cargo by port" : "Turn "+menu.turn+" · "+(menu.kind==="lane"?"Choose port":menu.kind==="stage"?"Choose stage":"Stage "+menu.stage)}</h2>
    {#if menu.kind !== "split"}
      {@const back=menu.back}
      <button class="back" title={back.detail} onclick={()=>execute(back)}>Back to shipping</button>
    {/if}
  </header>
  <div class="receipt" role="status">{receipt}</div>
  {#if menu.kind === "split"}
    <div class="turns">
      {#each menu.turns as {order, turn, capacity}}
        <button data-map-order={order.id} title={order.detail} onclick={()=>execute(order)}>
          <span>Turn {turn} <span aria-hidden="true">→</span></span>
          {#if capacity}
            <small>{tons(capacity.left)} free</small>
            <span class="track" role="meter" aria-label={"Turn "+turn+" cargo booked"}
              aria-valuenow={capacity.max-capacity.left} aria-valuemin="0" aria-valuemax={capacity.max}
              aria-valuetext={tons(capacity.max-capacity.left)+" booked of "+tons(capacity.max)}>
              <i class:filled={capacity.booked>0} style:width={capacity.booked+"%"}></i>
            </span>
          {:else}
            <small>Choose port</small>
          {/if}
        </button>
      {/each}
    </div>
    {#each lanes as row}
      <div class="row" data-lane={row.lane} aria-current={row.lane===inspected?"true":undefined}>
        {@render port(row)}
        <span class="state" class:full={bookedAt(row)}>
          {bookedAt(row) || "From " + row.origin}
        </span>
      </div>
    {/each}
  {:else if menu.kind === "lane"}
    <div class="caption">Available tonnes by stage</div>
    {#each menu.options as {lane, order}}
      <div class="row" data-lane={lane.lane} aria-current={lane.lane===inspected?"true":undefined}>
        {@render port(lane)}
        <button class="choose" data-map-order={order.id} aria-label={order.title+" · "+order.detail}
          title={order.title+" · "+order.detail} onclick={()=>execute(order)}>
          {stageRoom(order.detail)} <span aria-hidden="true">→</span>
        </button>
      </div>
    {/each}
  {:else}
    <div class="row" data-lane={menu.lane.lane} aria-current={menu.lane.lane===inspected?"true":undefined}>
      {@render port(menu.lane)}<span class="state">From {menu.lane.origin}</span>
    </div>
    {#if menu.kind==="stage"}
      <div class="stages">
        {#each menu.options as {order, stage}}
          <button data-map-order={order.id} onclick={()=>execute(order)}>
            Stage {stage}<small>{order.detail?.replace(" available","")}</small>
          </button>
        {/each}
      </div>
    {:else}
      <div class="load">
        <select aria-label="Cargo and weight" bind:value={choice}>
          <option value="">Choose cargo</option>
          {#each menu.options as order}
            <option value={order.id}>{order.title.replace(/^Load /,"")} · {order.detail?.split(" · ").at(-1)}</option>
          {/each}
        </select>
        <button disabled={!selected} data-map-order={selected?.id} onclick={()=>selected&&execute(selected)}>Load</button>
      </div>
    {/if}
  {/if}
</section>

<style>
  .receipt:not(:empty) {color:#86e5cb; font-size:13px; padding:4px 0}
  .shipping {
    position:absolute; top:58px; right:10px; z-index:6;
    color:#f6efdf; background:linear-gradient(125deg,#19394bf7,#0a202df7);
    box-sizing:border-box; width:318px; padding:9px 10px 7px;
    border:1px solid #c4a05a; border-radius:4px; box-shadow:0 4px 14px #07172366;
    font:14px/1.28 Plex,system-ui,sans-serif;
  }
  header,.row,.turns,.stages,.load {display:flex; align-items:center; gap:7px}
  header {color:#f3c878; min-height:24px}
  h2 {margin:0; font:600 13px/1.2 Plex,system-ui,sans-serif; letter-spacing:.035em}
  svg {width:17px; height:17px; fill:none; stroke:currentColor; stroke-width:1.6}
  .turns,.stages,.load {margin:6px 0}
  button,select {color:inherit; background:#284859; font:inherit; border:1px solid #63808a; border-radius:3px; padding:5px 7px; cursor:pointer}
  button:hover:enabled,select:hover {color:#fff4d6; background:#375c6b; border-color:#ebc175}
  button:focus-visible,select:focus-visible {outline:2px solid #ffdc8b; outline-offset:1px}
  button:disabled {opacity:.55; cursor:default}
  .turns button,.stages button {flex:1; text-align:left; color:#ffda8d; font-weight:600}
  .turns button>span:first-child {display:flex; justify-content:space-between}
  small {font:12px/1.3 Plex,system-ui,sans-serif; color:#c5d7db}
  .turns small,.stages small,.off small {display:block; margin-top:2px; text-transform:none; letter-spacing:0; font-size:13px}
  .off small {display:inline; font-size:11px}
  .track {height:4px; display:block; background:#091e28; margin:5px 0 1px}
  .track i {display:block; height:100%; background:#6edfc9}
  .track i.filled {min-width:2px}
  .row {min-height:32px; padding:2px 0; border-top:1px solid #63808a66}
  .row[aria-current] {background:#384f62}
  .number {font-weight:bold; color:#99b7cb; width:13px; text-align:center}
  .port,.back {display:inline-flex; gap:5px; align-items:center; border-color:transparent; color:#ffda8d; background:none; padding:4px 1px}
  .port svg {width:14px; height:14px}
  .back {margin-left:auto; font-size:12px; text-decoration:underline; white-space:nowrap}
  .off {white-space:nowrap}
  .caption,.state {font-size:12px; color:#c5d7db; text-align:right}
  .state,.choose {margin-left:auto; max-width:175px}
  .caption {padding:4px 0}
  .state.full {color:#86e5cb}
  .choose {font-size:13px; font-variant-numeric:tabular-nums}
  .load select {flex:1; min-width:0; background:#102c3c; height:33px}
  .load button {font-weight:bold; padding:7px 12px; background:#f2c16a; color:#132736}
</style>
