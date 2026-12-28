<script lang="ts">
  import { label } from "./counters";
  import type { Engine } from "./engine";
  import type { HexId, PieceId, View } from "./types";
  import { fieldNavigator } from "./mobile-formations";

  let { view, engine, selected, locate, onready }: {
    view: View; engine: Engine; selected: PieceId[];
    locate: (hex: HexId, id: PieceId) => Promise<void>;
    onready: (hex: HexId, id: PieceId) => void;
  } = $props();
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
{#if searching || (next && name)}
  <button type="button" class="next" data-testid="next-formation" data-unit={next?.id}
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
  .next{display:flex;align-items:center;gap:9px;margin-top:7px;min-height:34px;width:100%;font:500 14px var(--body)}
  .next{border:1px solid #8fbdb385;padding:6px 9px;border-radius:3px;background:#1029279c;color:#c4ffeb;white-space:nowrap}
  .next:hover,.next:focus-visible{border-color:#b3f7db;background:#1a4946}
  .next span:first-child{color:#ffe4a6}
  .name{overflow:hidden;white-space:nowrap;text-overflow:ellipsis;margin-left:auto;min-width:0}
  kbd{display:inline-block;font:600 12px var(--body);border:1px solid #e6d29c85;padding:0 4px;border-radius:3px}
  .next[aria-busy=true]{color:#d1dfd9;cursor:progress}
</style>
