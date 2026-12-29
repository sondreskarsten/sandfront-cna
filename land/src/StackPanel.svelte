<script lang="ts">
  // What is in the clicked hex (spec, *Moving*): the side to act's own
  // pieces carry a tick, and the ticked ones are the stack an order
  // moves. The app owns the ticks; this only shows and toggles them.
  import { glyphFor, label, markers, nameParts, nested, shipsAtSea, shown, stacks } from "./counters";
  import { hexInfo } from "./map";
  import { attachElsewhereOrders, attachmentOrder, lossOrderDraft, raise, reassignOrder, shiftOrders, swapOrders, tickable } from "./moves";
  import { itemName, itemStages } from "./construction";
  import { checkPrisonerOrder, escapeesAt, guardPhase, guardsAt, prisonersAt, uncoveredAfterRelease, type PrisonerPreview } from "./prisoners";
  import { repairedAt } from "./replacements";
  import { replacementName } from "./format";
  import { loadLabel, motorisationAt } from "./supply";
  import { receiverAt } from "./supply-transport";
  import { attachedStock } from "./attached-trucks";
  import type { Order, PieceId, View } from "./types";

  let {
    view,
    hex,
    ticked = [],
    stackPicker,
    takeBack = [],
    ontoggle,
    onorder,
    preview,
  }: {
    view: View; hex: string | null; ticked?: PieceId[]; takeBack?: PieceId[];
    stackPicker?: { all: boolean; change: (whole: boolean)=>void };
    ontoggle?: (id: PieceId) => void; onorder?: (o: Order) => void; preview?: PrisonerPreview;
  } = $props();

  const info = $derived(hex ? hexInfo(hex) : null);
  const pieces = $derived(hex ? (stacks(view).get(hex) ?? []) : []);
  /** Warships stationed here (30.1x), drawn apart from the land stack and listed apart too. */
  const ships = $derived(hex ? (shipsAtSea(view).get(hex) ?? []) : []);
  // Another eligible HQ can take over. Ask the engine only about
  // deployed hosts with attached counters in this visible stack.
  let returnFirst = $state<Record<PieceId, PieceId>>({});
  $effect(() => {
    returnFirst = {};
    const side = view.to_act;
    if (!preview || !side || !view.pending || !("set-up" in view.pending) || !takeBack.length) return;
    const here = pieces.filter(p => p.side === side && takeBack.includes(p.id));
    let current = true;
    for (const host of here) {
      const attached = here.filter(p => p.attached_to === host.id);
      if (!attached.length) continue;
      preview(side, { unplace: { piece: host.id } }).then(result => {
        if (!current || !("illegal" in result) || result.illegal.case !== "62.41") return;
        const tank = attached.find(p => result.illegal.reason.includes(` ${p.id} `));
        if (tank) returnFirst[host.id] = tank.id;
      }, () => { /* A live order still receives the engine's refusal. */ });
    }
    return () => { current = false; };
  });
  function findReturn(button: HTMLButtonElement, id: PieceId) {
    const row = button.closest("ol")?.querySelector(`li[data-unit="${CSS.escape(id)}"]`);
    const back = row?.querySelector<HTMLButtonElement>('button[data-order="unplace"]');
    back?.focus({ preventScroll: true });
    back?.scrollIntoView({ block: "center" });
  }
  const points = $derived(hex ? motorisationAt(view, hex) : null);
  const wrecks = $derived(hex ? (view.broken_down?.[hex] ?? []) : []);
  const prisoners = $derived(hex ? prisonersAt(view, hex) : []);
  const repaired = $derived(hex ? repairedAt(view, hex) : []);
  const guards = $derived(hex ? guardsAt(view, hex) : []);
  const project = $derived(hex ? view.projects?.[hex] : undefined);
  const minefield = $derived(hex ? view.minefields?.[hex] : undefined);
  /** The side to act's ticked pieces here, the builders a Fortify order names (24.41). */
  const builders = $derived(ticked.filter((id) => pieces.some((p) => p.id === id && p.side === view.to_act)));
  const escapees = $derived(hex ? escapeesAt(view, hex) : []);
  /** The side to act's combat units in the hex, which detail guards or take them back (28.21, 28.22). */
  const guarders = $derived(pieces.filter((p) =>
    p.side === view.to_act && p.kind === "combat" && p.unit_type !== "Infantry guard"));
  let guarding: { piece: PieceId | null; points: number } = $state({ piece: null, points: 1 });
  const guardUnit = $derived(guarders.find((p) => p.id === guarding.piece)
    ?? guarders.find((p) => p.unit_type?.startsWith("Infantry") && (p.toe ?? 0) > 1)
    ?? guarders[0]);
  const guardPick = $derived(guardUnit && { piece: guardUnit.id, points: guarding.points });
  const available = $derived(guards.find((g) => g.side === view.to_act)?.points ?? 0);
  const valid = $derived(Number.isInteger(guarding.points) && guarding.points > 0);
  // A hex total cannot identify the guards' parent or the infantry share
  // of a mixed unit. Check only the selected unit and quantity.
  let detailRefusal = $state<string | null>();
  let releaseRefusal = $state<string | null>();
  $effect(() => {
    detailRefusal = releaseRefusal = undefined;
    if (!preview || !onorder || !guardPick || !valid || !guardPhase(view) || !view.to_act) return;
    const detail = checkPrisonerOrder(preview, view.to_act, { "detail-guards": guardPick }, r => detailRefusal = r);
    const release = guardPick.points <= available
      ? checkPrisonerOrder(preview, view.to_act, { "release-guards": guardPick }, r => releaseRefusal = r)
      : undefined;
    return () => { detail(); release?.(); };
  });
  /** The side to act's units in the hex, which may absorb repaired points in phase C (20.41). */
  const absorbers = $derived(pieces.filter((p) => p.side === view.to_act && (p.kind === "combat" || p.kind === "hq")));
  let absorbing: Record<string, { piece: PieceId | null; points: number }> = $state({});
  /** Raiders the side to act may form here, from a unit in this hex (27.13). */
  const formings = $derived((view.raider_formings ?? []).filter((f) => pieces.some((p) => p.id === f.from)));
  /** The battle group HQ picked for the ticked units (19.7). */
  let grouping: PieceId | null = $state(null);
  /** Loss orders being rearranged, by unit, before Set sends them. */
  let lossDrafts: Record<string, string[]> = $state({});
  const sideName = (s: string) => (s === "axis" ? "Axis" : "Commonwealth");
