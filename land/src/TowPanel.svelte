<script lang="ts">
  // Phase K (21.6x): the phasing side's broken-down vehicles and destroyed
  // tanks that may be towed toward a repair facility, and its tank delivery
  // or recovery squadrons (22.6, 22.7), which move, tow and take repaired
  // tanks in reserve. Arm one, click the path hex by hex on the map, then
  // send; the engine judges the path.
  import type { HexId, PieceId, View } from "./types";
  import { label } from "./counters";

  let {
    view,
    tow = null,
    onarm,
    onsend,
    oncancel,
  }: {
    view: View;
    tow?: Tow | null;
    onarm: (t: Tow) => void;
    onsend: () => void;
    oncancel: () => void;
  } = $props();

  const groups = $derived(towable(view));
  const squads = $derived(squadrons(view));
  const taken = $derived(view.clock?.phase !== "repair");
  let counts: Record<string, number> = $state({});
  const key = (g: Group) => `${g.hex} ${g.weapon} ${g.destroyed}`;
  const count = (g: Group) => counts[key(g)] ?? g.points;
  const inHex = (hex: HexId) => squads.filter((q) => q.hex === hex);
  /** Repaired points waiting in a squadron's hex, three at most in reserve (22.64). */
  const waiting = (hex: HexId): [string, number][] =>
    Object.entries((view.to_act && view.repaired?.[view.to_act]?.[hex]) || {}).map(([weapon, n]) => [weapon, Math.min(3, n)]);
</script>

<script lang="ts" module>
  export interface Tow {
    hex: HexId;
    weapon: string;
    points: number;
    path: HexId[];
    destroyed?: boolean;
    /** The tank squadron that moves, with these points or none. */
    squadron?: PieceId;
    /** Repaired points it takes in reserve. */
    reserve?: [string, number][];
  }

  export interface Group {
    hex: HexId;
    weapon: string;
    points: number;
    destroyed: boolean;
  }

  /** The side to act's vehicles just captured, which it may place up to three hexes away (21.55), or in phase K its broken-down and destroyed points by hex and weapon not yet towed. */
  export function towable(view: View): Group[] {
    const side = view.to_act;
    if (!side) return [];
    const taken = (held: View["fresh_wrecks"], destroyed: boolean) =>
      Object.entries(held?.[side] ?? {}).flatMap(([hex, kinds]) => Object.entries(kinds).map(([weapon, points]) => ({ hex, weapon, points, destroyed })));
    const fresh = [...taken(view.fresh_wrecks, false), ...taken(view.fresh_tanks, true)];
    if (fresh.length > 0 || view.clock?.phase !== "repair") return fresh;
    const free = new Map<string, Group>();
    for (const destroyed of [false, true]) {
      for (const [hex, wrecks] of Object.entries((destroyed ? view.destroyed_tanks : view.broken_down) ?? {})) {
        for (const w of wrecks) {
          const points = w.points - (w.towed ?? 0);
          if (w.side !== side || points <= 0) continue;
          const at = `${hex} ${w.weapon} ${destroyed}`;
          const g = free.get(at) ?? { hex, weapon: w.weapon, points: 0, destroyed };
          g.points += points;
          free.set(at, g);
        }
      }
    }
    return [...free.values()];
  }

  /** The side to act's tank squadrons on the map in phase K. */
  export function squadrons(view: View): { id: PieceId; hex: HexId }[] {
    if (!view.to_act || view.clock?.phase !== "repair") return [];
    return Object.entries(view.pieces).flatMap(([id, p]) =>
      p.kind === "workshop" && p.side === view.to_act && typeof p.location === "object" && "hex" in p.location ? [{ id, hex: p.location.hex }] : [],
    );
  }
</script>

{#if groups.length > 0 || squads.length > 0 || tow}
  <section class="panel" data-testid="tow-panel">
    <h2>Broken down · {taken ? "just captured (21.55, 14.53)" : "tow (21.6x)"}</h2>
    {#if tow}
      <p>
        {tow.squadron ? label(view.pieces[tow.squadron]).short : "Towing"}{#if tow.points > 0}&nbsp;{tow.squadron ? "with " : ""}{tow.points} {tow.destroyed ? "destroyed " : ""}{tow.weapon}{/if} from {tow.hex}{#if tow.path.length > 0}: {tow.path.join(" → ")}{:else if taken}: click the hexes of the path, three at most, free of cost{:else}: click the hexes of the path, {tow.squadron ? (tow.points > 0 ? 20 : 25) : 10} CP as a medium truck{#if tow.points > 0}, ending nearer a repair facility{/if}{/if}.
      </p>
      <button type="button" data-testid="tow-send" disabled={tow.path.length === 0} onclick={onsend}>{tow.points > 0 ? "Tow" : "Move"}</button>
      <button type="button" onclick={oncancel}>Cancel</button>
    {:else}
      <ul>
        {#each squads as q (q.id)}
          <li>
            {label(view.pieces[q.id]).short} at {q.hex}
            <button type="button" data-testid="squadron-arm" data-piece={q.id} onclick={() => onarm({ hex: q.hex, weapon: "", points: 0, path: [], squadron: q.id })}>Move…</button>
            {#each waiting(q.hex) as [weapon, points] (weapon)}
              <button type="button" data-testid="squadron-reserve" data-piece={q.id} onclick={() => onarm({ hex: q.hex, weapon: "", points: 0, path: [], squadron: q.id, reserve: [[weapon, points]] })}>Move with {points} {weapon} in reserve…</button>
            {/each}
          </li>
        {/each}
        {#each groups as g (key(g))}
          <li>
            <label>{g.hex}, {g.destroyed ? "destroyed " : ""}{g.weapon}: <input type="number" min="1" max={g.points} value={count(g)} oninput={(e) => (counts[key(g)] = Number((e.target as HTMLInputElement).value))} aria-label="Points of {g.destroyed ? 'destroyed ' : ''}{g.weapon} to tow from {g.hex}" /> of {g.points}</label>
            <button type="button" data-testid="tow-arm" data-hex={g.hex} data-weapon={g.weapon} onclick={() => onarm({ hex: g.hex, weapon: g.weapon, points: count(g), path: [], destroyed: g.destroyed })}>Tow…</button>
            {#each inHex(g.hex) as q (q.id)}
              <button type="button" data-testid="squadron-tow" data-piece={q.id} onclick={() => onarm({ hex: g.hex, weapon: g.weapon, points: Math.min(3, count(g)), path: [], destroyed: g.destroyed, squadron: q.id })}>Tow with {label(view.pieces[q.id]).short}…</button>
            {/each}
          </li>
        {/each}
      </ul>
    {/if}
  </section>
{/if}

<style>
  .panel {
    font: 14px/1.35 system-ui, sans-serif;
    color: #1b1b1b;
    padding: 0.5rem 0.6rem;
    margin-bottom: 0.6rem;
    background: #f3ece2;
    border: 1px solid #c7ad8a;
    border-radius: 4px;
  }
  h2 {
    margin: 0 0 0.3rem;
    font-size: 15px;
  }
  p {
    margin: 0 0 0.3rem;
  }
  button {
    font: inherit;
    padding: 0.2rem 0.5rem;
    background: #1f2a33;
    color: #f2efe6;
    border: 1px solid #0f161c;
    border-radius: 4px;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  input {
    width: 3.5rem;
  }
</style>
