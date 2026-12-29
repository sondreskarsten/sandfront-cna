<script lang="ts">
  import { tick } from "svelte";
  import { label } from "./counters";
  import type { Engine } from "./engine";
  import type { HexId, Illegal, PieceId, View } from "./types";
  import { dryMarch, fieldNavigator, formationObstacle, localMarch } from "./mobile-formations";

  let { view, engine, staffSupport, selected, refusal = null, routesAvailable = true, locate, onready }: {
    view: View; engine: Engine; staffSupport: boolean; selected: PieceId[]; refusal?: Illegal | null; routesAvailable?: boolean;
    locate: (hex: HexId, id: PieceId) => Promise<void>;
    onready: (hex: HexId, id: PieceId) => void;
  } = $props();
  // A shortage is actionable even if this group can still march on foot.
  // Only the engine preview below can name a unit that blocks the move.
  const shortOfWater = $derived(view.combined && selected.some(id =>
    view.pieces[id]?.side === view.to_act && (view.field?.units[id]?.dry ?? 0) > 0));
  const reason = $derived(formationObstacle(view, selected, refusal));
  type Dry = NonNullable<Awaited<ReturnType<typeof dryMarch>>>;
  type Lead = NonNullable<Awaited<ReturnType<typeof localMarch>>>;
  let found = $state.raw<{position: View; ids: PieceId[]; lead: Lead; dry?: Dry} | null>(null);
  const here = $derived(found?.position === view && found.ids === selected ? found : null);
  const obstacle = $derived(reason ?? (!routesAvailable && !refusal ? here?.dry : null));
  const local = $derived(here?.lead);
  let jump: HTMLButtonElement | undefined = $state();
  $effect(() => {
    found = null;
    const e = engine, position = view, ids = selected, blocked = refusal, routes = routesAvailable;
    if (blocked ? !reason : routes || !position.combined || ids.length < 2) return;
    let current = true;
    const timer = setTimeout(async () => {
      try {
        if (blocked) {
          const lead = await localMarch(e, position, ids, blocked, () => current);
          if (current && lead) found = {position, ids, lead};
        } else {
          const dry = await dryMarch(e, position, ids, routes, () => current);
          if (current && dry) found = {position, ids, lead:dry.choices[0], dry};
        }
      } catch {
        // A missing or stale answer leaves the reason and global navigation.
      }
    }, 60);
    return () => { current = false; clearTimeout(timer); };
  });
  async function chooseLocal(event: MouseEvent) {
    if (!obstacle || !local || !obstacle.choices.some(p => p.id === local?.id) ||
        document.querySelector("dialog[open],.sf3-planning")) return;
    const v = view, {hex,id} = local;
    await locate(hex,id);
    await tick();
    // The local button disappears once the new selection has routes.
    if (!event.detail && view === v && selected[0] === id && document.activeElement === document.body)
      jump?.focus({preventScroll:true});
  }

  const find = $derived(fieldNavigator(engine, view));
  let next = $state.raw<Awaited<ReturnType<ReturnType<typeof fieldNavigator>>>>(null);
  let searching = $state(false);
  $effect(() => {
    const search = find, ids = [...selected];
    let current = true;
    next = null;
    searching = true;
    // Yield to the map before asking the local engine for route previews.
    const timer = setTimeout(async () => {
      try {
        const result = await search(ids, () => current);
        if (current) {
          next = result;
          if (result) onready(result.hex, result.id);
        }
      } catch {
        // A failed preview must never turn into an order.
        if (current) next = null;
      } finally {
        if (current) searching = false;
      }
    }, 60);
    return () => { current = false; clearTimeout(timer); };
  });
  const name = $derived(next && view.pieces[next.id] ? label(view.pieces[next.id]) : null);
  function choose() {
    if (!next || !name || searching || document.querySelector("dialog[open],.sf3-planning")) return;
    void locate(next.hex, next.id);
  }
  function key(e: KeyboardEvent) {
    if (!next || e.defaultPrevented || e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey ||
        e.key.toLowerCase() !== 'n' || (e.target instanceof HTMLElement &&
        (e.target.isContentEditable || e.target.closest('input,select,textarea,[role="textbox"]')))) return;
    choose();
  }
</script>

<svelte:window onkeydown={key}/>
{#if obstacle}
  <div class="obstacle" data-testid="movement-obstacle">
    <span role="status">{label(view.pieces[obstacle.id]).long}
      {#if obstacle.kind === "fixed"}cannot move on its own.
      {:else if obstacle.kind === "dry"}is short of water and cannot move with this group.
      {:else}moves with {label(view.pieces[obstacle.parent]).long}.{/if}
    </span>
    {#if local && obstacle.choices.some(p => p.id === local?.id)}
      {@const unit = label(view.pieces[local.id])}
      <button type="button" class="local" data-testid="local-formation" data-unit={local.id}
        title={"Select "+unit.long+" at "+local.hex+" without moving"} onclick={chooseLocal}>
        Show routes for {unit.short} at {local.hex} ↗
      </button>
    {/if}
  </div>
{/if}
{#if shortOfWater}
  <details class="obstacle" data-testid="water-orders">
    <summary>Water shortage · {staffSupport ? "Staff handles delivery" : "Plan a delivery"}</summary>
    {#if staffSupport}
      Staff looks for a delivery in Truck transport after combat. To choose runs yourself, turn off support delegation in Commanders.
    {:else}
      In Truck transport after combat, check Logistics for a water run to the selected units.
    {/if}
    Units draw available water at the next Supply distribution.
  </details>
{/if}
{#if searching || (next && name)}
  <button bind:this={jump} type="button" class="next" data-testid="next-formation" data-unit={next?.id}
    aria-live="polite" aria-disabled={searching} aria-busy={searching}
    aria-keyshortcuts="N" title={next && name ? 'Select '+name.long+' at '+next.hex+' to see its routes' : undefined}
    onclick={choose}>
    <span>Next mobile unit <kbd>N</kbd></span>
    {#if name && next}
      <span class="name">{name.short}</span>
      <span>{next.hex} ↗</span>
    {:else}
      <span class="name">Checking movement…</span>
    {/if}
  </button>
{/if}

<style>
  .obstacle{margin-top:7px;padding:6px 9px;border-left:3px solid #e4af58;color:#fff3d7;background:#0c232ba8;font:14px/1.35 var(--body)}
  .obstacle summary{cursor:pointer;color:#ffe1a7;font-weight:700}
  .obstacle[open] summary{margin-bottom:5px}
  .local{display:block;border:none;background:none;color:#ffdb89;font:600 14px/1.3 var(--body);text-align:left;margin:2px 0 0;padding:4px 0}
  .local:hover,.local:focus-visible{text-decoration:underline;color:#ffefc6}
  .local:focus-visible{outline:2px solid #ffd36d;outline-offset:2px}
  .next{display:flex;align-items:center;gap:9px;margin-top:7px;min-height:34px;width:100%;font:500 14px var(--body)}
  .next{border:1px solid #8fbdb385;padding:6px 9px;border-radius:3px;background:#1029279c;color:#c4ffeb;white-space:nowrap}
  .next:hover,.next:focus-visible{border-color:#b3f7db;background:#1a4946}
  .next span:first-child{color:#ffe4a6}
  .name{overflow:hidden;white-space:nowrap;text-overflow:ellipsis;margin-left:auto;min-width:0}
  kbd{display:inline-block;font:600 12px var(--body);border:1px solid #e6d29c85;padding:0 4px;border-radius:3px}
  .next[aria-busy=true]{color:#d1dfd9;cursor:progress}
</style>
