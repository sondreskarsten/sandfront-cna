<script lang="ts">
  // One panel per `Pending` variant (spec, *Interrupts*), switched
  // exhaustively through `pendingKind`: the ZOC declaration ticks the
  // hexes asked about; the reaction ticks the eligible pieces (the move
  // panel and overlay then take over) or passes; the three sealed steps
  // are `SealedPanel`'s, remounted for each side and step; retreat
  // before assault picks a stack and a shaded hex, or passes; a forced
  // retreat shows the order and its pieces, a shaded hex answers it, or
  // Pass with what the engine's preview says it does.
  import { label } from "./counters";
  import { pendingKind, pendingTitle, zocQuestion } from "./pending";
  import { passConsequence, retreatOrderWords } from "./sealed";
  import SealedPanel from "./SealedPanel.svelte";
  import type { PreviewResult, HexId, Illegal, Order, PieceId, Reach, SealedOptions, View } from "./types";

  let {
    view,
    ticked,
    ontoggle,
    onorder,
    sealed = null,
    editingAssignments = $bindable(false),
    locate,
    reaches = [],
    pass = null,
    defaultLosses = false,
  }: {
    view: View;
    ticked: PieceId[];
    ontoggle: (id: PieceId) => void;
    onorder: (o: Order) => void;
    /** The engine's options for the pending sealed step, for the side to act. */
    sealed?: { ok: SealedOptions } | { ok: null; illegal: Illegal } | null;
    editingAssignments?: boolean;
    locate?: (hex: HexId) => void;
    /** The hexes the ticked stack may retreat to, for the counts. */
    reaches?: Reach[];
    /** The engine's preview of Pass while a forced retreat is pending. */
    pass?: PreviewResult | null;
    defaultLosses?: boolean;
  } = $props();

  const pending = $derived(view.pending!);
  const kind = $derived(pendingKind(pending));
  let panel: SealedPanel | undefined = $state();
  export function editAssignments(order: Order) { panel?.editAssignments(order); }
  export function focusAssignments() { panel?.focusAssignments(); }

  /** The ZOC ticks: every hex asked about starts as exerting, the usual answer. */
  let exerting: HexId[] = $state([]);
  let askedAbout = "";
  $effect(() => {
    if ("declare-zoc" in pending) {
      const key = pending["declare-zoc"].hexes.join(",");
      if (key !== askedAbout) {
        askedAbout = key;
        exerting = [...pending["declare-zoc"].hexes];
      }
    }
  });
  function toggleHex(h: HexId) {
    exerting = exerting.includes(h) ? exerting.filter((x) => x !== h) : [...exerting, h];
  }
  /** The damage laid on each ship in harbour, starting from the usual spread. */
  let hits: Record<PieceId, number> = $state({});
  $effect(() => {
    hits = "harbour-damage" in pending ? { ...(view.harbour?.usual ?? {}) } : {};
  });
  const laid = $derived(Object.values(hits).reduce((n, x) => n + x, 0));
  const spread = () => Object.fromEntries(Object.entries(hits).filter(([, n]) => n > 0));
  /** The points given up of each option, starting from the usual pick. */
  let lost: number[] = $state([]);
  const offer = $derived("losses" in pending ? pending.losses.ask : null);
  $effect(() => {
    lost = (offer?.options ?? []).map((o) => offer?.usual?.find((u) => u.piece === o.piece && u.weapon === o.weapon && u.rate === o.rate)?.points ?? 0);
  });
  const absorbed = $derived((offer?.options ?? []).reduce((n, o, i) => n + o.rate * (lost[i] ?? 0), 0));
  const removed = $derived(lost.reduce((n, points) => n + (points ?? 0), 0));
  const lossError = $derived.by(() => {
    if (!offer?.options) return "";
    const options = offer.options;
    if (options.some((o,i) => !Number.isInteger(lost[i]) || lost[i] < 0 || lost[i] > o.points))
      return "Use whole points between zero and the available strength.";
    for (const [piece, limit] of Object.entries(offer.limits ?? {})) {
      const n = options.reduce((sum, o, i) => sum + (o.piece === piece ? lost[i] : 0), 0);
      if (n > limit) return `${name(piece)} can lose at most ${limit} in total.`;
    }
    if (offer.halftracks) {
      const [limit, indices] = offer.halftracks;
      if (indices.reduce((sum,i) => sum + lost[i], 0) > limit)
        return `At most ${limit} halftrack points can be removed here.`;
    }
    return "";
  });
  /** The strength told of each unit a patrol asks about, and of a dummy tank formation under a borrowed name. */
  let told: Record<PieceId, number> = $state({});
  let alias: PieceId = $state("");
  let aliasToe = $state(0);
  $effect(() => {
    const q = view.patrol_question;
    told = Object.fromEntries((q?.units ?? []).slice(0, q?.least ?? 0).map((u) => [u.piece, u.toe]));
    alias = "";
  });
  const toldCount = $derived(Object.keys(told).length + (alias ? 1 : 0));
  function tell(id: PieceId, toe: number) {
    const { [id]: was, ...rest } = told;
    told = was === undefined ? { ...told, [id]: toe } : rest;
  }
  const description = () => ({
    units: Object.entries(told).map(([piece, toe]) => ({ piece, toe })),
    ...(alias ? { dummy: { piece: alias, toe: aliasToe } } : {}),
  });
  const name = (id: PieceId) => (view.pieces[id] ? label(view.pieces[id]).long : id);
