<script lang="ts">
  // How far the aircraft of the side to act fly to a convoy lane (56.18): from
  // the base to a port, then the figure the chart prints from there.
  import { hexInfo, isHex } from "./map";
  import type { HexId, LaneBase, LaneDistances } from "./types";

  let { lanes, hex, lane = $bindable() }: { lanes: LaneDistances[]; hex: HexId | null; lane: number | null } = $props();
  const chosen = $derived(lanes.find((r) => r.lane === lane));
  const focused = $derived(chosen?.reach.find((b) => b.base === hex));
  const reaches = (b: LaneBase) => Math.max(b.search, b.strike, b.fighters) >= b.distance && Math.max(b.search, b.strike, b.fighters) > 0;
  // Keep the original order within each group and leave the native rows intact.
  const bases = $derived(focused ? [focused] : [...(chosen?.reach ?? [])].sort((a,b) => Number(reaches(b)) - Number(reaches(a))));
  const named = (id: string) => (isHex(id) ? hexInfo(id).place ?? id : id);
  const way = (b: LaneBase) => (b.rally ? `${b.hexes} to ${named(b.rally)} + ${b.figure} = ${b.distance}` : `${b.distance}`);
  const missions = (b: LaneBase) =>
    ([["Search", b.search], ["Strike", b.strike], ["Fighters", b.fighters]] as const)
      .filter(([, range]) => range > 0);
</script>

<section class="sf-dispatch lane-reach" data-testid="lane-reach">
  <div class="sf-status"><div class="sf-status-title"><small>Air distance to the convoy lanes</small></div></div>
  <div class="picks">
    {#each lanes as r (r.lane)}
      {@const count=r.reach.filter(reaches).length}
      <button data-lane={r.lane} aria-pressed={r.lane === lane} title="{r.origin} to {r.port}" onclick={() => (lane = lane === r.lane ? null : r.lane)}>
        {r.lane} · {r.port}
        <span>{count} {count===1?'base':'bases'} in range</span>
      </button>
    {/each}
  </div>
  {#if chosen}
    {#if chosen.guns}<p>Your convoy has {chosen.guns} AA points.</p>{/if}
    {#key chosen.lane}
    <ul>
      {#each bases as b (b.base)}
        {@const ranges=missions(b)}
        <li data-base={b.base} class:within={reaches(b)}>
          <details>
            <summary>
              <b>{named(b.base)}</b> · {b.distance} hexes
              <span>{ranges.filter(([,r])=>r>=b.distance).map(([name])=>name).join(" · ") || 'Out of range'}</span>
            </summary>
            <div class="calculation">
              {way(b)} hexes
              {#each ranges as [name,range]}
                <div>{name} {range}{range >= b.distance ? "" : ", out of range"}</div>
              {/each}
            </div>
          </details>
        </li>
      {:else}
        <li>No aircraft of yours can fly to this lane.</li>
      {/each}
    </ul>
    {/key}
  {/if}
</section>

<style>
  .picks { display: flex; flex-wrap: wrap; gap: 4px; }
  .picks button { flex: 1 0 96px; padding: 6px 4px; border: 1px solid #8d7bbf; }
  .picks span { display:block; font-size:14px; font-weight:400; }
  .picks button[aria-pressed="true"] { color:#211b32; background:#e4d9ff; border-color:#c8b4ff; }
  ul { margin: 6px 0 0; padding: 0; list-style: none; }
  li { border-top: 1px solid #c8b4ff33; }
  summary { cursor: pointer; padding: 9px 6px; line-height:1.35; }
  summary span { float:right; margin-left:6px; }
  summary::after { content:""; display:block; clear:both; }
  .within { background:#d9efe7; color:#143630; border-left:4px solid #388277; }
  .within summary span { font-weight:bold; }
  summary:hover { text-decoration:underline; }
  .calculation { padding:0 10px 8px 22px; font-size:15px; line-height:1.35; }
</style>
