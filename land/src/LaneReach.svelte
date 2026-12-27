<script lang="ts">
  // How far the aircraft of the side to act fly to a convoy lane (56.18): from
  // the base to a port, then the figure the chart prints from there.
  import { hexInfo, isHex } from "./map";
<<<<<<< HEAD
  import type { HexId, LaneBase, LaneRow } from "./types";

  let { lanes, hex, lane = $bindable() }: { lanes: LaneRow[]; hex: HexId | null; lane: number | null } = $props();
=======
  import type { HexId, LaneBase, LaneDistances } from "./types";

  let { lanes, hex, lane = $bindable() }: { lanes: LaneDistances[]; hex: HexId | null; lane: number | null } = $props();
>>>>>>> origin/main
  const chosen = $derived(lanes.find((r) => r.lane === lane));
  const bases = $derived(chosen?.reach.some((b) => b.base === hex) ? chosen.reach.filter((b) => b.base === hex) : (chosen?.reach ?? []));
  const named = (id: string) => (isHex(id) ? hexInfo(id).place ?? id : id);
  const way = (b: LaneBase) => (b.rally ? `${b.hexes} to ${named(b.rally)} + ${b.figure} = ${b.distance}` : `${b.distance}`);
  const missions = (b: LaneBase) =>
    ([["search", b.search], ["strike", b.strike], ["fighters", b.fighters]] as const)
      .filter(([, range]) => range > 0)
      .map(([name, range]) => `${name} ${range}${range >= b.distance ? "" : ", out of range"}`);
</script>

<section class="sf-dispatch lane-reach" data-testid="lane-reach">
  <div class="sf-status"><div class="sf-status-title"><small>Air distance to the convoy lanes</small></div></div>
  <div class="picks">
    {#each lanes as r (r.lane)}
      <button data-lane={r.lane} aria-pressed={r.lane === lane} title="{r.origin} to {r.port}" onclick={() => (lane = lane === r.lane ? null : r.lane)}>{r.lane} · {r.port}</button>
    {/each}
  </div>
  {#if chosen}
<<<<<<< HEAD
=======
    {#if chosen.guns}<p>Your convoy has {chosen.guns} AA points.</p>{/if}
>>>>>>> origin/main
    <ul>
      {#each bases as b (b.base)}
        <li data-base={b.base}>
          <b>{named(b.base)}</b> <span>{way(b)} hexes</span>
          <small>Range: {missions(b).join(" · ")}</small>
        </li>
      {:else}
        <li>No aircraft of yours can fly to this lane.</li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .picks { display: flex; flex-wrap: wrap; gap: 4px; }
  .picks button { padding: 3px 8px; border: 1px solid #8d7bbf; }
  .picks button[aria-pressed="true"] { outline: 2px solid #c8b4ff; }
  ul { margin: 6px 0 0; padding: 0; list-style: none; }
  li { padding: 3px 0; border-top: 1px solid #c8b4ff33; }
  small { display: block; }
</style>
