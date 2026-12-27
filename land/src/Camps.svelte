<svelte:options namespace="svg" />
<script lang="ts">
  import { centre } from "./geom";
  import { COUNTER } from "./counters";
  import { isHex } from "./map";
  import { escortPlan } from "./prisoners";
  import type { View } from "./types";
  let { view, scale }: { view: View; scale:number } = $props();

  // §28.14. Show a camp above five points. As in the map adviser,
  // only the acting captor's own guards and prisoners are highlighted.
  const camps = $derived(
    Object.entries((view.to_act && view.prisoners?.[view.to_act]) || {})
      .filter(([hex, points]) => points > 5 && isHex(hex))
  );
</script>

<g class="camp-markers" pointer-events="none">
  {#each camps as [hex, points] (hex)}
    {@const [x,y] = centre(hex)}
    {@const guard = escortPlan(view, hex, points)!}
    {@const short = guard.needed > guard.available}
    {@const close = scale > 1.25}
    {@const size = Math.min(.95,Math.max(.76,1.95/scale))}
    <!-- Clear the whole face and its shadow, including minimum-size counters. -->
    {@const foot = (COUNTER/2 + .95)*.92*Math.max(1,16/(COUNTER*scale))}
    {@const offset = foot + 1.4 + (short?6:4.6)*size}
    {@const caption = points + " prisoner points at " + hex + ". " +
      guard.available + " guards here, " + guard.needed + " needed to march all."}
    <g role="img" aria-label={caption} data-testid="prisoner-camp" data-hex={hex}
       transform={`translate(${x - (close?4:0)} ${y + offset}) scale(${size})`}>
      <title>{caption}</title>
      <rect x="-5.6" y="-4.6" rx="1.8" width={close?18.5:11.2} height="9.2"
        fill={short?"#843523":"#183b44"} stroke="#f6da9b" stroke-width=".6" />
      <!-- Fence and gate, with a warning when a full march needs guards. -->
      <path d="M-3.3 2.6v-5.2m2.2 5.2v-5.2m2.2 5.2v-5.2m2.2 5.2v-5.2M-4-1.4h8m-8 2.8h8"
        fill="none" stroke="#ffdf9b" stroke-width=".75" stroke-linecap="round"/>
      {#if close}
        <text x="8.4" y="2" fill="#fff4d8" text-anchor="middle"
              font-family="sans-serif" font-weight="bold" font-size={points>99?4:5.2}>{points}</text>
      {/if}
      {#if short}
        <path d="M-7-6h4v5h-4z" fill="#ffe3a3" />
        <path d="M-5-5.5v2.4m0 .65v.85" stroke-width=".95" stroke="#802100" />
      {/if}
    </g>
  {/each}
</g>
