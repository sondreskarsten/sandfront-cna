<script lang="ts">
  // The three sealed combat steps (spec, *Sealed options*, *Secrecy*):
  // gun positions, barrage and force assignment, each offering only what
  // the engine's `sealed_options` computed and taking the points typed
  // in, which `apply` alone judges. The app remounts this panel whenever
  // the side to act or the step changes, so a submitted answer's inputs
  // never outlive it; a refused answer keeps them.
  import { onDestroy, tick } from "svelte";
  import { assignmentBrief, proposedRoles, withoutSite } from "./assignment-brief";
  import { phaseReason, sideName } from "./clock";
  import { label, unknownName } from "./counters";
  import { assignmentRisk, assignOrder, barrageOrder, committed, fireRowFor, mostAt, roleRowFor, shipPoints, type FireRow, type RoleRow } from "./sealed";
  import { ammoNote } from "./supply";
  import type { Committer, Firer, HexId, Illegal, Order, PieceId, SealedOptions, View } from "./types";

  let {
    view,
    options,
    onorder,
    editingAssignments = $bindable(false),
    locate,
  }: {
    view: View;
    options: { ok: SealedOptions } | { ok: null; illegal: Illegal };
    onorder: (o: Order) => void;
    editingAssignments?: boolean;
    locate?: (hex: HexId) => void;
  } = $props();

  const name = (id: PieceId) => (view.pieces[id] ? label(view.pieces[id]).long : unknownName(id));
  const side = $derived(view.to_act);

  // Gun positions: the guns ticked to stand forward.
  let forward: PieceId[] = $state([]);
  function toggleGun(id: PieceId) {
    forward = forward.includes(id) ? forward.filter((x) => x !== id) : [...forward, id];
  }

  // Barrage: the fires typed, one row each.
  let fires: FireRow[] = $state([]);
  function addFire(f: Firer) {
    fires = [...fires, fireRowFor(f)];
  }
  function dropFire(i: number) {
    fires = fires.filter((_, j) => j !== i);
  }

  // Force assignment: the roles typed, one row each.
  let roles: RoleRow[] = $state([]);
  function addRole(u: Committer, role: RoleRow["role"], phasing: boolean) {
    roles = [...roles, roleRowFor(u, role, phasing)];
  }
  function dropRole(i: number) {
    roles = roles.filter((_, j) => j !== i);
  }
  function assaultNote(u: Committer) {
    // Combined arm_options quotes close_max × rate, even if a draft
    // commits fewer points. Abstract supply quotes a flat obligation.
    if (view.combined && u.close_max !== undefined) {
      if (!u.ammo || !u.close_assault_targets.length) return null;
      return `${u.close_max} assault ${u.close_max === 1 ? "point costs" : "points cost"} ${u.ammo} ammunition`;
    }
    return ammoNote(u, "assault");
  }

  // The ordinary rows stay intact underneath an edit. Keep the initial
  // ordering stable while roles are removed, changed or added.
  let draft = $state.raw<{ manual: RoleRow[]; first: Set<PieceId>; origin: Element | null } | null>(null);
  let cancel: HTMLButtonElement | undefined = $state();
  let fallback: HTMLParagraphElement | undefined = $state();
  let unavailable = $state(false);
  export function focusAssignments() {
    const node = cancel ?? fallback;
    node?.focus({preventScroll: true});
    node?.scrollIntoView({block: "start"});
  }
  export async function editAssignments(order: Order) {
    if (draft) return;
    const rows = proposedRoles(view, order, options.ok);
    unavailable = !rows;
    if (rows) {
      draft = { manual: roles, first: new Set(rows.map(row => row.piece)), origin: document.activeElement };
      roles = rows;
      editingAssignments = true;
    }
    await tick();
    focusAssignments();
  }
  async function cancelEdits() {
    if (!draft) return;
    const { manual, origin } = draft;
    roles = manual;
    draft = null;
    editingAssignments = false;
    await tick();
    if (origin instanceof HTMLElement && origin.isConnected) origin.focus();
  }
  onDestroy(() => { if (draft) editingAssignments = false; });
</script>

