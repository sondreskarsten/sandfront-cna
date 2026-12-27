<svelte:options namespace="svg" />

<script lang="ts">
  // Fortifications the units built or changed (25.1) and minefields (26.1).
  // A dummy the viewer knows of is open, another one looks like a real field.
  import { SIZE, centre, corners } from "./geom";
  import type { HexId, Side } from "./types";

  let { forts = {}, mines = {} }: {
    forts?: Record<HexId, number>;
    mines?: Record<HexId, { side: Side; real?: boolean }>;
  } = $props();
  const ring = (h: HexId) => corners(centre(h), SIZE * 0.86).map((p) => p.map((n) => n.toFixed(2)).join(",")).join(" ");
</script>

<g class="works" data-testid="works">
  {#each Object.entries(forts).filter(([, level]) => level > 0) as [h, level] (h)}
    {@const [x, y] = centre(h)}
    <g data-fort={h} data-level={level}>
      <polygon class="fort" points={ring(h)} />
      <text class="level" {x} y={y - SIZE * 0.62}>{level}</text>
    </g>
  {/each}
  {#each Object.entries(mines) as [h, m] (h)}
    {@const [x, y] = centre(h)}
    <g class="mines side-{m.side}" class:dummy={m.real === false} data-mines={h}>
      {#each [-1, 0, 1] as i (i)}
        <circle cx={x + i * SIZE * 0.24} cy={y + SIZE * 0.72} r={SIZE * 0.085} />
      {/each}
    </g>
  {/each}
</g>

<style>
  .works { pointer-events: none; }
  .fort { fill: none; stroke: #5b4327; stroke-width: 1.8; stroke-dasharray: 2.6 1.4; }
  .level { font: 700 5.5px sans-serif; text-anchor: middle; fill: #5b4327; stroke: #f3e3c2; stroke-width: 1.4; paint-order: stroke; }
  .mines circle { stroke: #fff2d1; stroke-width: 0.5; }
  .side-axis circle { fill: #7a2e1f; }
  .side-cw circle { fill: #1f3a5f; }
  .dummy.side-axis circle { fill: none; stroke: #7a2e1f; stroke-width: 0.9; }
  .dummy.side-cw circle { fill: none; stroke: #1f3a5f; stroke-width: 0.9; }
</style>
