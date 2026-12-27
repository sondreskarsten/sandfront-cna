<script lang="ts">
  // The side to act's prisoners that may move: those just taken, three
  // hexes free of cost (28.12), and in phase H by marching (28.13). Arm a
  // hex's march, click the path hex by hex on the map, then send; the
  // engine judges the path.
  import { checkPrisonerOrder, escortPlan, marchable, placeable, type PrisonerPreview } from "./prisoners";
  import type { HexId, View } from "./types";

  export interface March {
    from: HexId;
    points: number;
    path: HexId[];
  }

  let {
    view,
    march = null,
    preview,
    onarm,
    onsend,
    oncancel,
  }: {
    view: View;
    march?: March | null;
    preview?: PrisonerPreview;
    onarm: (m: March) => void;
    onsend: () => void;
    oncancel: () => void;
  } = $props();

  const groups = $derived(marchable(view));
  const fresh = $derived(placeable(view).length > 0);
  let counts: Record<HexId, number> = $state({});
  // The path can stay armed while a guard order changes the position.
  // Recheck it against each new view before allowing it to be sent.
  let refusal = $state<string | null>();
  $effect(() => {
    refusal = undefined;
    if (!preview || !view.to_act || !march?.path.length) return;
    return checkPrisonerOrder(preview, view.to_act, { "march-prisoners": march }, r => refusal = r);
  });
</script>

{#snippet escort(hex: HexId, points: number)}
  {@const plan = fresh ? null : escortPlan(view, hex, points)}
  {#if plan}
    <div class="escort" data-testid="escort-plan" aria-live="polite" aria-atomic="true">
      {#if plan.atCamp === null}
        <p class="risk">March needs {plan.needed} guard{plan.needed === 1 ? "" : "s"}. Only {plan.available} here.</p>
        <p>Detail {plan.needed - plan.available} more at {hex}{#if plan.available} or send fewer prisoners{/if}. All {points + plan.remaining} remain until then.</p>
      {:else}
        <div class="division">
          <strong data-testid="escort-march">{points} marching · {plan.needed} guard{plan.needed === 1 ? "" : "s"}</strong>
          <strong data-testid="escort-camp">{plan.remaining} remaining · {plan.atCamp} guard{plan.atCamp === 1 ? "" : "s"}</strong>
        </div>
        {#if plan.exposed}
          <p class="risk">{plan.exposed} left unguarded at {hex}. Detail 1 more guard{plan.available > 1 ? " or march at most " + (plan.available - 1) * 5 : ""}. Keep water available (§28.24).</p>
        {:else if plan.remaining}
          <p>{plan.remaining} stay under guard at {hex}.</p>
        {/if}
      {/if}
      {#if view.combined}
        <p>Stores before the march · {plan.campStores} per stage for prisoners, {plan.guardStores} per turn for guards.</p>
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
      {@const short = !fresh && escortPlan(view, march.from, march.points)?.atCamp === null}
      {#if refusal && !short}
        <p class="risk" data-testid="march-refused" role="status">{refusal}</p>
      {/if}
      <div class="actions">
        <button type="button" data-testid="march-send" disabled={short || refusal !== null} onclick={onsend}>{fresh ? "Place" : "March"}</button>
        <button type="button" onclick={oncancel}>Cancel</button>
      </div>
    {:else}
      <ul>
        {#each groups as g (g.hex)}
          {@const points = counts[g.hex] ?? g.points}
          {@const valid = Number.isInteger(points) && points >= 1 && points <= g.points}
          <li>
            <div class="controls">
              <label>{g.hex} <input type="number" min="1" max={g.points} value={points} oninput={(e) => (counts[g.hex] = Number((e.target as HTMLInputElement).value))} aria-label="Points to march from {g.hex}" /> of {g.points}</label>
              <button type="button" data-testid="march-arm" disabled={!valid || (!fresh && escortPlan(view, g.hex, points)?.atCamp === null)} onclick={() => onarm({ from: g.hex, points, path: [] })}>{fresh ? "Place…" : "March…"}</button>
            </div>
            {#if valid}
              {@render escort(g.hex, points)}
            {:else}
              <p class="risk" role="status">Choose a whole number from 1 to {g.points}.</p>
            {/if}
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
  .division {
    display: grid;
    gap: 2px;
    font-variant-numeric: tabular-nums;
    margin-bottom: 4px;
  }
  .division strong:first-child { color: #493462; }
  .risk { color: #832f16; font-weight: 600; }
  .controls, .actions, label {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .controls { justify-content: space-between; }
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
  /* The desktop manual sets a 32px minimum on its other commands. */
  button, :global(#app .side .sf-manual) .panel button {
    min-height: 44px;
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
    min-height: 44px;
    box-sizing: border-box;
    font: inherit;
  }
</style>
