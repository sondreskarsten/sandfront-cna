<script lang="ts">
  // One ordinary step from the acting commander's own reach calculation.
  // Neither mounted movement nor the fuel exemption is inferred from a name.
  import { cpLabel } from "./moves";
  import { hexInfo } from "./map";
  import type { Order, Piece, Reach } from "./types";
  let { piece, reaches, issue }: {
    piece: Piece;
    reaches: Reach[];
    issue: (order: Order) => void;
  } = $props();
  const steps = $derived(reaches.filter(r =>
    r.path.length === 1 && r.short === 0 && r.dp === 0 && r.fuel === 0
  ));
  const title = $derived(piece.mount === "camel" ? "Camel reconnaissance" :
    piece.mount === "motorcycle-recce" ? "Motorcycle reconnaissance" : "Motorcycle infantry");
</script>

{#if steps.length}
  <details data-testid="mounted-moves">
    <summary>{title} · {steps.length} adjacent {steps.length === 1 ? "hex" : "hexes"}</summary>
    <p>{piece.name} · {piece.mount === "camel"
      ? "Travels without fuel. Longer routes can still cost cohesion."
      : "Cannot enter desert, even on a track."}</p>
    <p>Move one hex now without spending fuel or gaining disorganisation points.</p>
    <div>
      {#each steps as step (step.hex)}
        {@const place = hexInfo(step.hex).place}
        <button type="button" data-step={step.hex}
          onclick={() => issue({ move: { pieces: [piece.id], path: step.path, assault: false } })}>
          {#if place}<span>{place}</span>{/if}
          {step.hex} · {cpLabel(step.cp)} CP{step.ends_in_zoc ? " · enemy zone" : ""}{step.may_be_interrupted ? " · reaction possible" : ""}
        </button>
      {/each}
    </div>
  </details>
{/if}

<style>
  details { margin: .45rem 0; border-inline-start: 3px solid #35857d; padding-inline-start: .6rem; }
  summary { cursor: pointer; font-weight: 600; }
  p { margin: .35rem 0; }
  span { display: block; overflow-wrap: anywhere; }
  div { display: grid; grid-template-columns: repeat(auto-fit, minmax(8rem, 1fr)); gap: .35rem; }
  details button[data-step] {
    font: inherit;
    font-weight: 600;
    padding: .45rem;
    min-height: 44px;
    border: 1px solid #397569;
    border-radius: .3rem;
    color: #134a40;
    background: #f8fffc;
  }
  details button[data-step]:is(:hover, :focus-visible) { color: white; background: #185c51; }
</style>
