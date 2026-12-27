<script lang="ts">
  // The convoy lanes (56.1): a lane is a number and two ports, not a place on
  // the map, so it is a row docked on the board and never a mark at sea.
  import type { LaneRow } from "./types";
  let { lanes, docked=false, inspected }: { lanes: LaneRow[]; docked?: boolean; inspected?: number } = $props();
  const words = (r: LaneRow) => [
    ...(r.sailing ?? []).map((s) => `sailing, stage ${s}`),
    ...(r.planned ?? []).map((p) => `planned for game-turn ${p.turn}, stage ${p.stage}`),
    r.searched === "located" ? "located by the enemy" : r.searched === "searched" ? "searched by the enemy" : r.searched === "missed" ? "searched, nothing found" : r.searched === "empty" ? "searched, no convoy" : r.searched ? `convoy located, ${r.searched}` : "",
    r.cover ? `${r.cover} aircraft assigned` : "",
    r.attacked ? "attacked" : "",
  ].filter(Boolean);
</script>

<section class="lanes" class:docked data-testid="lane-strip" aria-label="Convoy lanes">
  <h2>Convoy lanes</h2>
  <ul>
    {#each lanes as r (r.lane)}
      {@const state = words(r)}
      <li data-lane={r.lane} class:quiet={!state.length && r.lane!==inspected} aria-current={r.lane===inspected ? "true" : undefined}>
        <b>{r.lane}</b>
        <span class="ends">{r.origin} to {r.port}</span>
        <span class="state">{state.length ? state.join(" · ") : r.planned ? "no convoy" : "not searched"}</span>
      </li>
    {/each}
  </ul>
</section>

<style>
  .lanes {
    position: absolute; right: 10px; top: 58px; z-index: 6; max-width: min(430px, calc(100% - 20px));
    padding: 6px 9px 7px; border: 1px solid #c8b4ff; border-radius: 0; background: #2b2147ee; color: #f1eaff;
    font: 12px/1.35 Plex, system-ui, sans-serif; pointer-events: none;
  }
  .lanes.docked {
    position: static; max-width: none; margin: 8px 0;
    background: #24283f; border-color: #8d91bf; pointer-events: auto;
  }
  .docked li { grid-template-columns: 1.4em minmax(0, 1fr) minmax(0, 1.3fr); }
  .docked li.quiet { opacity: .78; }
  h2 { margin: 0 0 3px; font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: #c8b4ff; }
  ul { margin: 0; padding: 0; list-style: none; }
  li { display: grid; grid-template-columns: 1.4em minmax(9em, auto) 1fr; gap: 6px; padding: 2px 0; border-top: 1px solid #c8b4ff33; }
  li.quiet { opacity: .6; }
  .state { color: #e4d9ff; }
  li[aria-current] { background:#e4d9ff; color:#211b32; font-weight:bold; }
  li[aria-current] .state { color:inherit; }
</style>
