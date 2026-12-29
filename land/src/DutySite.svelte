<svelte:options namespace="svg" />
<script lang="ts">
  import { polygonPoints } from "./geom";
  import { isHex } from "./map";
  import type { Duty } from "./role-journal";

  let { hex, duty }: { hex: string; duty: Duty } = $props();
</script>

{#if isHex(hex)}
  {@const points = polygonPoints(hex)}
  <g data-testid="duty-site" data-location={hex} data-duty={duty}
    pointer-events="none" aria-hidden="true" fill="none" stroke-linejoin="round">
    <polygon {points} stroke="#083f46" stroke-width="5" vector-effect="non-scaling-stroke"/>
    <polygon {points} stroke="#ffdf79" stroke-width="2.5" vector-effect="non-scaling-stroke"/>
  </g>
{/if}

<style>
  /* The projected ink layer takes over only when the 3D scene is visible. */
  :global(.sf3-active) g > polygon { stroke: none; }
</style>
