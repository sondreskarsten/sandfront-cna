<script lang="ts">
  import type { TransportOrder } from "./types";
  import { receiverLabel, type transportChoices } from "./supply-transport";

  let { row, onorder }: {
    row: ReturnType<typeof transportChoices>[number];
    onorder: (order: TransportOrder) => void;
  } = $props();
  const maximum = $derived(Math.max(row.free, row.held));
  let amount = $derived(row.take || row.held || row.free);
  const valid = $derived(Number.isSafeInteger(amount) && amount > 0);
  const assigning = $derived(valid && amount <= row.free);
  const medium = $derived(assigning ? Math.min(row.trucks.medium, amount) : 0);
  function change(points: number) {
    if (!valid || points > row.free || -points > row.held) return;
    onorder({ "transfer-supply-transport": { piece: row.id, convoy: row.convoy, points } });
  }
</script>

<div class="convoy" data-testid="supply-transport" data-row={row.convoy}>
  <div class="line">
    <strong>Convoy {row.convoy} · {row.hex}</strong>
    <span data-testid="transport-receiver" data-piece={row.id}>{receiverLabel(row.id, row.held, row.need)}</span>
    <span>{row.held >= row.need ? "Transport ready" : (row.need - row.held) + " short"}</span>
  </div>
  <div class="meter" aria-hidden="true">
    <span style:width={Math.min(100, 100 * row.held / row.need) + "%"}></span>
    {#if assigning && row.held < row.need}
      <i style:width={100 * Math.min(amount, row.need - row.held) / row.need + "%"}></i>
    {/if}
  </div>
  {#if row.held >= row.need}
    <div>Move with a combat escort in movement, or independently in the truck convoy phase.</div>
  {/if}
  <div class="line">
    <span>{row.trucks.medium} medium · {row.trucks.heavy} heavy available</span>
    {#if row.trucks.light}<span>{row.trucks.light} light excluded</span>{/if}
  </div>
  <div class="actions">
    <label>Points <input type="number" min="1" max={maximum} step="1" bind:value={amount} /></label>
    {#if row.free}
      <button type="button" data-order="assign-convoy" disabled={!assigning} onclick={() => change(amount)}>Assign</button>
    {/if}
    {#if row.held}
      <button type="button" data-order="return-convoy" disabled={!valid || amount > row.held} onclick={() => change(-amount)}>Return</button>
    {/if}
  </div>
  <div aria-live="polite">
    {#if !valid || amount > maximum}Choose 1 to {maximum} whole points.
    {:else if assigning}Assign {medium} medium and {amount - medium} heavy.
    {/if}
    {#if valid && amount <= row.held}Returns add {amount} medium to this convoy.{/if}
  </div>
</div>

<style>
  .convoy {flex:1 0 100%; box-sizing:border-box; display:grid; gap:7px; background:#122e40; color:#f8f1d9; border:1px solid #a89568; border-radius:4px; padding:10px; font:13px/1.35 system-ui,sans-serif}
  strong {color:#ffda92}
  .line,.actions {display:flex; gap:6px; align-items:center; flex-wrap:wrap}
  .line {justify-content:space-between}
  .meter {height:7px; display:flex; overflow:hidden; border-radius:3px; background:#061924}
  .meter span,.meter i {flex-shrink:0; background:#6ec6b5}
  .meter i {background:repeating-linear-gradient(-45deg,#efb94e 0 4px,#a47938 4px 8px)}
  input,button {padding:6px; border-radius:3px; border:1px solid #a89568; color:#102437; background:#fffaea}
  input {width:4rem}
  button {background:#ffda92; cursor:pointer; font-weight:600}
  button:disabled {opacity:.55; cursor:default}
</style>
