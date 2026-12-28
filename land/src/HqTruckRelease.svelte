<script lang="ts">
  import type { ReleaseTrucksOrder } from "./types";
  import { suggestedRelease, type releases } from "./attached-trucks";
  import { withinAllocation } from "./supply-transport";

  let { row, name, onorder }: {
    row: ReturnType<typeof releases>[number];
    name: string;
    onorder: (o: ReleaseTrucksOrder) => void;
  } = $props();
  const plan = $derived(suggestedRelease(row.trucks, row.available));
  let medium = $derived(plan.medium);
  let heavy = $derived(plan.heavy);
  let light = $state(0);
  const choice = $derived({ light, medium, heavy });
  const valid = $derived(withinAllocation(choice, row.trucks));
  const moved = $derived(choice.medium + choice.heavy);
  function release() {
    if (!valid) return;
    onorder({ "release-attached-trucks": {
      piece: row.piece, convoy: row.convoy, trucks: { ...choice },
    } });
  }
</script>

<section class="release" data-testid="hq-release" data-piece={row.piece} data-row={row.convoy}>
  <details open={row.available < 30 && (row.trucks.medium + row.trucks.heavy) > 0}>
    <summary><strong>{name} → Convoy {row.convoy} · {row.hex}</strong>
      {#if row.available} · {row.available} available{/if}
    </summary>
    <div class="allocation">
      <div class="amounts">
        <label>Medium · {row.trucks.medium}
          <input type="number" min="0" max={row.trucks.medium} step="1" bind:value={medium} />
        </label>
        <label>Heavy · {row.trucks.heavy}
          <input type="number" min="0" max={row.trucks.heavy} step="1" bind:value={heavy} />
        </label>
      </div>
      {#if row.trucks.light}
        <details>
          <summary>Light · {row.trucks.light} available · no carrying points</summary>
          <label>Light trucks <input type="number" min="0" max={row.trucks.light} step="1" bind:value={light} /></label>
        </details>
      {/if}
      <span aria-live="polite">
        {#if valid}
          HQ keeps {row.trucks.medium + row.trucks.heavy - moved} transport points.
          Convoy {row.convoy} goes from {row.available} to {row.available + moved}.
        {:else}
          Choose whole amounts within this HQ’s stock.
        {/if}
      </span>
      <button type="button" disabled={!valid} data-order="release-attached-trucks" onclick={release}>
        Release trucks to convoy
      </button>
      <span>Assign these points to a supply unit here during organisation.</span>
    </div>
  </details>
</section>

<style>
  .release {flex:1 0 100%;box-sizing:border-box;background:#122e40;color:#f8f1d9;border:1px solid #a89568;border-radius:4px;padding:10px;display:grid;gap:7px;font:13px/1.35 system-ui,sans-serif}
  strong {color:#ffda92}
  .amounts {display:grid;grid-template-columns:1fr 1fr;gap:8px}
  label {min-width:0}
  input,button {box-sizing:border-box;width:100%;min-width:0;padding:6px;border:1px solid #a89568;border-radius:3px;color:#102437;background:#fffaea}
  button {cursor:pointer;font-weight:600;background:#ffda92}
  button:disabled {opacity:.55;cursor:default}
  .allocation {display:grid;gap:7px;margin-top:7px}
  summary {cursor:pointer}
</style>
