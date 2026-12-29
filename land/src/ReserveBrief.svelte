<script lang="ts">
  import { phaseName, SEGMENT_NAMES, sideName } from "./clock";
  import { label } from "./counters";
  import { replacementName } from "./format";
  import { isHex, WESTERN_EXIT } from "./map";
  import { reserveBrief } from "./reserve-brief";
  import type { Piece, Situation, View } from "./types";

  let { view, report, planning, locate, review, boxes }: {
    view: View; report: Situation | null; planning: boolean;
    locate: (hex: string) => void; review: () => void; boxes: () => void;
  } = $props();

  const brief = $derived(reserveBrief(view, report));
  const decision = $derived(view.support?.title ?? (brief?.setup ? "Deployment" : view.pending ? "Pending decision" :
    view.clock.segment ? SEGMENT_NAMES[view.clock.segment] : phaseName(view.clock.phase, view.combined)));
  const diversion = $derived(view.support?.phase === "arrivals" &&
    view.support.commands.some(c => c.id.startsWith("divert-")));
</script>

{#snippet site(at: string)}
  {#if isHex(at)}
    <button type="button" class="site" aria-label="Centre map on {at}" onclick={() => locate(at)}>{at} ↗</button>
  {:else}
    <span class="place">{at}</span>
  {/if}
{/snippet}

{#snippet roster(name: string, pieces: Piece[])}
  <details>
    <summary>{name}<b>{pieces.length}</b></summary>
    {#each pieces as piece (piece.id)}
      <div class="entry"><span>{label(piece).long}</span>
        {#if piece.toe != null}<small>{piece.toe} TOE</small>{/if}
      </div>
    {/each}
  </details>
{/snippet}

{#if brief}
  <section class="forces" aria-label="Forces and reserves" data-testid="reserve-brief" data-side={brief.side}>
    <header>
      <small>{sideName(brief.side)} · Turn {brief.turn} · Stage {brief.stage}</small>
      <div class="action">
        <strong>{decision}</strong>
        {#if !planning}<button type="button" data-testid="forces-review" onclick={review}>View orders →</button>{/if}
      </div>
      {#if planning}
        <p>Finish or cancel the preview to return to orders.</p>
      {:else if brief.showBoxes}
        <button class="jump" type="button" data-testid="forces-boxes" onclick={boxes}>
          {brief.setup ? "Show placement tray" : "Show off-map counters"} →
        </button>
        {#if !brief.setup}<p>Tick counters together at one place, then choose a destination in orders.</p>{/if}
      {:else if diversion}
        <p>Arrival routes are available in orders.</p>
      {/if}
    </header>

    <div class="body">
      {#if brief.setup}
        <article>
          <h3>Deployment <small>§59</small></h3>
          {#if brief.tray.length}
            {@render roster("To place", brief.tray)}
          {:else}
            <p>No counters left in your tray.</p>
          {/if}
          {#if brief.spares.length}
            <details>
              <summary>Spare capacity <b>§59.66</b></summary>
              <p>Use Assign transport at setup. Each spare point can carry 1 ammo or 3 fuel. These choices share the transport at each hex.</p>
              {#each brief.spares as row}
                <div class="entry"><span>{row.name} · {row.spare} spare</span>{@render site(row.hex)}</div>
              {/each}
            </details>
          {/if}
        </article>
      {/if}

      <article data-testid="forces-arrivals">
        <h3>Arrivals <small>§20.1</small></h3>
        {#if brief.landed.length}
          <details open={brief.landed.length <= 3}>
            <summary>Marked as landed <b>{brief.landed.length}</b></summary>
            {#each brief.landed as row}
              <div class="entry"><span>{row.name}</span>{@render site(row.at)}</div>
            {/each}
          </details>
        {:else}
          <p>No counters currently marked as landed.</p>
        {/if}
        {#if brief.sailing.length}
          <details open={brief.sailing.length <= 2}>
            <summary>Convoy schedule <b>{brief.sailing.length}</b></summary>
            <p>Booked cargo is still due. Depot stock only includes deliveries after arrival.</p>
            {#each brief.sailing as lane}
              <div class="entry"><span>Lane {lane.lane} · {lane.port}<br/>{lane.when}</span>
                {#if lane.hex && isHex(lane.hex)}{@render site(lane.hex)}{/if}
              </div>
            {/each}
          </details>
        {/if}
        {#if brief.received.length}
          <details open>
            <summary>Received this stage <b>{brief.received.length}</b></summary>
            <p>Included in stock. Reload at a depot next stage.</p>
            {#each brief.received as row}
              <div class="entry"><span>{row.detail}</span>{@render site(row.hex)}</div>
            {/each}
          </details>
        {/if}
      </article>

      <article data-testid="forces-replacements">
        <h3>Replacements <small>§20.4 · §22.5</small></h3>
        {#each brief.production ?? [] as line}
          <p class="line">{line}</p>
        {:else}
          <p>No production report for this position.</p>
        {/each}
        {#if brief.repaired.length}
          <details open>
            <summary>Points in the field <b>{brief.repaired.length} lots</b></summary>
            <p>Select the receiving stack on the map during organisation to check Absorb.</p>
            {#each brief.repaired as row}
              <div class="entry"><span>{row.points} {replacementName(row.weapon)}</span>{@render site(row.hex)}</div>
            {/each}
          </details>
        {/if}
        {#if brief.tripoli}
          <details open>
            <summary>Tripoli workshop</summary>
            {#each brief.tripoli.lots as lot}
              <p>{lot.points} {lot.weapon} · {lot.stage === 6 ? "At workshop" : "Tow " + lot.stage + " of 6"}</p>
            {/each}
            {#each Object.entries(brief.tripoli.repaired) as [weapon, n]}
              <p>{n} {weapon} · Repaired off-map</p>
            {/each}
            {#each brief.tripoli.rolled as weapon}
              <p>{weapon} · Repair tried this stage</p>
            {/each}
          </details>
        {/if}
      </article>

      <article data-testid="forces-off-map">
        <h3>Off-map counters <small>§8.8</small></h3>
        {#if brief.transit.length}
          <details open>
            <summary>In transit <b>{brief.transit.length}</b></summary>
            {#each brief.transit as row}
              <p class="line"><strong>{row.name}</strong><br/>{row.route} · {row.done} {row.done === 1 ? "stage" : "stages"} covered</p>
            {/each}
          </details>
        {/if}
        {#each brief.boxes as box (box.box)}
          {#if box.pieces.length}
            {@render roster(box.name, box.pieces)}
          {/if}
        {/each}
        {#if brief.empty.length}
          <p>No counters in {brief.empty.join(", ")}.</p>
        {/if}
        {#if brief.side === "axis"}
          <div class="entry route"><span>Nofilia · map entry</span>{@render site(WESTERN_EXIT)}</div>
          <p>Land route · Tunis (Tunisia), Gabes, Tripoli, Tripolitania and Nofilia. A move takes the whole stage.</p>
        {/if}
      </article>

      <article data-testid="forces-held">
        <h3>Field reserves <small>§18</small></h3>
        {#each brief.reserves as row}
          <div class="entry"><span><b>{row.reserve}</b> · {row.name}</span>{@render site(row.at)}</div>
        {:else}
          <p>No units marked Reserve I or II.</p>
        {/each}
      </article>

      {#if brief.stock}
        <article data-testid="forces-depots">
          <h3>Depot stock <small>All depots</small></h3>
          <div class="stock">
            {#each Object.entries(brief.stock) as [k, n]}
              <span><b>{n.toLocaleString("en-US")}</b> {k}</span>
            {/each}
          </div>
          <p>Excludes cargo on trucks and units.</p>
          {#each brief.offMapDepots ?? [] as row}
            <p class="line"><strong>{row.title}</strong><br/>{row.detail}</p>
          {/each}
          <p class="line"><strong>{brief.trucks?.toLocaleString("en-US")} trucks</strong> across the command</p>
          {#if brief.offMapTransport?.length}
            <details>
              <summary>Off-map transport <b>{brief.offMapTransport.length} groups</b></summary>
              {#each brief.offMapTransport as row}
                <p class="line"><strong>{row.title} · {row.hex}</strong><br/>{row.label} · {row.detail}</p>
              {/each}
            </details>
          {/if}
        </article>
      {/if}
    </div>
  </section>
{/if}

<style>
  .forces {
    display:flex; flex:1; flex-direction:column; min-height:0; color:#112c3d; background:#f6edd9;
    font:15px/1.32 var(--body, system-ui); overflow-wrap:anywhere; font-variant-numeric:tabular-nums;
  }
  header {background:linear-gradient(160deg,#214759,#112c3d); color:#fff5da; padding:10px 13px; border-bottom:3px double #b89654}
  small {font-size:12px; font-weight:600; letter-spacing:.04em; white-space:nowrap}
  header small {color:#ffda8a; text-transform:uppercase; letter-spacing:.08em}
  .action,.entry,h3 {display:flex; align-items:center; justify-content:space-between; gap:8px}
  .action {margin-top:5px}
  .action strong {font-size:16px; line-height:1.17}
  .action strong::first-letter {text-transform:uppercase}
  button {font:600 14px/1.2 var(--body, system-ui); border:1px solid #bf9b54; border-radius:3px; padding:7px; white-space:nowrap; cursor:pointer}
  header button {background:#edc97e; color:#142d39}
  header button:hover,.jump:hover {background:#ffe3a4; color:#112c3d}
  .jump {margin-top:8px; background:transparent; color:#ffe2a1; width:100%}
  header p {color:#e7e8dd; font-size:14px; margin-top:6px}
  .body {flex:1; min-height:0; overflow:auto; overscroll-behavior:contain; scrollbar-color:#ac9263 #ebe1cb}
  article {border-bottom:1px solid #c4ae82; padding:11px 13px}
  article:nth-child(even) {background:#fff8e9}
  h3 {font:600 20px/1.15 var(--sf-serif,var(--heading,serif)); margin:0 0 6px; color:#152f40}
  h3 small {font-family:var(--body, system-ui); color:#77613b; font-weight:500}
  p {margin:0; color:#544c3c}
  .line + .line, details + p, p + .line {margin-top:5px}
  .line {color:#203d47}
  summary {cursor:pointer; font-weight:600; padding:6px 2px; color:#1e4759; border-top:1px solid #dac8a8}
  summary b {float:right; color:#775016}
  summary:hover,.site:hover {background:#f2ddb0}
  summary:focus-visible {outline:2px solid #a25b10}
  .entry {padding:5px 0; border-top:1px dotted #d7c69f}
  .entry small,.place {color:#63553b}
  .site {background:#fff9e9; color:#17475d; padding:5px 7px}
  .route {margin-top:7px; font-weight:600}
  .stock {display:grid; grid-template-columns:1fr 1fr; gap:4px; margin-bottom:6px}
</style>
