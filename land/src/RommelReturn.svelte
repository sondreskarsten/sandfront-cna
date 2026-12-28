<script lang="ts">
  import { label } from "./counters";
  import type { HexId, Piece, PieceId, View } from "./types";

  let { view, hex, ticked, onorder }: {
    view: View;
    hex: HexId | null;
    ticked: PieceId[];
    onorder: (order: { "rommel-returns-to": { piece: PieceId } }) => void;
  } = $props();

  function at(p?: Piece): HexId | null {
    const location = p?.location;
    return typeof location === "object" && "hex" in location ? location.hex : null;
  }
  const departure = $derived(at(Object.values(view.pieces).find(p => p.kind === "commander")));
  const destination = $derived(view.rommel_return_hex ?? departure);
  // Everyone eligible in the same stack names the same fixed destination.
  const here = $derived((view.rommel_return_options ?? []).filter(id => hex && at(view.pieces[id]) === hex));
  const choice = $derived(ticked.find(id => here.includes(id)) ?? here[0]);
</script>

<section class="return" data-testid="rommel-orders" aria-label="Rommel’s return">
  <strong>Rommel is in Germany</strong>
  <span aria-live="polite">Returns next turn to <b>{destination}</b>.</span>
  {#if hex && choice && hex !== destination}
    <button type="button" data-order="rommel-returns-to" data-hex={hex}
      onclick={() => onorder({ "rommel-returns-to": { piece: choice } })}>
      Return to {hex} · {label(view.pieces[choice]).long}
    </button>
    <span class="note">The destination stays here if the unit moves.</span>
  {:else}
    <span class="note">Select another Axis stack on the map to change his destination.</span>
  {/if}
</section>

<style>
  .return {
    flex: 1 0 100%;
    display: grid;
    gap: 0.25rem;
    padding: 0.65rem 0.8rem;
    box-sizing: border-box;
    border-left: 3px solid #e3b260;
    background: #162f3e;
    color: #f5efdc;
    font: 15px/1.35 var(--body, system-ui);
    overflow-wrap: anywhere;
  }
  strong, b { color: #ffdc97; }
  .note { color: #d2dfe2; font-size: 0.9em; }
  button {
    color: #372811;
    background: #f7c36a;
    border: 1px solid #ffc75e;
    border-radius: 3px;
    padding: 0.35rem 0.55rem;
    font-size: 0.95em;
    text-align: left;
    cursor: pointer;
  }
  button:hover, button:focus-visible { background: #ffe3a5; }
</style>
