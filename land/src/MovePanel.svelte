<script lang="ts">
  // The movement panel (spec, *Moving*): what the ticked stack may do
  // now, from the engine's `reachable`; the assault toggle; the custom
  // path shift-clicks build; and the key to the overlay. The engine's
  // refusal is shown as it is when the stack cannot move at all.
  import { label } from "./counters";
  import { phaseReason } from "./clock";
  import MountedMoves from "./MountedMoves.svelte";
  import { attachmentOrder, cpLabel, OFF_MAP_PLACES } from "./moves";
  import { fuelSummary, sourceLabel, routeFuelText, supplyFuelDue } from "./supply";
  import { aboardAt, toggleAtStop, waitingAt, type RailStop } from "./rail";
  import type { HexId, Illegal, OffMapPlace, Order, PieceId, PreviewResult, Purpose, Reach, Side, View } from "./types";

  let {
    view,
    purpose,
    ticked,
    reaches,
    fuelGap,
    fuelSources = [],
    fuelPick = $bindable(null),
    hovered = null,
    refusal,
    assault = $bindable(false),
    custom,
    onMap,
    offMap,
    raid = null,
    dumps = [],
    onsend,
    onclear,
    onundo,
    onoffmap,
    checkTransfer,
    onorder,
    railStops = $bindable([]),
    stopping = $bindable(false),
  }: {
    view: View;
    purpose: Purpose;
    ticked: PieceId[];
    reaches: Reach[];
    fuelGap?: string;
    /** Abstract supply: the supply units that could pay the stack's fuel (32.17). */
    fuelSources?: PieceId[];
    /** The one the player picked to pay; null lets the engine take the nearest. */
    fuelPick?: PieceId | null;
    /** The hex under the pointer, for its CP and fuel. */
    hovered?: HexId | null;
    refusal: Illegal | null;
    assault?: boolean;
    custom: HexId[];
    /** The ticked stack stands on a hex: the overlay applies. */
    onMap: boolean;
    /** The ticked stack is in a box, in transit or where the road leaves the map: it may move off-map (8.8x). */
    offMap: boolean;
    /** The ticked raider, when the engine would take its raid on Rommel (27.6x). */
    raid?: PieceId | null;
    /** Enemy supply units the ticked raider may raid as dumps (27.55, R-149). */
    dumps?: { target: PieceId; hex: HexId }[];
    onsend: () => void;
    onclear: () => void;
    onundo: () => void;
    onoffmap: (to: OffMapPlace) => void;
    checkTransfer?: (side: Side, order: Order) => Promise<PreviewResult>;
    /** Attach or detach a ticked unit in a box, which has no stack panel (19.4x). */
    onorder?: (o: Order) => void;
    /** Phase J: the stops the run makes on its way (8.77, R-005). */
    railStops?: RailStop[];
    /** The next click on the line adds a stop. */
    stopping?: boolean;
  } = $props();

  // A visible counter may be attached, already at its destination, or
  // have spent this stage in transit. Check the exact group and discard
  // stale answers. Neither the preview events nor concealed rolls are read.
  let refused = $state.raw<Partial<Record<OffMapPlace,string>> | null>(null);
  $effect(() => {
    const side = view.to_act, preview = checkTransfer;
    refused = null;
    if (!side || !offMap || purpose !== "move" || !preview) return;
    const group = [...ticked];
    let live = true;
    const results: Partial<Record<OffMapPlace,string>> = {};
    void Promise.all(OFF_MAP_PLACES.map(async ({place}) => {
      const result = await preview(side, {"move-off-map": {pieces:group, to:place}});
      if ("illegal" in result) {
        const reason = phaseReason(result.illegal.reason, view.combined)
          .replace(/unit:[\w-]+(?::[\w-]+)*/g, id => view.pieces[id]?.side === side ? label(view.pieces[id]).long : id);
        results[place] = reason + " (§" + result.illegal.case + ")";
      }
    })).then(() => { if (live) refused = results; }, () => {
      // A failed preview does not establish an illegal order.
      if (live) refused = {};
    });
    return () => { live = false; };
  });
  const checking = $derived(!!checkTransfer && !refused);
  const limits = $derived([...new Set(Object.values(refused ?? {}))]);

  const TITLES: Record<Purpose, string> = { move: "Move", react: "Reaction move", "retreat-before-assault": "Retreat before assault", "forced-retreat": "Forced retreat", rail: "Rail" };
  const title = $derived(TITLES[purpose]);
  const shorts = $derived(reaches.filter((r) => r.short > 0).length);
  const zocStops = $derived(reaches.filter((r) => r.ends_in_zoc).length);
  const maybe = $derived(reaches.filter((r) => r.may_be_interrupted).length);
  const dearest = $derived(reaches.reduce((m, r) => Math.max(m, r.cp), 0));
  const fuel = $derived(fuelSummary(reaches));
  const supplyDue = $derived(supplyFuelDue(view, purpose, ticked));
  // The engine offers no move whose fuel nothing in range can pay
  // (32.22), so an empty overlay under abstract supply (loads in the
  // view) with no source in range says why.
  const dry = $derived(
    purpose === "move" && supplyDue === null &&
      reaches.length === 0 &&
      fuelSources.length === 0 &&
      Object.values(view.pieces).some((p) => p.load),
  );
  // The cheapest route to a hex is not a quote for a detour. Use the
  // published route only if every step matches, without probing hidden events.
  const traced = $derived(custom.length && purpose === "move" && !assault
    ? reaches.find(r => r.hex === custom.at(-1) && r.path.length === custom.length &&
        r.path.every((h,i) => h === custom[i])) : undefined);
  const under = $derived(custom.length ? traced : hovered ? reaches.find(r => r.hex === hovered) : undefined);
  let traceControls = $state<HTMLDivElement>();
  $effect(() => {
    if (!custom.length || !traceControls) return;
    const panel = traceControls.closest<HTMLElement>(".panels");
    if (!panel || panel.scrollHeight <= panel.clientHeight) return;
    // Leave room for the sticky More strip. Centre the last row if the
    // path itself is taller than the orders panel, without moving the map.
    const target = traceControls.offsetHeight + 32 > panel.clientHeight
      ? traceControls.querySelector(".buttons") ?? traceControls : traceControls;
    const box = target.getBoundingClientRect();
    panel.scrollTop += box.top - panel.getBoundingClientRect().top + (box.height - panel.clientHeight) / 2;
  });
  const nameOf = (id: PieceId) => (view.pieces[id] ? label(view.pieces[id]).short : id);
  /** Ticked units told of an enemy raider in the hex they still stand in (27.42): each may try to spot it. */
  const spotters = $derived(
    purpose !== "move"
      ? []
      : ticked.filter((id) => {
          const at = view.spot_chances?.[id], loc = view.pieces[id]?.location;
          return at !== undefined && typeof loc === "object" && "hex" in loc && loc.hex === at;
        }),
  );
  /** A rider's name: supply units all read "Supply", so theirs carries the counter's number. */
  const riderName = (id: PieceId) => {
    const p = view.pieces[id];
    return p && (p.kind === "supply-unit" || p.kind === "dummy-supply-unit") ? `Supply ${id.split(":").pop()}` : nameOf(id);
  };
