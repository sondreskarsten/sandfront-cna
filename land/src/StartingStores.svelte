<script lang="ts">
  import type { View, Order, HexId, StartingTrucks } from "./types";
  import { convoyLoad, withinAllocation } from "./supply-transport";
  import { hqSites, receivingConvoy } from "./attached-trucks";
  import { label } from "./counters";
  let { view, active = $bindable(false), hex, locate, check, send }: {
    view: View;
    active: boolean;
    hex: HexId | null;
    locate: (h: HexId) => void;
    check: (order: Order) => Promise<string | null>;
    send: (order: Order) => Promise<boolean>;
  } = $props();

  type Mode = "ride" | "supply" | "trucks";
  let mode = $state<Mode>("ride");
  let trucks = $state<StartingTrucks>({ light: 0, medium: 0, heavy: 0 });
  let rider = $state("");
  let pool = $state(0);
  let ammo = $state(0);
  let fuel = $state(0);
  let pending = $state(false);
  const groups = $derived(view.starting_options ?? []);
  const depots = $derived((view.starting_supply_options ?? []).filter(d => d.example && d.remaining >= d.cost));
  const unit = $derived(groups.find(x => x.piece === rider));
  const site = $derived(depots.find(x => x.pool === pool));
  const allocations = $derived(view.starting_truck_options ?? []);
  const allocation = $derived(allocations.find(x => x.pool === pool));
  const legalLoad = $derived(allocation && withinAllocation(trucks, allocation.remaining));
  const hqs = $derived(hqSites(view));
  const selectedHQ = $derived(hqs.find(h => h.hex === hex));
  const cargo = $derived(ammo + Math.ceil(fuel / 3));
  const free = $derived((unit?.spare ?? 0) - cargo);
  const valid = $derived([ammo, fuel].every(x => Number.isSafeInteger(x) && x >= 0) && free >= 0);
  const order: Order | null = $derived(!active ? null : mode === "ride"
    ? unit && valid ? {"load-starting-points": { piece: unit.piece, ammo, fuel }} : null
    : mode === "trucks" ? legalLoad && hex ? {"place-starting-trucks": { pool, hex, trucks: { ...trucks } }} : null
    : site && hex ? {"create-starting-supply": { pool: site.pool, hex }} : null);
  let checked = $state.raw<Order | null>(null);
  let refusal = $state<string | null>(null);
  $effect(() => {
    const candidate = order;
    checked = null;
    refusal = null;
    if (!candidate) return;
    let live = true;
    check(candidate).then(reason => {
      if (live) { refusal = reason; checked = candidate; }
    }).catch(() => { if (live) refusal = "Unable to check this order."; });
    return () => { live = false; };
  });
  function selectUnit(piece: string) {
    rider = piece;
    ammo = 0;
    fuel = 0;
    const selected = groups.find(x => x.piece === piece);
    if (selected) locate(selected.hex);
  }
  export function selectAt(h: HexId | null) {
    if (mode !== "ride") return false;
    const selected = groups.find(x => x.hex === h);
    if (selected && unit?.hex !== h) selectUnit(selected.piece);
    return true;
  }
  function selectPool(id: number) {
    pool = id;
    const selected = mode === "trucks" ? allocations.find(x => x.pool === id) : depots.find(x => x.pool === id);
    if (mode === "trucks" && allocation) trucks = convoyLoad(allocation.remaining);
    if (selected?.example) locate(selected.example);
  }
  function atHQ(site: HexId) {
    if (!allocation) return;
    trucks = receivingConvoy(allocation.remaining);
    locate(site);
  }
  function open(kind: Mode) {
    mode = kind;
    active = true;
    if (kind === "ride") selectUnit((groups.find(x => x.hex === hex) ?? groups[0]).piece);
    else selectPool(kind === "trucks" ? allocations[0].pool : depots[0].pool);
  }
  async function confirm() {
    if (!order || order !== checked || refusal || pending) return;
    pending = true;
    try { if (await send(order)) active = false; }
    finally { pending = false; }
  }
