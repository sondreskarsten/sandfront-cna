<script lang="ts">
  import type { Order, PreviewResult, Side, View } from "./types";
  import { label } from "./counters";
  import { pendingPlacement } from "./local-command";
  import { checkAssault, closeAssault, currentAssault, releaseKey } from "./assault-orders";
  import type { CheckedAssault, Release } from "./assault-orders";

  let { view, preview, send, busy }: {
    view: View;
    preview: (side: Side, order: Order) => Promise<PreviewResult>;
    send: (order: Order, current?: () => boolean) => Promise<boolean>;
    busy: boolean;
  } = $props();

  const targets = $derived(view.assaults_to_resolve);
  const releases = $derived(view.anti_armour_releases ?? []);
  let chosen = $state.raw<{ position: View; amounts: Record<string,number> }>();
  let sending = $state(false);

  function amount(r: Release) {
    return chosen?.position === view ? chosen.amounts[releaseKey(r)] ?? r.points : r.points;
  }
  function choose(r: Release, points: number) {
    const prior = chosen?.position === view ? chosen.amounts : {};
    chosen = { position: view, amounts: { ...prior, [releaseKey(r)]: points } };
  }

  async function issue(check: CheckedAssault) {
    const current = () => {
      if (busy || !currentAssault(check, view)) return false;
      if ("assault" in check.order) return true;
      const selected = check.order["release-anti-armour"];
      const offer = releases.find(r => r.piece === selected.piece && r.target === selected.target);
      return !!offer && amount(offer) === selected.points;
    };
    if (sending || !current()) return;
    sending = true;
    try { await send(check.order, current); }
    finally { sending = false; }
  }
</script>

{#if view.to_act && !view.pending && !view.support && !view.over && closeAssault(view)}
  {#if pendingPlacement(view)}
    <p class="placement" data-testid="assault-placement">You can still place captured prisoners or equipment for free. Resolving, releasing points or finishing ends this option.</p>
  {/if}
  {#if releases.length}
    <section class="release" data-testid="release-panel" aria-label="Anti-armour releases">
      <h2>No armour found <small>Optional · §14.23</small></h2>
      <p>{targets.length ? "Choose how many points join the assault. Resolve a target to forgo any unused points there." :
        "Releasing points starts an assault. Finish assaults to decline."}</p>
      {#each releases as r (releaseKey(r))}
        {@const unit = view.pieces[r.piece] ? label(view.pieces[r.piece]).long : r.piece}
        {@const points = amount(r)}
        <div class="offer" data-testid="release-anti-armour" data-piece={r.piece} data-target={r.target}>
          <strong>{unit} → {r.target}</strong>
          {#if targets.length && !targets.includes(r.target)}
            <span>Releasing points here adds an assault at {r.target}.</span>
          {/if}
          {#if r.points > 1}
            <label>Points
              <select aria-label={"Points from " + unit + " at " + r.target}
                data-testid="release-points" value={points} disabled={busy || sending}
                onchange={e => choose(r, Number(e.currentTarget.value))}>
                {#each Array(r.points) as _, i}
                  <option value={i+1}>{i+1}</option>
                {/each}
              </select> of {r.points}
            </label>
          {/if}
          {#await checkAssault(view, {"release-anti-armour": {...r, points}}, preview)}
            <span>Checking release…</span>
          {:then check}
            {#if check.reason}
              <span role="status">{check.reason}</span>
            {:else}
              <button type="button" data-order="release-anti-armour" disabled={busy || sending}
                aria-label={"Release " + points + " to assault " + r.target + " from " + unit}
                onclick={() => issue(check)}>Release {points} to assault</button>
            {/if}
          {/await}
        </div>
      {/each}
    </section>
  {/if}
  {#if targets.length}
    <section class="targets" data-testid="assault-panel" aria-label="Close assault targets">
      <h2>Close assault <small>{targets.length} remaining</small></h2>
      <div class="actions">
        {#each targets as target (target)}
          {#await checkAssault(view, {assault:{target}}, preview)}
            <span>Checking {target}…</span>
          {:then check}
            {#if check.reason}
              <span role="status">{target} · {check.reason}</span>
            {:else}
              <button type="button" class="sf-ochre" data-order="assault" data-target={target}
                disabled={busy || sending} onclick={() => issue(check)}>Resolve {target}</button>
            {/if}
          {/await}
        {/each}
      </div>
    </section>
  {/if}
{/if}

<style>
  section {
    margin: 0 0 8px;
    border: 1px solid #bd9072;
    border-left: 4px solid #98502e;
    border-radius: 3px;
    background: #f7ead7;
    color: #2f261e;
    padding: 9px 10px;
    font: 14px/1.35 var(--body, system-ui);
  }
  .placement { margin: 0 0 8px; padding: 7px 10px; color: #59340d; background: #ffedc1; border-left: 4px solid #a06a22; }
  .release { background: #fff4d2; border-color: #d4b575; border-left-color: #a06a22; }
  h2 { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap;
    margin: 0; font: 500 19px/1.2 var(--heading, system-ui); }
  small { font: 500 13px/1.3 var(--body, system-ui); color: #704323; }
  p { margin: 4px 0; }
  .actions, .offer { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-top: 7px; }
  .offer { border-top: 1px solid #d4b575; padding-top: 7px; justify-content: space-between; }
  strong { flex: 1 1 100%; overflow-wrap: anywhere; }
  label { display: inline-flex; align-items: center; gap: 5px; }
  select, button { min-height: 34px; padding: 5px 8px; border-radius: 3px; font: inherit; cursor: pointer; }
  select { color: #242019; background: #fffaf0; border: 1px solid #9c814f; }
  button { color: #fff9ea; background: #193547; border: 1px solid #102735; font-weight: 600; }
  .actions button { flex: 1 1 105px; color: #2d200b; border-color: #996529;
    background: var(--sf-brass, linear-gradient(#ffe89f,#dfa64b)); }
  button:hover { filter: brightness(1.08); }
  button:disabled, select:disabled { cursor: wait; opacity: .65; }
  button:focus-visible, select:focus-visible { outline: 3px solid #126194; outline-offset: 2px; }
  span { font-size: 13px; }
</style>
