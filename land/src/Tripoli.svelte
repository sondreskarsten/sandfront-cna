<script lang="ts">
  import type { Order, PreviewResult, Side, View } from "./types";

  let {view, send, preview, busy}: {
    view: View;
    send: (order: Order) => Promise<boolean>;
    preview: (side: Side, order: Order) => Promise<PreviewResult>;
    busy: boolean;
  } = $props();
  let quantities = $state<Record<string, number>>({});
  let available = $state<Record<string, boolean>>({});
  $effect(() => {
    quantities = {};
    available = {};
    let live = true;
    for (const {weapon} of view.tripoli_repairs ?? []) {
      preview("axis", {"repair-tripoli": {weapon}}).then(result => {
        if (live) available[weapon] = !("illegal" in result);
      }, () => { if (live) available[weapon] = false; });
    }
    return () => { live = false; };
  });
</script>

<section data-testid="tripoli" aria-label="Tripoli workshop">
  <header><b>Tripoli workshop</b><span>Axis · §22.31</span></header>
  {#each view.tripoli_tows ?? [] as t}
    {@const key = t.weapon + "/" + t.stage}
    {@const n = quantities[key] ?? t.points}
    <div class="job">
      <strong>{t.weapon} · {t.points} ready to tow</strong>
      <div class="road">A2802 <progress value={t.stage} max="6" aria-label="Stages to Tripoli"></progress> Tripoli</div>
      {#if !t.stage}<p>Six repair phases to Tripoli. Recovered tanks stay in the off-map reserve.</p>{/if}
      <div class="action">
        <label>Points <input type="number" min="1" max={t.points} step="1" value={n}
          oninput={e => quantities[key] = e.currentTarget.valueAsNumber}/></label>
        <button type="button" data-order="tow-tripoli" disabled={busy || !Number.isInteger(n) || n < 1 || n > t.points}
          onclick={() => send({"tow-tripoli": {...t, points:n}})}>Tow · stage {t.stage+1} of 6 →</button>
      </div>
    </div>
  {/each}
  {#each view.tripoli_repairs ?? [] as r}
    <div class="job">
      <strong>{r.weapon} · {r.points} at the workshop</strong>
      <p>Requires {r.points} fuel and {r.points} stores for one repair attempt.</p>
      {#if available[r.weapon] === false}
        <p>Repair unavailable. Check Tripoli’s supply depot.</p>
      {:else}
        <button type="button" data-order="repair-tripoli" disabled={busy || !available[r.weapon]}
          onclick={() => send({"repair-tripoli": {weapon:r.weapon}})}>Repair at Tripoli</button>
      {/if}
    </div>
  {/each}
  {#each view.tripoli?.lots ?? [] as lot}
    {#if lot.towed}
      <p>{lot.towed} {lot.weapon} · {lot.stage < 6 ? `Stage ${lot.stage} of 6 · Under tow` : "Arrived · Repair next stage"}</p>
    {/if}
    {#if lot.stage === 6 && lot.points > lot.towed && view.tripoli?.rolled.includes(lot.weapon)}
      <p>{lot.points - lot.towed} {lot.weapon} · Awaiting next repair phase</p>
    {/if}
  {/each}
  {#each Object.entries(view.tripoli?.repaired ?? {}) as [weapon, n]}
    <p class="reserve">{n} {weapon} · Tripoli reserve</p>
  {/each}
</section>

<style>
  section{color:#292b24;background:#fff6dc;border:1px solid #c4a666;border-radius:5px;padding:11px 12px;font-size:14px;line-height:1.32}
  header,.road,.action{display:flex;gap:10px;justify-content:space-between;align-items:center}
  b{font:600 20px var(--heading)}
  header span{font-size:13px;color:#755526}
  .road{margin-top:6px;font-size:13px}
  progress{flex:1;min-width:36px;height:10px;accent-color:#47675c}
  .job{border-top:1px solid #d3bd8d;margin-top:6px;padding-top:8px}
  p{margin:6px 0 0}
  .reserve{font-weight:600;color:#27523e}
  .action{flex-wrap:wrap;margin-top:6px}
  input{width:4.2em;color:inherit;background:#fffdf7;border:1px solid #ae955f;padding:5px}
  button{color:#fff5d8;background:#284438;border:1px solid #152a23;border-radius:4px;padding:7px 11px;margin-top:5px;cursor:pointer;font:600 14px var(--body)}
  button:hover{background:#3f6153}
  button:disabled{opacity:.58;cursor:default}
</style>