</script>

<section class="panel" data-testid="stack-panel">
  {#if hex && info}
    <h2>
      <span class="hex">{hex}</span>
      <span class="terrain">{info.place ? `${info.place} · ` : ""}{info.terrain}{info.coastal ? ", coastal" : ""}</span>
    </h2>
    {#if stackPicker}
      <div class="stack-picker" data-testid="stack-picker">
        <span>{ticked.length} selected</span>
        <button type="button" disabled={!ticked.length} onclick={()=>stackPicker?.change(false)}>Clear ticks</button>
        <button type="button" disabled={stackPicker.all} onclick={()=>stackPicker?.change(true)}>Restore ticks</button>
      </div>
    {/if}
    {#each view.field?.damage?.filter(d=>d.hex===hex) || [] as d}
      <p class="prisoners" data-testid="network-status">{[d.closed && 'Workshop closed',d.rail && 'Rail line cut',d.road && 'Road reduced to track',d.work && 'Engineering in progress'].filter(Boolean).join(' · ')}</p>
    {/each}
    {#if points !== null}
      <p class="motorisation" data-testid="motorisation">{points} motorisation point{points === 1 ? "" : "s"} here</p>
    {/if}
    {#each wrecks as w, i (i)}
      <p class="wreck side-{w.side}" data-testid="wreck" data-unit={w.unit ?? undefined}>Broken down: {w.points} {w.weapon}{w.unit ? ` of ${view.pieces[w.unit] ? label(view.pieces[w.unit]).short : w.unit}` : ""} ({sideName(w.side)})</p>
    {/each}
    {#each prisoners as g (g.side)}
      <p class="prisoners side-{g.side}" data-testid="prisoners">{g.points} prisoner point{g.points === 1 ? "" : "s"} held by the {sideName(g.side)}</p>
    {/each}
    {#if project}
      <p class="prisoners side-{project.side}" data-testid="project">{sideName(project.side)} {project.item ? itemName(project.item) : "construction"} under way{#if project.item}: {project.stages ?? 0} of {itemStages(project.item)} stage{itemStages(project.item) === 1 ? "" : "s"}{/if}</p>
    {/if}
    {#if minefield}
      <p class="prisoners side-{minefield.side}" data-testid="minefield">{sideName(minefield.side)} minefield{#if minefield.real === false} (dummy){/if}</p>
    {/if}
    {#if onorder && view.clock?.phase === "organisation" && !project && builders.length >= 2}
      <p class="guarding">
        <button type="button" data-order="build" title="An engineer and a 3+ TOE infantry battalion, three stages spending no CP (24.41)" onclick={() => hex && onorder({ build: { item: "fortification", hex, builders } })}>Fortify with the ticked{view.combined?' · 30 stores':''}</button>
      </p>
    {/if}
    {#if onorder && view.clock?.phase === "organisation" && !project && minefield && builders.length === 1}
      <p class="guarding">
        <button type="button" data-order="clear-minefield" title="One stage spending no CP (26.11)" onclick={() => hex && onorder({ build: { item: "clear-minefield", hex, builders } })}>Clear the minefield</button>
      </p>
    {/if}
    {#if onorder && view.clock?.phase === "organisation" && !project && !minefield && builders.length === 1}
      <p class="guarding">
        <button type="button" data-order="lay-real" title={view.combined?"One stage, 15 stores and 15 ammo (§24.33)":"One stage, no supplies under abstract supply (R-133)"} onclick={() => hex && onorder({ build: { item: "real-minefield", hex, builders } })}>Lay a minefield{view.combined?' · 15 stores + 15 ammo':''}</button>
        <button type="button" data-order="lay-dummy" title={view.combined?"One stage, three stores (§24.34)":"One stage, nothing spent (24.31)"} onclick={() => hex && onorder({ build: { item: "dummy-minefield", hex, builders } })}>Lay a dummy{view.combined?' · 3 stores':''}</button>
      </p>
    {/if}
    {#if onorder && hex && view.surrender_options?.[hex]}
      <p class="guarding" data-testid="surrender-controls">
        {#each view.surrender_options[hex] as to (to)}
          <button type="button" data-order="surrender" title="Everything here surrenders to the enemy in {to}: infantry become prisoners, guns, vehicles and trucks are captured (17.5)" onclick={() => onorder({ surrender: { hex: hex!, to } })}>Surrender to {to}</button>
          <button type="button" data-order="surrender-destroy" title="First one die destroys 0 to 50 % of the guns and vehicles, another 0 to 100 % of the trucks (17.56)" onclick={() => onorder({ surrender: { hex: hex!, to, destroy: true } })}>Destroy, then surrender</button>
        {/each}
      </p>
    {/if}
    {#each guards as g (g.side)}
      <p class="prisoners side-{g.side}" data-testid="guards">{g.points} guard point{g.points === 1 ? "" : "s"} of the {sideName(g.side)}</p>
    {/each}
    {#each escapees as g (g.side)}
      <p class="prisoners side-{g.side}" data-testid="escapees">{g.points} {sideName(g.side)} escapee point{g.points === 1 ? "" : "s"}</p>
    {/each}
    {#if onorder && preview && guardPhase(view) && guardPick}
      {@const pick = guardPick}
      {@const exposed = releaseRefusal === null && uncoveredAfterRelease(view, hex, pick.points)}
      <div class="guard-orders" data-testid="guard-controls">
        <label>Guard unit
          <select aria-label="Unit for guards" value={pick.piece} onchange={(e) => (guarding = { ...pick, piece: (e.target as HTMLSelectElement).value })}>
            {#each guarders as a (a.id)}
              <option value={a.id}>{label(a).short}{a.toe != null ? " · " + a.toe + " TOE" : ""}</option>
            {/each}
          </select>
        </label>
        <label>Points
          <input type="number" min="1" value={pick.points} aria-label="Guard points" oninput={(e) => (guarding = { ...pick, points: Number((e.target as HTMLInputElement).value) })} />
        </label>
        {#if valid && exposed}
          <p class="guard-alert" id="guard-risk" data-testid="guard-release-risk" role="status">Releasing {pick.points} leaves {exposed} prisoner point{exposed === 1 ? "" : "s"} uncovered. Keep an escort and access to water (§28.24).</p>
        {/if}
        <button type="button" data-order="detail-guards" disabled={detailRefusal !== null} title="Take infantry strength from this unit to post guards here (§28.21)" onclick={() => onorder({ "detail-guards": pick })}>Detail guards</button>
        <button type="button" data-order="release-guards" aria-describedby={valid && exposed ? "guard-risk" : undefined} disabled={releaseRefusal !== null} title="Guards can rejoin only the unit that supplied them (§28.22)" onclick={() => onorder({ "release-guards": pick })}>Release guards</button>
      </div>
      {#if !valid}
        <p class="guard-alert" role="status">Choose at least one whole guard point.</p>
      {:else}
        {#if detailRefusal}
          <p class="guard-alert" data-testid="guard-detail-refused" role="status">Cannot detail guards. {detailRefusal}</p>
        {/if}
        {#if releaseRefusal}
          <p class="guard-alert" data-testid="guard-release-refused" role="status">Cannot release guards. {releaseRefusal}</p>
        {:else if available && pick.points > available}
          <p class="guard-alert" role="status">Only {available} guard{available === 1 ? "" : "s"} here.</p>
        {/if}
      {/if}
    {/if}
    {#if onorder && view.battle_groups?.length && builders.length > 0}
      {@const group = view.battle_groups.find((g) => g.group === grouping) ?? view.battle_groups[0]}
      <p class="guarding" data-testid="battle-group-controls">
        <select aria-label="Battle group" value={group.group} onchange={(e) => (grouping = (e.target as HTMLSelectElement).value)}>
          {#each view.battle_groups as g (g.group)}
            <option value={g.group}>{g.name ?? g.group}</option>
          {/each}
        </select>
        <button type="button" data-order="form-battle-group" title="German: four battalions, at most one tank and two infantry, and two companies. Italian: three battalions, at most one tank and two infantry, and one company (19.72, 19.73). 2 CP a unit" onclick={() => onorder({ "form-battle-group": { group: group.group, units: builders } })}>Form with the ticked</button>
      </p>
    {/if}
    {#if onorder && view.clock?.phase === "organisation" && formings.length > 0}
      <p class="guarding" data-testid="raider-controls">
        {#each formings as f (f.raider + f.from)}
          {@const from = pieces.find((p) => p.id === f.from)}
          <button type="button" data-order="form-raider" data-raider={f.raider} title="One recce or armoured-car TOE point becomes the raider, for good (27.13)" onclick={() => onorder({ "form-raider": { raider: f.raider, from: f.from } })}>Form {f.name ?? "raider"} from {from ? label(from).short : f.from}</button>
        {/each}
      </p>
    {/if}
    {#each repaired as r (r.weapon)}
      {@const pick = absorbing[r.weapon] ?? { piece: absorbers[0]?.id ?? null, points: r.points }}
      <p class="repaired" data-testid="repaired" data-weapon={r.weapon}>
        {r.points} {replacementName(r.weapon)} point{r.points === 1 ? "" : "s"} waiting
        {#if onorder && view.clock?.phase === "organisation" && absorbers.length > 0}
          <select aria-label="Unit to absorb {r.weapon}" value={pick.piece} onchange={(e) => (absorbing[r.weapon] = { ...pick, piece: (e.target as HTMLSelectElement).value })}>
            {#each absorbers as a (a.id)}
              <option value={a.id}>{label(a).short}</option>
            {/each}
          </select>
          <input type="number" min="1" max={r.points} value={pick.points} aria-label="Points of {r.weapon} to absorb" oninput={(e) => (absorbing[r.weapon] = { ...pick, points: Number((e.target as HTMLInputElement).value) })} />
          <button type="button" data-order="absorb" title="A CP per two points from the unit and its parent (19.61)" onclick={() => pick.piece && onorder({ absorb: { piece: pick.piece, weapon: r.weapon, points: pick.points } })}>Absorb</button>
        {/if}
      </p>
    {/each}
    {#each ships as p (p.id)}
      <p class="prisoners side-{p.side}" data-testid="ship" data-ship={p.id}>{label(p).long} · {sideName(p.side)} warship at sea{view.fleet?.[p.id]?.fired ? " · fired" : ""}</p>
    {/each}
    {#if pieces.length === 0 && ships.length === 0}
      <p class="empty">No counters here.</p>
    {:else if pieces.length > 0}
      <ol>
        {#each nested(pieces) as { piece: p, depth } (p.id)}
          {@const text = label(p)}
          {@const name = nameParts(text.long)}
          <li class="piece side-{p.side}" class:ticked={ticked.includes(p.id)} data-unit={p.id} data-depth={depth} style:margin-left="{depth * 1.1}rem">
            {#if tickable(p, view.to_act)}
              <input type="checkbox" class="tick" checked={ticked.includes(p.id)} aria-label="Move {text.long}" onchange={() => ontoggle?.(p.id)} />
            {:else}
              <span class="tick"></span>
            {/if}
            <span class="abbr">{text.short}{#if p.shell}<span class="shell" data-testid="shell" title="A shell: too few of its units attached or too little TOE left, it stacks one level smaller (9.26)">shell</span>{/if}</span>
            <span class="name">{name.text}{#if name.sup}<sup title="Engineering capability">{name.sup}</sup>{/if}</span>
            <span class="facts">
              {sideName(p.side)} · {p.unit_type ?? glyphFor(p.kind, p.unit_type)}
              {#if p.kind !== "supply-unit" && p.kind !== "dummy-supply-unit"}
                · TOE {shown(p.toe)} · CPA {p.cpa ?? "–"}{#if p.rommel_cpa}{" "}<span data-testid="rommel-cpa" title="With Rommel since the OpStage began: CPA +{p.rommel_cpa} while it stays with him (31.0, R-137)">+{p.rommel_cpa}</span>{/if}{#if p.cp_spent} · <strong data-testid="spent">{p.cp_spent} CP spent</strong>{/if} · morale {shown(p.morale)} · cohesion {shown(p.cohesion?.level)}
                {@const attached = attachedStock(view, p.id)}
                {#if attached}
                  · <strong data-testid="hq-truck-stock" data-piece={p.id}>HQ trucks · {attached.light} light · {attached.medium} medium · {attached.heavy} heavy</strong>
                {/if}
                {#if view.starting_loads?.[p.id]}
                  {@const load = view.starting_loads[p.id]}
                  <strong data-testid="carried-stock"> · On board · {load.ammo} ammo · {load.fuel} fuel</strong>
                {/if}
                {#if p.breakdown_halves}
                  · <span data-testid="breakdown-points" title="Breakdown points this OpStage (21.2x)">BP {p.breakdown_halves / 2}</span>
                {/if}
              {:else}
                {@const receiver = receiverAt(view, p.id)}
                {#if loadLabel(p)} · <span data-testid="load">{loadLabel(p)}</span>{/if}
                {#if receiver}
                  · <strong data-testid="supply-transport-held" data-piece={p.id}>{receiver} transport</strong>
                {/if}
              {/if}
              {#each markers(p, view) as m (m)}
                <span class="marker {m}">{m.replace("-", " ")}</span>
              {/each}
              {#if p.attached_to && view.pieces[p.attached_to]}
                · <span data-testid="attached">attached to {label(view.pieces[p.attached_to]).short}</span>
              {/if}
            </span>
            {#if onorder && takeBack.includes(p.id) && view.pending && "set-up" in view.pending}
              {@const first = view.pieces[returnFirst[p.id]]}
              {#if first}
                <button type="button" class="return find" data-find={first.id}
                  title="The tanks need an Italian infantry division HQ here (§62.41)"
                  onclick={e => findReturn(e.currentTarget, first.id)}>Find {label(first).long} to return first ↓</button>
              {:else}
                <button type="button" class="return" data-order="unplace" title="Take it back to place again (59.2)" onclick={() => onorder({ unplace: { piece: p.id } })}>Take back</button>
              {/if}
            {/if}
            {#if onorder}
              {@const order = attachmentOrder(view, p)}
              {#if order}
                <button type="button" class="attach" data-order={"detach" in order ? "detach" : "attach"}
                  aria-label={("detach" in order ? "Detach" : "Rejoin "+label(view.pieces[order.attach.to]).short)+" · 1 CP each · "+label(p).long}
                  title="A CP from the unit and its parent (19.4x)" onclick={() => onorder(order)}>
                  {#if "detach" in order}Detach{:else}Rejoin {label(view.pieces[order.attach.to]).short}{/if} · 1 CP each
                </button>
              {/if}
              {#each attachElsewhereOrders(view, p) as other (other.attach.to)}
                <button type="button" class="attach" data-order="attach-elsewhere" data-to={other.attach.to} title="Not its own parent: 2 CP each, within the parent's limits (19.4x, 19.5)" onclick={() => onorder(other)}>Attach to {label(view.pieces[other.attach.to]).short}</button>
              {/each}
              {@const reassign = reassignOrder(view, p)}
              {#if reassign}
                <button type="button" class="attach" data-order="reassign" title="Take a free slot of the parent it is attached to (19.2x)" onclick={() => onorder(reassign)}>Reassign</button>
              {/if}
              {#each shiftOrders(view, p) as s (s["shift-parent"].to ?? "")}
                {@const to = s["shift-parent"].to}
                <button type="button" class="attach" data-order="shift-parent" data-to={to ?? ""} title="The change of parent its O/A notes date to this month, now or never; attached to the new parent, with a free slot (19.24)" onclick={() => onorder(s)}>{to ? `Shift to ${view.pieces[to] ? label(view.pieces[to]).short : to}` : "Shift to independent"}</button>
              {/each}
              {@const lossOrder = lossOrderDraft(view, p)}
              {#if lossOrder?.length === 1}
                {@const weapon = lossOrder[0]}
                {@const set = p.loss_order?.includes(weapon)}
                <span class="loss-order" data-testid="loss-order">
                  <button type="button" aria-pressed={!!set} data-order={set ? "clear-loss-order" : "set-loss-order"}
                    title="Staff can take losses here before unlisted points elsewhere in this stack. Click again to clear."
                    onclick={() => {
                      delete lossDrafts[p.id];
                      onorder({ "set-loss-order": { piece: p.id, weapons: set ? [] : [weapon] } });
                    }}>{set ? "✓ Lose first" : "Lose first"} · {weapon}</button>
                </span>
              {:else if lossOrder}
                {@const draft = lossDrafts[p.id] ?? lossOrder}
                <span class="loss-order" data-testid="loss-order" title="Which weapon points go first when the unit loses TOE points; past the list the engine picks (12.45, 14.4x, 15.83)">
                  Losses first:
                  {#each draft as w, i (w)}
                    {#if i > 0}<button type="button" class="raise" aria-label="Lose {w} before {draft[i - 1]}" onclick={() => (lossDrafts[p.id] = raise(draft, i))}>‹</button>{/if}<span class="entry" data-weapon={w}>{w}</span>
                  {/each}
                  <button type="button" data-order="set-loss-order" onclick={() => onorder({ "set-loss-order": { piece: p.id, weapons: draft } })}>Set</button>
                  {#if (p.loss_order ?? []).length > 0}
                    <button type="button" data-order="clear-loss-order" title="Return to the standard loss allocation" onclick={() => { delete lossDrafts[p.id]; onorder({ "set-loss-order": { piece: p.id, weapons: [] } }); }}>Clear</button>
                  {/if}
                </span>
              {/if}
              {#if view.voluntary_options?.withdrawable.includes(p.id)}
                <button type="button" class="attach" data-order="withdraw-voluntarily" title="Leave the game from Cairo or Alexandria: half a point a whole Game-Turn away, at most three; bringing it back costs two (20.9, 64.75)" onclick={() => onorder({ "withdraw-voluntarily": { piece: p.id } })}>Withdraw (64.75)</button>
              {/if}
              {@const swaps = swapOrders(view, p)}
              {#if swaps.length > 0}
                <select class="attach" data-order="swap-battalions" aria-label="Swap brigades with" title="Trade brigades with a battalion standing alone; each brigade must keep its slots (19.2x)" value="" onchange={(e) => { const i = Number((e.target as HTMLSelectElement).value); (e.target as HTMLSelectElement).value = ""; if (swaps[i]) onorder(swaps[i]); }}>
                  <option value="" disabled>Swap brigade with…</option>
                  {#each swaps as s, i (s["swap-battalions"].with)}
                    {@const q = view.pieces[s["swap-battalions"].with]}
                    <option value={i} data-with={q.id}>{label(q).short} ({q.parent ? (view.pieces[q.parent] ? label(view.pieces[q.parent]).short : q.parent) : "independent"})</option>
                  {/each}
                </select>
              {/if}
            {/if}
          </li>
        {/each}
      </ol>
    {/if}
  {:else}
    <p class="empty">Click a hex to see what is in it.</p>
  {/if}
</section>

<style>
  .panel {
    font: 14px/1.35 system-ui, sans-serif;
    color: #1b1b1b;
  }
  h2 {
    margin: 0 0 0.4rem;
    font-size: 15px;
    display: flex;
    gap: 0.6rem;
    align-items: baseline;
  }
  .hex {
    font-variant-numeric: tabular-nums;
    font-weight: 700;
  }
  .stack-picker {
    display:flex; gap:5px; align-items:center; flex-wrap:wrap;
    margin-bottom:7px; font-size:14px;
  }
  .stack-picker span {margin-right:auto}
  .stack-picker button {
    padding:5px 8px; border:1px solid #917343; background:#fff9eb;
    color:#12394e; border-radius:3px; font:inherit; cursor:pointer
  }
  .stack-picker button:hover:enabled {background:#f6da9b}
  .stack-picker button:disabled {opacity:.58;cursor:default}
  .terrain {
    color: #555;
    font-weight: 400;
  }
  .motorisation {
    margin: 0 0 0.3rem;
    font-size: 12px;
    color: #555;
  }
  .repaired {
    margin: 0 0 0.3rem;
    font-size: 12px;
    color: #1f4d3a;
  }
  .repaired input,
  .guard-orders {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    margin: 8px 0;
  }
  /* Leave room inside the scroll target for the “More below” hint. */
  .guard-orders {
    margin-bottom: 0;
    padding-bottom: 24px;
  }
  .guard-orders label {
    display: grid;
    min-width: 0;
    gap: 3px;
    font-size: 14px;
    font-weight: 600;
  }
  .guard-orders :is(select, input, button) {
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    min-height: 44px;
    font: inherit;
    border: 1px solid #756189;
    border-radius: 4px;
    padding: 4px 6px;
  }
  .guard-orders .guard-alert {
    grid-column: 1 / -1;
    margin: 0;
  }
  .guard-orders button {
    color: #fff9ed;
    background: #433452;
    font-weight: 600;
    cursor: pointer;
  }
  .guard-orders button[data-order="release-guards"] {
    color: #433452;
    background: #fbf8ff;
  }
  .guard-orders button:disabled {
    opacity: 0.6;
    cursor: default;
  }
  .guard-alert {
    margin: 0 0 8px;
    color: #832f16;
    font-size: 14px;
    font-weight: 600;
  }
  .guarding input {
    width: 3rem;
  }
  .guarding {
    margin: 0 0 0.3rem;
    font-size: 12px;
  }
  .loss-order {
    display: block;
    font-size: 12px;
  }
  .loss-order .entry {
    padding: 0 0.2rem;
  }
  .loss-order .raise {
    padding: 0 0.25rem;
  }
  .prisoners {
    margin: 0 0 0.3rem;
    font-size: 12px;
    color: #5b3f80;
  }
  .wreck {
    margin: 0 0 0.3rem;
    font-size: 12px;
    color: #7a3b16;
  }
  .empty {
    margin: 0;
    color: #666;
  }
  ol {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .piece {
    padding: 0.3rem 0.4rem;
    border-left: 4px solid;
    margin-bottom: 0.25rem;
    background: #fbf8f0;
    display: grid;
    grid-template-columns: auto auto 1fr;
    gap: 0 0.5rem;
  }
  .return {
    grid-column: 2 / -1;
    justify-self: start;
    margin-top: 0.2rem;
    padding: 0.15rem 0.5rem;
    color: #243f3a;
    background: #f7eed5;
    border: 1px solid #a19471;
    border-radius: 3px;
    font: inherit;
    cursor: pointer;
  }
  .return.find { background: #ffedbe; color: #65380d; border-color: #b37c30; }
  .return:focus, .return:hover { outline: 2px solid #226461; outline-offset: 1px; }
  .attach {
    grid-column: 2 / -1;
    justify-self: start;
    margin-top: 0.2rem;
    font-size: 12px;
  }
  .shell {
    margin-left: 0.3rem;
    padding: 0 0.25rem;
    border: 1px solid #8a6d1f;
    border-radius: 3px;
    font-size: 10px;
    font-weight: 400;
    color: #8a6d1f;
    text-transform: uppercase;
  }
  .piece.ticked {
    background: #e6f4f1;
  }
  .tick {
    margin: 0;
    width: 15px;
    align-self: center;
  }
  .piece.side-axis { border-color: #7a2e1f; }
  .piece.side-cw { border-color: #1f3a5f; }
  .abbr {
    font-weight: 700;
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .facts {
    grid-column: 2 / -1;
    color: #555;
    font-size: 12px;
  }
  .marker {
    display: inline-block;
    margin-left: 0.3rem;
    padding: 0 0.3rem;
    border-radius: 3px;
    color: #fff;
    background: #555;
  }
  .marker.reserve-I, .marker.reserve-II { background: #b8860b; }
  .marker.contact { background: #e07b00; }
  .marker.engaged { background: #b3261e; }
  .marker.forward { background: #2e7d32; }
  .marker.hidden { background: #6a1b9a; }
</style>
