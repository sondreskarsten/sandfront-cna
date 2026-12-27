<svelte:options namespace="svg" />

<script lang="ts">
  // Ports of the side to act below their printed efficiency (55.1).
  import { SIZE, centre } from "./geom";
  import { isHex } from "./map";
  import type { Harbour } from "./types";

  let { harbours = [] }: { harbours?: Harbour[] } = $props();
</script>

<g class="harbours" data-testid="harbours">
  {#each harbours.filter((p) => isHex(p.hex)) as p (p.hex)}
    {@const [x, y] = centre(p.hex)}
    <g data-harbour={p.hex} transform="translate({x - SIZE * 0.62} {y + SIZE * 1.02})">
      <rect x="-13" y="-4.5" width="26" height="9" rx="2.5" />
      <text y="2.1">⚓ {p.level}/{p.max}{p.mined ? " M" : ""}{p.blocked ? " B" : ""}</text>
    </g>
  {/each}
</g>

<style>
  .harbours { pointer-events: none; }
  .harbours rect { fill: #7a2e1f; stroke: #fff2d1; stroke-width: 0.7; }
  .harbours text { font: 700 5.8px sans-serif; text-anchor: middle; fill: #fff7e0; }
</style>
