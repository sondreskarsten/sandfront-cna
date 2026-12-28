<script lang="ts">
  import { phaseReason } from "./clock";
  import { label } from "./counters";
  import type { View, Piece, Order, Side, HexId, PreviewResult } from "./types";

  let { view, preview, send, locate, busy }: {
    view: View;
    preview: (side: Side, order: Order) => Promise<PreviewResult>;
    send: (order: Order) => Promise<boolean>;
    locate: (h: HexId, piece: string) => void;
    busy: boolean;
  } = $props();

  function hex(p: Piece | null) {
    return p && typeof p.location === "object" && "hex" in p.location ? p.location.hex : null;
  }
  async function check(v: View, order: Order) {
    if (!v.to_act) return "Wait for your turn.";
    const result = await preview(v.to_act, order);
    if (!("illegal" in result)) return null;
    // The engine gives the exact reason. Replace sheet IDs with the names on the map.
    return phaseReason(result.illegal.reason, v.combined).replace(/unit:[\w:-]+/g,
      id => v.pieces[id] ? label(v.pieces[id]).short : id);
  }
  const changes = $derived(window.LandOrders.formationChanges(view).map(plan => ({
    ...plan, unit: view.pieces[plan.piece], target: plan.to ? view.pieces[plan.to] : null,
    check: plan.next ? check(view, plan.next) : null
  })));
</script>

{#if changes.length}
  <section class="changes" data-testid="formation-changes">
    <header><strong>Transfers this month</strong><small>Optional · §19.24</small></header>
    {#each changes as plan (plan.i)}
      {@const here = hex(plan.unit)}
      {@const there = hex(plan.target)}
      <article data-transfer={plan.piece}>
        <strong>{label(plan.unit).long} → {plan.target ? label(plan.target).long : "Independent"}</strong>
        {#if plan.piece === "unit:de:155-arty-regt-hq" && plan.to === "unit:de:21-pz-div-hq" && view.pieces["unit:de:i-75-arty-bn"]?.location && view.pieces["unit:de:i-75-arty-bn"].location !== "eliminated"}
          <p>Transferring the regiment also changes I/75 to II/155.</p>
        {/if}
        {#if !plan.next}
          <p>Bring both units to the same location before attaching.</p>
        {:else if plan.action === "Detach"}
          <p>Detach from the current HQ before joining the new one.</p>
        {:else if plan.action === "Transfer"}
          <p>Attached. Confirm to change the permanent assignment.</p>
        {/if}
        <div>
          {#if here}<button onclick={() => locate(here, plan.piece)}>{here} ↗</button>{/if}
          {#if there && there !== here}<button onclick={() => locate(there, plan.target!.id)}>HQ · {there} ↗</button>{/if}
          {#if plan.next}
            {@const next = plan.next}
            {#await plan.check then reason}
              {#if reason}
                {#if reason.includes("Maximum Attachment Chart") && changes.some(c => c.to === plan.to && c.action === "Transfer")}
                  <span>HQ at capacity. Confirm the other transfer to free a slot.</span>
                {:else}
                  <span>{reason}</span>
                {/if}
              {:else}
                <button data-step={plan.action} class="sf-ochre" disabled={busy} onclick={async () => {
                  if (await send(next) && here) locate(here, plan.piece);
                }}>{plan.action}{plan.action === "Attach" ? " · 2 CP each" : plan.action === "Detach" ? " · 1 CP each" : ""} →</button>
              {/if}
            {:catch}
              <span>Order preview unavailable. Select the stack to inspect it.</span>
            {/await}
          {/if}
        </div>
      </article>
    {/each}
  </section>
{/if}

<style>
  .changes { background: #102b3c; border: 1px solid #617e89; padding: 10px 12px; color: #fff6e5; font: 14px/1.35 var(--body); }
  header, article div { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  header { color: #ffd489; justify-content: space-between; }
  article { border-top: 1px solid #446172; margin-top: 8px; padding-top: 8px; }
  p { margin: 3px 0; color: #dae8ed; }
  article div { margin-top: 6px; }
  span { color: #ffd489; flex: 1 1 12rem; }
  button { min-height: 32px; padding: 4px 10px; }
  .sf-ochre { margin-left: auto; }
</style>
