<script lang="ts">
  // The side to act's prisoners that may move: those just taken, three
  // hexes free of cost (28.12), and in phase H by marching (28.13). Arm a
  // hex's march, click the path hex by hex on the map, then send; the
  // engine judges the path.
  import { escortPlan, marchable, placeable } from "./prisoners";
  import type { HexId, View } from "./types";

  export interface March {
    from: HexId;
    points: number;
    path: HexId[];
  }

  let {
    view,
    march = null,
    onarm,
    onsend,
    oncancel,
  }: {
    view: View;
    march?: March | null;
    onarm: (m: March) => void;
    onsend: () => void;
    oncancel: () => void;
  } = $props();

  const groups = $derived(marchable(view));
  const fresh = $derived(placeable(view).length > 0);
  let counts: Record<HexId, number> = $state({});
</script>

{#snippet escort(hex: HexId, points: number)}
  {@const plan = fresh ? null : escortPlan(view, hex, points)}
  {#if plan}
    <div class="escort" data-testid="escort-plan" aria-live="polite">
      <strong>{plan.needed} guard{plan.needed === 1 ? "" : "s"} needed · {plan.available} here</strong>
      {#if plan.available < plan.needed}
        <p>Detail {plan.needed - plan.available} more at {hex} or send fewer prisoners.</p>
      {:else if plan.exposed}
        <p class="risk">{plan.exposed} left unguarded at {hex}. Leave a guard at camp. Never abandon prisoners without water (§28.24).</p>
      {:else if plan.remaining}
        <p>{plan.remaining} stay under guard at {hex}.</p>
      {/if}
      {#if view.combined}
        <p>Stores here · {plan.campStores} per stage for prisoners, {plan.guardStores} per turn for guards.</p>
      {/if}
    </div>
  {/if}
{/snippet}

{#if groups.length > 0 || march}
  <section class="panel" data-testid="march-panel">
    <h2>Prisoners · {fresh ? "just taken (28.12)" : "march (28.13)"}</h2>
    {#if march}
      <p>
        Marching {march.points} from {march.from}{#if march.path.length > 0}: {march.path.join(" → ")}{:else}: click the hexes of the path, {fresh ? "three at most, free of cost" : "8 CP as foot infantry"}{/if}.
      </p>
      {@render escort(march.from, march.points)}
      <button type="button" data-testid="march-send" disabled={march.path.length === 0} onclick={onsend}>{fresh ? "Place" : "March"}</button>
      <button type="button" onclick={oncancel}>Cancel</button>
    {:else}
      <ul>
        {#each groups as g (g.hex)}
          <li>
            <label>{g.hex}: <input type="number" min="1" max={g.points} value={counts[g.hex] ?? g.points} oninput={(e) => (counts[g.hex] = Number((e.target as HTMLInputElement).value))} aria-label="Points to march from {g.hex}" /> of {g.points}</label>
            <button type="button" data-testid="march-arm" onclick={() => onarm({ from: g.hex, points: counts[g.hex] ?? g.points, path: [] })}>{fresh ? "Place…" : "March…"}</button>
            {@render escort(g.hex, counts[g.hex] ?? g.points)}
          </li>
        {/each}
      </ul>
    {/if}
  </section>
{/if}

<style>
  .escort {
    border-left: 3px solid #756189;
    margin: 0.4rem 0;
    padding-left: 0.5rem;
  }
  .risk { font-weight: 600; }
  .panel {
    font: 14px/1.35 system-ui, sans-serif;
    color: #1b1b1b;
    padding: 0.5rem 0.6rem;
    margin-bottom: 0.6rem;
    background: #efe8f6;
    border: 1px solid #b7a2cf;
    border-radius: 4px;
  }
  h2 {
    margin: 0 0 0.3rem;
    font-size: 15px;
  }
  p {
    margin: 0 0 0.3rem;
  }
  button {
    font: inherit;
    padding: 0.2rem 0.5rem;
    background: #1f2a33;
    color: #f2efe6;
    border: 1px solid #0f161c;
    border-radius: 4px;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  input {
    width: 3.5rem;
  }
</style>