<div class="sealed" data-testid="sealed-panel">
  {#if options.ok === null}
    <p class="refusal">The engine offers nothing ({options.illegal.case}): {phaseReason(options.illegal.reason, view.combined)}</p>
  {:else if "gun-positions" in options.ok}
    {@const guns = options.ok["gun-positions"].guns}
    {@const near = guns.filter((g) => g.next_to_enemy)}
    {@const far = guns.filter((g) => !g.next_to_enemy)}
    <p>Tick guns to put them <strong>forward</strong> this segment. Positions stay hidden until both sides answer.</p>
    {#if guns.length === 0}
      <p class="hint">None of your gun units can take a position.</p>
    {:else}
      <p class="hint" data-testid="gun-exposure">{view.ruleset?.F118 === 2
        ? "Forward guns share assault losses with other troops."
        : "Forward guns can take extra losses in an assault."} Rear guns are exposed in an overrun.</p>
      {#if near.length === 0}
        <p class="hint">None of your guns is next to the enemy.</p>
      {/if}
      <ul class="pieces near">
        {#each near as g (g.piece)}
          <li data-unit={g.piece}>
            <label><input type="checkbox" data-gun={g.piece} checked={forward.includes(g.piece)} onchange={() => toggleGun(g.piece)} /> {name(g.piece)}</label>
          </li>
        {/each}
      </ul>
      {#if far.length > 0}
        <details class="far">
          <summary>{far.length} more gun unit{far.length === 1 ? "" : "s"} not next to the enemy</summary>
          <ul class="pieces">
            {#each far as g (g.piece)}
              <li data-unit={g.piece}>
                <label><input type="checkbox" data-gun={g.piece} checked={forward.includes(g.piece)} onchange={() => toggleGun(g.piece)} /> {name(g.piece)}</label>
              </li>
            {/each}
          </ul>
        </details>
      {/if}
    {/if}
    <p class="buttons">
      <button type="button" data-order="gun-positions" onclick={() => onorder({ "gun-positions": { forward } })}>
        Seal positions ({forward.length} forward)
      </button>
    </p>
  {:else if "barrage" in options.ok}
    {@const firers = options.ok.barrage.firers}
    <p>Each unit may fire at an adjacent enemy (12.2x). {#if view.combined}The list includes facilities and road or rail links (§12.5). Limits reflect available ammunition. Nearby units can share the same supply.{/if} A unit not yet identified by patrol or close assault is fired at blind, as a class and a number in its hex (12.24). Add a fire per target; seal with none to fire nothing.</p>
    {#if firers.length === 0}
      <p class="hint">None of your units has a target in reach.</p>
    {/if}
    {#each firers as f (f.piece)}
      <div class="unit" data-unit={f.piece}>
        <div class="head">
          <span class="name">{name(f.piece)}</span>
          <span class="facts">{#if f.ship_points}guns {f.points} · {view.pieces[f.piece]?.kind === "blockship" ? "fixed wreck" : "ship"}{:else}{view.combined?"Can fire":"TOE"} {f.points} · {f.forward ? "forward" : "back"}{/if}{#if ammoNote(f, "fire")} · <span class="ammo" class:short={f.ammo_short} data-ammo>{ammoNote(f, "fire")}</span>{/if}</span>
          <button type="button" class="add" data-add-fire={f.piece} onclick={() => addFire(f)}>+ fire</button>
        </div>
        {#each fires as row, i (i)}
          {#if row.piece === f.piece}
            <div class="row" data-fire={i}>
              {#if f.ship_points}
                <!-- A ship fires its guns, or half of them next door: one count per target (30.2x). -->
                <span class="fixed" data-points title="A ship's count is fixed by its target (30.2x)">{row.points}</span>
              {:else}
                <input type="number" min="1" max={mostAt(f, row.target)} data-points bind:value={row.points} aria-label="Points" />
              {/if}
              <span>points at</span>
              <select data-target bind:value={row.target} onchange={() => { const n = shipPoints(f, row.target); row.points = n ?? Math.min(row.points, mostAt(f, row.target)); }} aria-label="Target">
                {#each f.targets as t (t)}
                  <option value={t}>{name(t)}</option>
                {/each}
              </select>
              <button type="button" class="drop" aria-label="Remove" onclick={() => dropFire(i)}>×</button>
            </div>
          {/if}
        {/each}
      </div>
    {/each}
    <p class="buttons">
      <button type="button" data-order="barrage" onclick={() => onorder(barrageOrder(fires))}>
        Seal barrage ({fires.length} fire{fires.length === 1 ? "" : "s"})
      </button>
    </p>
  {:else}
    {@const { phasing, units } = options.ok["assign-forces"]}
    {@const order = assignOrder(roles, phasing)}
    {@const risk = assignmentRisk(view, order)}
    {@const count = new Set(roles.map(r => r.piece)).size}
    {#if draft}
      {@const brief = assignmentBrief(view, order)}
      {@const invalid = roles.some(r => !Number.isInteger(r.points) || r.points < 1)}
      <div class="edit-head" data-testid="assignment-editor">
        <strong aria-live="polite">Draft · {brief?.scope ?? "All units withheld"}</strong>
        <div class="buttons">
          <button type="button" class="cancel" bind:this={cancel} onclick={cancelEdits}>Cancel edits</button>
          <button type="button" data-order="assign-forces" disabled={invalid} onclick={() => onorder(order)}>
            {count ? "Seal edited order" : "Seal withhold all"}
          </button>
        </div>
        {#if invalid}<p class="refusal">Use positive whole points or remove the row.</p>{/if}
      </div>
      {#if risk}<p class="risk" data-testid="assignment-risk"><strong>Edited draft · </strong>{risk}</p>{/if}
      <p>{phasing ? "Remove a target to drop all fire and assaults there." : "Remove a position to withhold every unit there. Enemy attacks are still sealed."} Adjust units below.</p>
      <ul class="targets">
        {#each brief?.sites ?? [] as {hex, count} (hex)}
          <li>
            {#if locate}
              <button type="button" aria-label={"Locate " + hex + " · " + count + " in draft"} onclick={() => locate?.(hex)}>{hex} ×{count} ↗</button>
            {:else}
              <span>{hex} ×{count}</span>
            {/if}
            <button type="button" aria-label={"Remove " + hex} onclick={() => roles = withoutSite(view, roles, hex)}>Remove</button>
          </li>
        {/each}
      </ul>
    {:else}
      {#if unavailable}
        <p class="refusal" tabindex="-1" bind:this={fallback}>This suggestion no longer fits the available choices. Add roles to the units below to make a manual order. Nothing was sent.</p>
      {/if}
      <p>
        Split each unit's TOE points between <strong>anti-armour fire</strong> and <strong>close assault</strong> (14.1x, 15.2x). A unit with no row is withheld.
        {#if phasing}
          As the phasing player you name the enemy hex each role is against (14.12).
        {:else}
          As the non-phasing player your points defend the hex they stand in (14.12).
        {/if}
      </p>
    {/if}
    {#if units.length === 0}
      <p class="hint">None of your units can commit anything.</p>
    {/if}
    {@const first = draft?.first}
    {#each first ? [...units.filter(u => first.has(u.piece)), ...units.filter(u => !first.has(u.piece))] : units as u (u.piece)}
      {@const used = committed(roles, u.piece)}
      {@const location = view.pieces[u.piece]?.location}
      {@const ammo = phasing && assaultNote(u)}
      <div class="unit" data-unit={u.piece} class:over={used > u.points}>
        <div class="head">
          <span class="name">{name(u.piece)}{#if draft && location && typeof location === "object" && "hex" in location} · {location.hex}{/if}</span>
          <span class="facts" data-committed>{used} of {u.points} committed{u.one_assault ? " · one assault at most" : ""}{#if ammo} · <span class="ammo" class:short={u.ammo_short} data-ammo>{ammo}</span>{/if}</span>
          <span class="adds">
            {#if (u.anti_max??u.points)>0 && u.anti_armour && (!phasing || u.anti_armour_targets.length > 0)}
              <button type="button" class="add" data-add-role="{u.piece}:anti-armour" onclick={() => addRole(u, "anti-armour", phasing)}>+ anti-armour{u.anti_max!==undefined&&u.anti_max<u.points?" · "+u.anti_max:""}</button>
            {/if}
            {#if (u.close_max??u.points)>0 && (!phasing || u.close_assault_targets.length > 0)}
              <button type="button" class="add" data-add-role="{u.piece}:close-assault" onclick={() => addRole(u, "close-assault", phasing)}>+ assault{u.close_max!==undefined&&u.close_max<u.points?" · "+u.close_max:""}</button>
            {/if}
          </span>
        </div>
        {#each roles as row, i (i)}
          {#if row.piece === u.piece}
            <div class="row" data-role={i} data-kind={row.role}>
              <span class="role">{row.role === "anti-armour" ? "anti-armour" : "assault"}</span>
              <input type="number" min="1" max={(row.role==="anti-armour"?u.anti_max:u.close_max)??u.points} data-points bind:value={row.points} aria-label="Points" />
              {#if phasing}
                <span>at</span>
                <select data-target bind:value={row.target} aria-label="Target hex">
                  {#each row.role === "anti-armour" ? u.anti_armour_targets : u.close_assault_targets as h (h)}
                    <option value={h}>{h}</option>
                  {/each}
                </select>
              {/if}
              <button type="button" class="drop" aria-label="Remove" onclick={() => dropRole(i)}>×</button>
            </div>
          {/if}
        {/each}
      </div>
    {/each}
    {#if !draft}
      {#if risk}<p class="risk" data-testid="assignment-risk"><strong>Manual order · </strong>{risk}</p>{/if}
      <p class="buttons">
        <button type="button" data-order="assign-forces" onclick={() => onorder(order)}>
          Seal assignment ({count} unit{count === 1 ? "" : "s"})
        </button>
      </p>
    {/if}
  {/if}
  <p class="who">Seal to submit for {sideName(side)}. Orders are revealed once both sides have answered.</p>
</div>

<style>
  .ammo.short {
    color: #a4161a;
  }
  p {
    margin: 0 0 0.3rem;
  }
  .hint {
    color: #555;
  }
  .refusal {
    color: #a4161a;
  }
  .edit-head {
    position: sticky;
    top: 0;
    z-index: 1;
    background: #183847;
    color: #ffe0a0;
    padding: 7px;
    margin-bottom: 6px;
    border-radius: 4px;
  }
  .edit-head .buttons { display: flex; gap: 6px; flex-wrap: wrap; }
  .edit-head .buttons button { flex: 1 0 auto; background: #ffd78a; color: #19313d; border-color: #ffd78a; }
  .edit-head .buttons .cancel { flex-grow: 0; background: transparent; color: #fff4d6; scroll-margin-top: 40px; }
  .edit-head .refusal { color: #ffd3b5; margin: 5px 0 0; }
  .targets { max-height: 120px; overflow: auto; }
  .targets li { display: flex; justify-content: space-between; gap: 6px; }
  .targets button { padding: 4px 10px; border: 1px solid #c6aa73; color: #16475d; background: #fffaf0; border-radius: 3px; }
  .targets button:focus-visible { outline-offset: -3px; }
  .targets button:last-child { color: #833213; }
  .risk { padding: 5px 8px; background: #ffe3bb; color: #77330f; border-left: 3px solid #a95423; }
  .edit-head ~ .unit :is(button, input, select) { scroll-margin-top: 90px; }
  ul {
    margin: 0 0 0.3rem;
    padding: 0;
    list-style: none;
  }
  li {
    padding: 0.1rem 0;
  }
  .far {
    margin: 0 0 0.3rem;
    color: #555;
  }
  .far summary {
    cursor: pointer;
    font-size: 13px;
  }
  .unit {
    margin: 0.3rem 0;
    padding: 0.3rem 0.4rem;
    background: #fff;
    border: 1px solid #e9c46a;
    border-radius: 4px;
  }
  .unit.over {
    border-color: #a4161a;
  }
  .unit.over .facts {
    color: #a4161a;
  }
  /* The name and facts wrap in their own column; the buttons keep the right edge. */
  .head {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: start;
    gap: 0.2rem 0.5rem;
  }
  .name {
    font-weight: 600;
  }
  .facts {
    display: block;
    color: #555;
    font-size: 12px;
  }
  .head > .add,
  .head > .adds {
    grid-column: 2;
    grid-row: 1 / span 2;
    align-self: center;
  }
  .adds {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    align-items: stretch;
  }
  .add,
  .drop {
    font: 12px system-ui, sans-serif;
    padding: 0.1rem 0.4rem;
    background: #f2efe6;
    border: 1px solid #b9b2a2;
    border-radius: 3px;
    cursor: pointer;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.3rem;
    margin-top: 0.25rem;
    font-size: 13px;
  }
  .role {
    min-width: 5.5em;
    color: #444;
  }
  input[type="number"] {
    width: 3.2em;
    font: inherit;
  }
  .fixed {
    display: inline-block;
    min-width: 3.2em;
    font-weight: 600;
  }
  select {
    font: inherit;
    max-width: 13em;
  }
  .buttons {
    margin-top: 0.4rem;
  }
  .buttons button {
    font: inherit;
    padding: 0.25rem 0.6rem;
    background: #1f2a33;
    color: #f2efe6;
    border: 1px solid #0f161c;
    border-radius: 4px;
    cursor: pointer;
  }
  .who {
    color: #666;
    font-size: 12px;
    margin: 0.2rem 0 0;
  }
</style>