</script>

<section class="panel" data-testid="move-panel" data-purpose={purpose}>
  <h2>{title} <span class="n">{ticked.length} piece{ticked.length === 1 ? "" : "s"} ticked</span></h2>
  {#if ticked.length === 0}
    <p class="hint">{purpose === "react" ? "Tick the pieces to react with." : purpose === "retreat-before-assault" ? "Click one of your stacks and tick the pieces to pull back." : "Click one of your stacks and tick the pieces to move."}</p>
  {:else if refusal}
    <p class="refusal" data-testid="move-refusal">Cannot move ({refusal.case}): {phaseReason(refusal.reason, view.combined)}</p>
  {:else if view.combined && fuelGap && !reaches.length}
    <p class="refusal" data-testid="fuel-gap">{fuelGap}</p>
  {:else if !onMap && !offMap}
    <p class="refusal" data-testid="move-refusal">The ticked pieces are not all in one place.</p>
  {:else if onMap}
    {#if purpose === "rail"}
      <p class="count" data-testid="reach-count">{reaches.length} hex{reaches.length === 1 ? "" : "es"} along the railway, no CP or fuel. Click one to go there.</p>
      <div class="stops" data-testid="rail-stops">
        {#each railStops as stop, i (stop.at)}
          {@const aboard = aboardAt(ticked, railStops, i)}
          {@const waiting = waitingAt(view, stop.at, ticked)}
          <div class="stop" data-stop={stop.at}>
            <p class="stop-title"><strong>Stop at {stop.at}</strong> <button type="button" class="link" data-stop-remove onclick={() => (railStops = railStops.filter((s) => s.at !== stop.at))}>remove</button></p>
            {#if aboard.length > 0}
              <p class="sub">Aboard: tick to set down here</p>
              {#each aboard as id (id)}
                <label><input type="checkbox" data-stop-off={id} checked={stop.off.includes(id)} onchange={() => (railStops = toggleAtStop(railStops, i, "off", id))} /> {riderName(id)}</label>
              {/each}
            {/if}
            {#if waiting.length > 0}
              <p class="sub">Waiting here: tick to take on</p>
              {#each waiting as id (id)}
                <label><input type="checkbox" data-stop-on={id} checked={stop.on.includes(id)} onchange={() => (railStops = toggleAtStop(railStops, i, "on", id))} /> {riderName(id)}</label>
              {/each}
            {/if}
          </div>
        {/each}
        {#if stopping}
          <p class="hint" data-testid="rail-stop-hint">Click a hex on the line to stop there (R-005).</p>
        {:else}
          <button type="button" data-testid="rail-add-stop" onclick={() => (stopping = true)}>Add a stop…</button>
        {/if}
      </div>
    {:else}
      <p class="count" data-testid="reach-count">{reaches.length} hex{reaches.length === 1 ? "" : "es"} reachable, up to {cpLabel(dearest)} CP. Click one to go there by the cheapest path.</p>
    {/if}
    {#if supplyDue !== null}
      <p class="fuel" data-testid="supply-move-fuel">
        {#if supplyDue}
          Supply transport · {supplyDue} fuel from this hex. Each supply unit pays once per stage (§32.24).
        {:else}
          Supply transport fuel paid for this stage.
        {/if}
      </p>
    {/if}
    {#if view.combined && fuel}
      {#if under?.fuel_source}
        {@const source = under.fuel_source}
        <div class="fuel quote" data-testid="move-fuel-source">
          <strong>{under.hex} · {under.fuel} fuel</strong>
          <div class="sources" aria-hidden="true">
            <i style:flex-grow={source.tank}></i><i style:flex-grow={source.dump}></i>
            {#each source.trucks as truck}<i style:flex-grow={truck.fuel}></i>{/each}
          </div>
          {routeFuelText(source, id => view.pieces[id]?.side === view.to_act ? label(view.pieces[id]).long : "first-line trucks")}
        </div>
      {:else}
        <p class="fuel">Fuel needed (§49.13) · {fuel}{#if under} · {under.fuel}{#if under.carrier_fuel} + {under.carrier_fuel} for carriers{/if} to {under.hex}{/if}. Drawn from the stack and local stocks.</p>
      {/if}
    {:else if dry && !view.combined}
      <p class="refusal" data-testid="fuel-none">No supply unit in range has fuel: a move that owes some is refused.</p>
    {:else if fuel}
      <div class="fuel" data-testid="fuel">
        <p>{supplyDue ? "Total with transport" : "Fuel owed (§32.22)"} · <span data-testid="fuel-owed">{fuel}</span>{#if under}, <span data-testid="fuel-hovered">{under.fuel} to {under.hex}</span>{/if}.</p>
        {#if purpose === "react" || (supplyDue && !fuelSources.length)}
          <span>Drawn automatically from eligible supplies.</span>
        {:else if fuelSources.length === 0}
          <p class="refusal" data-testid="fuel-none">No supply unit in range has fuel: a move that owes some is refused.</p>
        {:else}
          <label>
            Paid by
            <select bind:value={fuelPick} data-testid="fuel-from">
              <option value={null}>{supplyDue ? "automatic" : "the nearest in range"}</option>
              {#each fuelSources as id (id)}
                <option value={id}>{sourceLabel(view, id, nameOf)}</option>
              {/each}
            </select>
          </label>
        {/if}
      </div>
    {/if}
    {#if purpose === "move"}
      {@const selected = ticked.length === 1 && ticked[0] ? view.pieces[ticked[0]] : undefined}
      {#if selected?.mount && selected.side === view.to_act && !assault && !custom.length && onorder}
        {#key selected.id}
          <MountedMoves piece={selected} {reaches} issue={onorder} />
        {/key}
      {/if}
      <label class="assault">
        <input type="checkbox" bind:checked={assault} data-testid="assault" />
        Assault: the stack means to attack whoever it ends next to
      </label>
    {/if}
    <ul class="key">
      <li><span class="swatch reach"></span>reachable, CP in the hex</li>
      <li><span class="swatch dp"></span>earns DP (+n)</li>
      {#if zocStops > 0}<li><span class="swatch zoc"></span>enemy ZOC: the move ends there ({zocStops})</li>{/if}
      {#if maybe > 0}<li><span class="swatch maybe"></span>the engine may stop the stack short ({maybe})</li>{/if}
      {#if shorts > 0}<li><span class="swatch short"></span>short of the ordered distance ({shorts})</li>{/if}
    </ul>
  {/if}
  {#if raid && onorder}
    {@const piece = raid}
    <p class="buttons">
      <button type="button" data-testid="raid-rommel" title="10 CP and two dice on the Raid on Rommel Table (27.6x)" onclick={() => onorder({ "raid-rommel": { piece } })}>Raid Rommel</button>
    </p>
  {/if}
  {#if dumps.length > 0 && onorder && ticked.length === 1}
    {@const piece = ticked[0]}
    {#if piece}
      <p class="buttons" data-testid="raid-dumps">
        {#each dumps as d (d.target)}
          <button type="button" data-order="raid-dump" data-target={d.target} title="5 CP; one die, 1-2 burns 10 % of its ammunition and fuel; guards are got past first (27.55, R-149)" onclick={() => onorder({ "raid-dump": { piece, target: d.target } })}>Raid the dump at {d.hex}</button>
        {/each}
      </p>
    {/if}
  {/if}
  {#if spotters.length > 0 && onorder}
    <p class="buttons spot" data-testid="spot-tries">
      <span>An enemy raider is reported here (27.42):</span>
      {#each spotters as piece (piece)}
        <button type="button" data-order="try-spot" data-piece={piece} title="1 CP; one die per enemy raider in the hex, a 6 eliminates it; once a stage (27.43, 27.44)" onclick={() => onorder({ "try-spot": { piece } })}>Try to spot{ticked.length > 1 ? ` with ${nameOf(piece)}` : ""} (1 CP)</button>
      {/each}
    </p>
  {/if}
  {#if offMap && purpose === "move"}
    <div class="transfers" data-testid="off-map-moves">
      <p>Off-map, by the whole OpStage (8.8x), towards:</p>
      <p class="buttons">
        {#each OFF_MAP_PLACES as { place, name } (place)}
          <button type="button" data-to={place} disabled={checking || !!refused?.[place]}
            title={refused?.[place]} onclick={() => onoffmap(place)}>{name}</button>
        {/each}
      </p>
      {#if checking}
        <p role="status">Checking destinations…</p>
      {:else if limits.length}
        <div class="transfer-limits" data-testid="transfer-limits">
          {#each limits as reason}
            {@const names = OFF_MAP_PLACES.filter(row=>refused?.[row.place]===reason).map(row=>row.name)}
            <p>{#if names.length < OFF_MAP_PLACES.length}<strong>{names.join(", ")} · </strong>{/if}{reason}</p>
          {/each}
        </div>
      {/if}
      {#if onorder}
        <p class="buttons">
          {#each ticked as id (id)}
            {@const order = view.pieces[id] ? attachmentOrder(view, view.pieces[id]) : null}
            {#if order}
              <button type="button" data-order={"detach" in order ? "detach" : "attach"} data-unit={id} title="A CP from the unit and its parent (19.4x)" onclick={() => onorder(order)}>{"detach" in order ? "Detach" : "Attach"} {label(view.pieces[id]).short}</button>
            {/if}
          {/each}
        </p>
      {/if}
    </div>
  {/if}
  <div class="custom" data-testid="custom" bind:this={traceControls}>
    {#if custom.length > 0}
      <p><strong>Custom path · {custom.length} {custom.length===1?"step":"steps"}</strong></p>
      <p class="hexes">{custom.join(" → ")}</p>
      {#if traced}
        <p data-testid="trace-cost">Full route · {cpLabel(traced.cp)} CP · {supplyDue ?? traced.fuel} fuel{#if traced.carrier_fuel} + {traced.carrier_fuel} for carriers{/if}
          {#if traced.may_be_interrupted} · Contact can interrupt this move.{/if}
        </p>
      {:else}
        <p class="hint">No quote for this path. The engine checks it on Send.</p>
      {/if}
      <p class="buttons">
        <button type="button" onclick={onsend} data-testid="send-path">Send (Enter)</button>
        <button type="button" onclick={onundo} data-testid="undo-path">Undo last</button>
        <button type="button" onclick={onclear}>Clear (Esc)</button>
      </p>
    {:else if ticked.length > 0 && onMap && !refusal}
      <p class="hint">Shift-click hexes to build your own path (also the way onto a hex your own units hold, which a plain click selects); Enter sends it and the engine judges it.</p>
    {/if}
  </div>
</section>

<style>
  .panel {
    font: 14px/1.35 system-ui, sans-serif;
    color: #1b1b1b;
    padding: 0.5rem 0.6rem;
    margin-bottom: 0.6rem;
    background: #e6f4f1;
    border: 1px solid #8fc9bf;
    border-radius: 4px;
  }
  h2 {
    margin: 0 0 0.3rem;
    font-size: 15px;
  }
  .n {
    font-weight: 400;
    color: #666;
    margin-left: 0.3rem;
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
  .quote {line-height:1.4}
  .sources {display:flex;height:6px;border-radius:3px;overflow:hidden;margin:5px 0}
  .sources i {background:#b46323}
  .sources i:first-child {background:#136969}
  .sources i:nth-child(2) {background:#3b6183}
  .fuel {
    margin: 0.2rem 0 0.3rem;
  }
  .fuel select {
    font: inherit;
    max-width: 100%;
  }
  .stops {
    margin: 0.3rem 0 0.5rem;
  }
  .stop {
    border-left: 3px solid #1b6f66;
    padding: 0.1rem 0 0.2rem 0.5rem;
    margin: 0 0 0.4rem;
  }
  .stop p {
    margin: 0.1rem 0;
  }
  .stop .sub {
    font-size: 12px;
    color: #444;
  }
  .stop label {
    display: block;
  }
  .assault {
    display: block;
    margin: 0.2rem 0 0.4rem;
  }
  .key {
    list-style: none;
    margin: 0;
    padding: 0;
    font-size: 12px;
    color: #444;
  }
  .swatch {
    display: inline-block;
    width: 12px;
    height: 12px;
    margin-right: 0.4rem;
    vertical-align: -2px;
    background: rgba(42, 157, 143, 0.4);
    border: 1px solid #1b6f66;
  }
  .swatch.dp { border: 2px dashed #c0392b; }
  .swatch.zoc { background: rgba(224, 123, 0, 0.5); border: 2px solid #7a3e00; }
  .swatch.maybe { border: 2px dotted #1b6f66; }
  .swatch.short { background: rgba(255, 183, 3, 0.5); border: 2px dashed #c77700; }
  .custom {
    margin-top: 0.3rem;
  }
  .custom:has([data-testid="send-path"]) {
    border-left:3px solid #6a1b9a;
    padding:4px 6px 4px 9px;
    background:#fff9eb;
  }
  .custom:has([data-testid="send-path"]) p {margin:4px 0}
  .hexes {
    font-variant-numeric: tabular-nums;
    color: #6a1b9a;
  }
  .buttons button {
    font: inherit;
    margin: 0 0.3rem 0.3rem 0;
  }
  .custom .buttons {
    display:flex; flex-wrap:wrap; gap:5px;
  }
  .custom .buttons button {
    margin:0; padding:5px 8px; border:1px solid #826744; border-radius:3px;
    color:#193b48; background:#fff6dc; cursor:pointer;
  }
  .custom .buttons button:first-child {
    color:#fffaf0; background:#15534e; border-color:#103a3c; font-weight:700;
  }
  .custom .buttons button:hover {box-shadow:inset 0 0 0 2px #dfad61}
  .spot span {
    display: block;
    margin: 0.6rem 0 0.2rem;
  }
  .transfers {color: #1c3440}
  .transfers .buttons {display: flex; flex-wrap: wrap; gap: 5px;}
  .transfers .buttons button {
    padding: 6px 9px; margin: 0; background: #134361; color: #fff5dd;
    border: 1px solid #23485a; border-radius: 4px; font-weight: 600;
  }
  .transfers .buttons button:enabled:hover { background: #226580; }
  .transfers .buttons button:disabled {
    background: #e8dfca; color: #615848; border-color: #baac92; opacity: 1; cursor: default;
  }
  .transfer-limits { font-size: 14px; line-height: 1.35; color: #60321f; }
  .transfers {
    margin-top: 0.3rem;
    padding-top: 0.3rem;
    border-top: 1px solid #8fc9bf;
  }
</style>
