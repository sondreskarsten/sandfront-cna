<svelte:options namespace="svg" />

<script lang="ts">
  // The three ports the air distance chart measures a lane from (56.18), with
  // the printed figure of the chosen lane. A dash on the chart stays a dash.
  import { SIZE, centre } from "./geom";
<<<<<<< HEAD
  import type { LaneRow } from "./types";

  let { lane }: { lane: LaneRow } = $props();
=======
  import type { LaneDistances } from "./types";

  let { lane }: { lane: LaneDistances } = $props();
>>>>>>> origin/main
</script>

<g class="lane-marks" data-testid="lane-marks" data-lane={lane.lane}>
  {#each lane.figures as [hex, figure] (hex)}
    {@const [x, y] = centre(hex)}
    <g data-rally={hex} transform="translate({x} {y})">
      <path d="M0 {-SIZE * 0.95}L{SIZE * 0.95} 0L0 {SIZE * 0.95}L{-SIZE * 0.95} 0Z" />
      <text x={SIZE * 1.05} y="3">{figure === null ? "–" : `+${figure}`}</text>
    </g>
  {/each}
</g>

<style>
  .lane-marks { pointer-events: none; }
  .lane-marks path { fill: none; stroke: #7a52d6; stroke-width: 2; }
  .lane-marks text { font: 700 9px sans-serif; fill: #3d2288; stroke: #f1eaff; stroke-width: 2.4; paint-order: stroke; }
</style>