</script>

{#if kind !== "set-up"}
  <section class="panel kind-{kind}" data-testid="pending" data-kind={kind}>
    <h2>{pendingTitle(pending)}</h2>
    {#if "declare-zoc" in pending}
      {@const d = pending["declare-zoc"]}
      <p>{zocQuestion(d)}</p>
      {#if !d.at_start}
        <p>The enemy has stopped before entering the hex. Clear a box to withhold control there. The moving side can then choose a route again.</p>
      {/if}
      <ul class="hexes">
        {#each d.hexes as h (h)}
          <li>
            <label><input type="checkbox" data-hex={h} checked={exerting.includes(h)} onchange={() => toggleHex(h)} /> {h} exerts a ZOC</label>
          </li>
        {/each}
      </ul>
      <p class="buttons"><button type="button" data-order="declare-zoc" onclick={() => onorder({ "declare-zoc": { exerting } })}>Declare</button></p>
    {:else if "reaction" in pending}
      {@const d = pending.reaction}
      <p>An enemy moved next to {d.eligible.length === 1 ? "this unit" : "these units"}. {ticked.length ? "Click a shaded hex to move your selection." : "Choose who should react to see possible moves."}</p>
      <ul class="pieces">
        {#each d.eligible as id (id)}
          <li data-unit={id}>
            <label><input type="checkbox" checked={ticked.includes(id)} onchange={() => ontoggle(id)} /> {name(id)}</label>
          </li>
        {/each}
      </ul>
      <p class="buttons"><button type="button" data-order="pass" onclick={() => onorder("pass")}>Stay in place · End reaction</button></p>
    {:else if "sealed" in pending}
      {#if sealed}
        {#key `${view.to_act}:${pending.sealed.step}`}
          <SealedPanel bind:this={panel} {view} options={sealed} {onorder} bind:editingAssignments {locate} />
        {/key}
      {/if}
    {:else if "retreat-before-assault" in pending}
      <p>Before the assault you may pull stacks back (13.2x): click one of your stacks, tick the pieces, then click a shaded hex. A stack next to no enemy combat unit goes one hex, or further for 4 CP at most (13.22). Pass ends the step.</p>
      {#if ticked.length > 0}
        <p class="count" data-testid="retreat-count">{reaches.length} hex{reaches.length === 1 ? "" : "es"} to retreat to for the {ticked.length} ticked.</p>
      {/if}
      <p class="buttons"><button type="button" data-order="pass" onclick={() => onorder("pass")}>Pass: no (more) retreat</button></p>
    {:else if "forced-retreat" in pending}
      {@const d = pending["forced-retreat"]}
      <p data-testid="retreat-order">{retreatOrderWords(d, view)}</p>
      <ul class="pieces">
        {#each d.pieces as id (id)}
          <li data-unit={id}>{name(id)}</li>
        {/each}
      </ul>
      <p class="count" data-testid="retreat-count">
        {#if reaches.length}
          Choose one of {reaches.length} shaded destination{reaches.length === 1 ? "" : "s"}.
          {#if reaches.some((r) => r.short > 0)}
            {d.reason === "rommel-alone" ? "Amber marks short routes. Check for enemy control." : "Amber marks a short retreat. Each missing hex costs 10% of raw points."}
          {/if}
        {:else}
          No retreat destination shown. Check the order and the effect of standing.
        {/if}
      </p>
      {#if pass}
        {@const c = passConsequence(pass, name, d, view.combined, defaultLosses)}
        <p class="consequence" data-testid="pass-consequence">{c.text}</p>
        <p class="buttons"><button type="button" data-order="pass" disabled={"illegal" in pass} onclick={() => onorder("pass")}>{c.button}</button></p>
      {/if}
    {:else if "fleet-strike" in pending}
      <p>You may strike at the ships in Alexandria harbour this OpStage, once a stage, or keep the strike for later (32.73).</p>
      <p class="buttons">
        <button type="button" data-order="strike-fleet" onclick={() => onorder("strike-fleet")}>Strike</button>
        <button type="button" data-order="pass" onclick={() => onorder("pass")}>Keep the strike</button>
      </p>
    {:else if "harbour-damage" in pending}
      {@const d = pending["harbour-damage"]}
      <p>Spread {d.points} damage point{d.points === 1 ? "" : "s"} over the ships in Alexandria harbour as you like (30.46, 32.74).</p>
      <ul class="pieces">
        {#each Object.entries(view.harbour?.guns ?? {}) as [id, guns] (id)}
          <li data-unit={id}>
            <label><input type="number" min="0" max={guns} value={hits[id] ?? 0} onchange={(e) => (hits = { ...hits, [id]: Number(e.currentTarget.value) })} /> {name(id)}, guns {guns}</label>
          </li>
        {/each}
      </ul>
      <p class="buttons"><button type="button" data-order="spread-harbour-damage" disabled={laid !== d.points} onclick={() => onorder({ "spread-harbour-damage": { hits: spread() } })}>Lay {laid} of {d.points}</button></p>
    {:else if "losses" in pending}
      {@const d = pending.losses.ask}
      <p>Absorb at least <strong>{d.needed} damage</strong>. Choose how many strength points each unit loses.</p>
      {#if d.options}
        <ul class="pieces loss-list">
          {#each d.options as o, i (i)}
            {@const qty = lost[i] ?? 0}
            <li data-unit={o.piece}>
              <label>
                <span><strong>{name(o.piece)}</strong>{o.weapon ? " · "+o.weapon : ""}
                  <span class="loss-note">{o.points} available · {o.rate} damage per point</span>
                </span>
                <input type="number" inputmode="numeric" aria-label={"Remove points from "+name(o.piece)+(o.weapon ? " · "+o.weapon : "")}
                  min="0" max={o.points} bind:value={lost[i]} />
              </label>
              {#if Number.isInteger(qty) && qty > 0 && qty <= o.points}
                <span class="loss-note loss-calc">{o.points - qty} left · {qty} × {o.rate} absorbs {qty * o.rate}</span>
              {/if}
            </li>
          {/each}
        </ul>
        <div class="loss-tally" role="status" data-testid="loss-tally">
          {#if lossError}<strong>{lossError}</strong>
          {:else}
            <strong>Remove {removed} strength · absorb {absorbed} damage</strong>
            {#if absorbed < d.needed}<span class="loss-note">Absorb {d.needed - absorbed} more to confirm.</span>
            {:else if absorbed > d.needed}<span class="loss-note">{absorbed - d.needed} above the target. Only whole points can be removed.</span>
            {:else}<span class="loss-note">Exactly covers the damage.</span>{/if}
          {/if}
        </div>
        <p class="buttons loss-buttons">
          <button type="button" data-order="take-losses" disabled={absorbed < d.needed || !!lossError} onclick={() => onorder({ "take-losses": { losses: d.options!.map((o, i) => ({ ...o, points: lost[i] ?? 0 })).filter((o) => o.points > 0) } })}>Confirm losses</button>
          <button type="button" data-order="pass" onclick={() => onorder("pass")}>Use default losses</button>
        </p>
      {/if}
    {:else if "patrol-report" in pending}
      {@const q = view.patrol_question}
      {#if q}
        <p>A patrol looks into {pending["patrol-report"].report.target}. Tell it of {q.least === q.most ? q.least : `${q.least} to ${q.most}`} unit{q.most === 1 ? "" : "s"}, each strength within two points of the true one (16.5x).</p>
        <ul class="pieces">
          {#each q.units as u (u.piece)}
            <li data-unit={u.piece}>
              <label><input type="checkbox" checked={u.piece in told} onchange={() => tell(u.piece, u.toe)} /> {name(u.piece)}, {u.toe} TOE</label>
              {#if u.piece in told}
                <input type="number" aria-label="Strength told" min={Math.max(0, u.toe - 2)} max={u.toe + 2} value={told[u.piece]} onchange={(e) => (told = { ...told, [u.piece]: Number(e.currentTarget.value) })} />
              {/if}
            </li>
          {/each}
        </ul>
        {#if q.dummy_names?.length}
          <p>
            <label>The dummy tank formation passes for <select bind:value={alias}><option value="">nothing</option>{#each q.dummy_names as id (id)}<option value={id}>{name(id)}</option>{/each}</select></label>
            {#if alias}<input type="number" aria-label="Strength of the dummy" min="0" bind:value={aliasToe} />{/if}
          </p>
        {/if}
        <p class="buttons"><button type="button" data-order="describe-to-patrol" disabled={toldCount < q.least || toldCount > q.most} onclick={() => onorder({ "describe-to-patrol": description() })}>Tell of {toldCount}</button></p>
      {/if}
    {:else if "patrol-loss" in pending}
      {@const d = pending["patrol-loss"]}
      <p>The patrol costs you {d.report.objective_killed + d.report.objective_captured} TOE point{d.report.objective_killed + d.report.objective_captured === 1 ? "" : "s"} in {d.report.target}. Choose the unit that loses (16.34).</p>
      <p class="buttons">
        {#each d.pieces ?? [] as id (id)}
          <button type="button" data-order="take-patrol-loss" data-unit={id} onclick={() => onorder({ "take-patrol-loss": { piece: id } })}>{name(id)}</button>
        {/each}
      </p>
    {/if}
  </section>
{/if}

<style>
  .panel {
    font: 14px/1.35 system-ui, sans-serif;
    color: #1b1b1b;
    padding: 0.5rem 0.6rem;
    margin-bottom: 0.6rem;
    background: #fff4d6;
    border: 1px solid #e9c46a;
    border-radius: 4px;
  }
  h2 {
    margin: 0 0 0.3rem;
    font-size: 15px;
  }
  p {
    margin: 0 0 0.3rem;
  }
  ul {
    margin: 0 0 0.3rem;
    padding: 0;
    list-style: none;
  }
  li {
    padding: 0.1rem 0;
  }
  .loss-list li { padding: 6px 0; border-top: 1px solid #c9b78d; }
  .loss-list label { display: flex; justify-content: space-between; align-items: center; gap: 6px; }
  .loss-list input { font: inherit; width: 54px; min-height: 44px; box-sizing: border-box; padding: 5px; }
  .loss-note { display: block; font-size: 13px; line-height: 1.4; }
  .loss-calc { color: #075046; font-weight: 600; }
  .loss-tally { background: #e7dfc1; color: #102f39; padding: 8px; margin-bottom: 8px; border-left: 3px solid #29695d; }
  .loss-buttons { display: flex; gap: 6px; flex-wrap: wrap; }
  :global(#app) .loss-buttons button { min-height: 44px; }
  .loss-buttons button:disabled { opacity: .55; cursor: default; }
  .hexes label {
    font-variant-numeric: tabular-nums;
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
  .count {
    color: #444;
  }
  .consequence {
    color: #7a3e00;
  }
</style>