</script>

{#if !active}
  <div class="mobilise">
    {#if groups.length}
      <button data-testid="equip-unit" onclick={() => open("ride")}>Assign transport <span>{groups.length} available</span></button>
    {/if}
    {#if depots.length}
      <button data-testid="form-supply" onclick={() => open("supply")}>Form supply unit <span>{depots.length} {depots.length === 1 ? "pool" : "pools"}</span></button>
    {/if}
    {#if allocations.length}
      <button data-testid="stage-trucks" onclick={() => open("trucks")}>Stage trucks <span>{hqs.length ? "HQ transfers or supply" : "For existing supplies"}</span></button>
    {/if}
  </div>
{:else}
  <div class="kit" data-testid="starting-stores">
    <div class="bar"><strong>{mode === "ride" ? "Assign transport" : mode === "trucks" ? "Stage trucks" : "Form supply unit"}</strong>
      <button class="back" disabled={pending} onclick={() => active=false}>Cancel</button>
    </div>
    {#if mode === "ride" && unit}
      <select aria-label="Unit to equip" value={rider} onchange={e => selectUnit(e.currentTarget.value)}>
        {#each groups as g (g.piece)}
          <option value={g.piece}>{g.hex} · {view.pieces[g.piece].name}</option>
        {/each}
      </select>
      <div class="bar"><span>{unit.points} for troops</span><span>{unit.spare} spare points at {unit.hex}</span></div>
      {#if unit.spare}
        <div class="cargo">
          <label>Ammunition<input type="number" min="0" max={unit.spare} step="1" bind:value={ammo} /></label>
          <label>Fuel<input type="number" min="0" max={unit.spare*3} step="1" bind:value={fuel} /></label>
        </div>
        <div class="meter" aria-hidden="true">
          <i style:width={100*unit.points/(unit.points+unit.spare)+"%"}></i>
          <i class="ammunition" style:width={Math.max(0,100*(ammo||0)/(unit.points+unit.spare))+"%"}></i>
          <i class="petrol" style:width={Math.max(0,100*Math.ceil((fuel||0)/3)/(unit.points+unit.spare))+"%"}></i>
        </div>
        <p>Each spare point carries 1 ammunition or up to 3 fuel.</p>
      {:else}
        <p>The troops need every point. They can carry no extra supplies.</p>
      {/if}
    {:else if mode === "trucks" && allocation}
      <select aria-label="Truck allocation" value={String(pool)} onchange={e => selectPool(Number(e.currentTarget.value))}>
        {#each allocations as a (a.pool)}
          <option value={String(a.pool)}>{a.area} · {a.remaining.medium + a.remaining.heavy} usable points</option>
        {/each}
      </select>
      {#if hqs.length}
        <p>Stage one truck at an HQ to receive its trucks during organisation. Place a supply unit there to use them.</p>
        <div class="hq-sites">
          {#each hqs as h (h.hex)}
            <button type="button" class="site" data-testid="stage-at-hq" data-hex={h.hex} aria-pressed={h.hex === hex}
              onclick={() => atHQ(h.hex)}>{label(view.pieces[h.piece]).short} · {h.hex} ↗</button>
          {/each}
        </div>
        {#if selectedHQ}
          <p>{label(view.pieces[selectedHQ.piece]).long} holds {selectedHQ.trucks.medium} medium and {selectedHQ.trucks.heavy} heavy trucks. Release is a separate order.</p>
        {/if}
      {:else}
        <p>Place trucks at a supply unit. Assign them during organisation. A full unit needs 30 points and a dummy needs 6.</p>
      {/if}
      <div class="cargo">
        <label>Medium · {allocation.remaining.medium}<input type="number" min="0" max={allocation.remaining.medium} step="1" bind:value={trucks.medium} /></label>
        <label>Heavy · {allocation.remaining.heavy}<input type="number" min="0" max={allocation.remaining.heavy} step="1" bind:value={trucks.heavy} /></label>
      </div>
      {#if allocation.remaining.light}
        <details>
          <summary>Light trucks · {trucks.light || 0} staged · no carrying points</summary>
          <label>Light · {allocation.remaining.light}<input type="number" min="0" max={allocation.remaining.light} step="1" bind:value={trucks.light} /></label>
        </details>
      {/if}
      {#if legalLoad}
        <p>{trucks.medium + trucks.heavy} transport points here. {allocation.remaining.medium - trucks.medium} medium points left for new supply units.</p>
      {/if}
      {#if allocation.example}
        <button class="site" onclick={() => allocation?.example && locate(allocation.example)}>Return to suggested site · {allocation.example}</button>
      {/if}
    {:else if mode === "supply" && site}
      <select aria-label="Transport pool" value={String(pool)} onchange={e => selectPool(Number(e.currentTarget.value))}>
        {#each depots as d (d.pool)}
          <option value={String(d.pool)}>{d.area} · {d.remaining} medium points</option>
        {/each}
      </select>
      <div class="bar"><span>{site.cost} for supply</span><span>{site.remaining-site.cost} remain</span></div>
      <p>Choose a hex on the map. The new unit starts with {site.ammo} ammunition and {site.fuel} fuel.</p>
      <button class="site" onclick={() => selectPool(pool)}>Return to suggested site · {site.example}</button>
    {/if}
    <div class="balance" aria-live="polite">
      {#if refusal}<span class="problem">{refusal}</span>
      {:else if mode==="ride" && !valid}<span class="problem">Use whole amounts that fit the spare points.</span>
      {:else if mode==="trucks" && !legalLoad}<span class="problem">Choose at least one truck within this allocation.</span>
      {:else if !order}Choose a land hex.
      {:else if checked!==order}Checking order…
      {:else if mode==="ride"}{free} {free === 1 ? "point" : "points"} remain{free === 1 ? "s" : ""} at {unit?.hex}
      {:else}Ready at {hex}{/if}
    </div>
    <button class="sf-ochre" data-testid="commit-stores" disabled={pending || !order || checked!==order || !!refusal} onclick={confirm}>
      {mode==="ride" ? (cargo ? "Load and assign" : "Assign transport") : "Place at "+(hex ?? "site")}
    </button>
  </div>
{/if}
<style>
  .mobilise {display:grid;grid-template-columns:repeat(auto-fit,minmax(136px,1fr));gap:6px}
  .mobilise button,.kit {background:#122e40;border:1px solid #a89568;border-radius:4px;padding:10px;color:#ffe0a2;text-align:left}
  .mobilise button span {display:block;color:#f0f3e7;font-size:13px;font-weight:400}
  .kit {display:grid;gap:9px;color:#f8f1d9}
  .kit strong,.balance {color:#ffda92;font-weight:600}
  .kit select,.kit input {box-sizing:border-box;background:#fffaea;color:#102437;border:1px solid #f4cc78;width:100%;min-width:0;padding:7px;border-radius:3px}
  .bar {display:flex;align-items:center;justify-content:space-between;gap:8px}
  .bar span,.kit p {font-size:14px;line-height:1.36;margin:0}
  .kit .back,.kit .site {color:#fcf1cf;text-decoration:underline;text-underline-offset:3px;padding:4px}
  .hq-sites {display:flex;flex-wrap:wrap;gap:4px;max-height:8rem;overflow:auto}
  .hq-sites .site[aria-pressed="true"] {outline:1px solid #efb94e;outline-offset:-1px}
  .cargo {display:grid;grid-template-columns:1fr 1fr;gap:10px}
  .cargo label:first-child {color:#ffcf7b}
  .cargo label:last-child {color:#9be3e2}
  .cargo input {margin-top:4px}
  .meter {display:flex;height:8px;background:#061924;overflow:hidden;border-radius:3px}
  .meter i {background:#e4e5d4;flex-shrink:0}
  .meter .ammunition {background:#efb94e}
  .meter .petrol {background:#61c7c9}
  .kit .problem {color:#ffb79f}
  .kit .sf-ochre {padding:9px;font-size:15px}
</style>
