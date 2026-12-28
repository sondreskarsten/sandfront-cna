<script lang="ts">
  // The end of the game (spec, *End of game*): the engine's victory
  // report, each side's level, every condition it checked and the prose
  // ones it could not. Dismissable, so the final position stays
  // viewable; the app offers it again from a button.
  import { onMount } from "svelte";
  import { clockLine, sideName } from "./clock";
  import { label } from "./counters";
  import { placeName } from "./map";
  import { campaignScore } from "./campaignScore";
  import type { PieceId, View } from "./types";

  let { view, title, onclose }: { view: View; title: string; onclose: () => void } = $props();

  const report = $derived(view.over!);
  const tally = $derived(campaignScore(report));
  let dialog: HTMLDialogElement;
  onMount(() => dialog.showModal());
  const outcome = $derived(
    report.automatic ? "Automatic victory"
      : report.axis && report.cw ? "Both sides reached a victory level"
      : report.axis ? "Axis " + report.axis + " victory"
      : report.cw ? "Commonwealth " + report.cw + " victory"
      : tally && !tally.difference ? "Draw" : "Neither side reached a victory level"
  );
  const name = (id: PieceId) => (view.pieces[id] ? label(view.pieces[id]).long : id);
  const level = (l: string | null) => (l ? l[0].toUpperCase() + l.slice(1) : "No level");
  /** The hexes in brackets only where the objective's name does not already spell them out. */
  const hexNote = (c: { objective: string; hexes: string[]; any_hex: boolean }) => {
    const spelled = c.hexes.length === 1 ? c.hexes[0] : c.hexes.join(" ");
    if (c.objective === spelled) return c.any_hex ? "(any one)" : "";
    return `(${c.any_hex ? "any of " : ""}${c.hexes.join(", ")})`;
  };
</script>

<dialog bind:this={dialog} data-testid="end-dialog" aria-labelledby="end-title" oncancel={onclose}>
  <header>
    <div>
      <div class="eyebrow">{title} · Final report</div>
      <h2 id="end-title">{outcome}</h2>
      <p class="date">{clockLine(view)}</p>
    </div>
    <button type="button" class="dismiss" aria-label="Close final report" onclick={onclose}>×</button>
  </header>
  <section class="dialog">
    <div class="levels">
      <div class="level side-axis" data-level="axis"><span class="who">Axis</span><span class="what">{level(report.axis)}</span></div>
      <div class="level side-cw" data-level="cw"><span class="who">Commonwealth</span><span class="what">{level(report.cw)}</span></div>
    </div>
    {#if report.automatic}
      <p class="automatic" data-testid="automatic">{report.automatic}</p>
    {/if}
    {#if report.points}
      {#if tally}
        <section class="scores" data-testid="points" aria-label="Campaign points">
          {#each tally.scores as r (r.side)}
            <div class="score" data-side={r.side}>
              <div class="subtotal"><strong>{sideName(r.side)}</strong><strong>{r.total} points</strong></div>
              <div class="track" aria-hidden="true">
                <i style:width={100*r.unused/tally.scale+"%"}></i>
                <i class="places" style:width={100*r.territory/tally.scale+"%"}></i>
                {#if r.other > 0}<i class="adjust" style:width={100*r.other/tally.scale+"%"}></i>{/if}
              </div>
              <div class="items">
                <span>{r.unused} unused replacements</span>
                <span class="places">{r.territory} from objectives</span>
                {#if r.other}<span class="adjust">{r.other > 0 ? "+" : ""}{r.other} withdrawals</span>{/if}
              </div>
            </div>
          {/each}
          <p>Each unused replacement point scores one point. Aircraft, trucks and Commonwealth infantry are exempt.</p>
          {#if tally.scores.some(r => r.unready)}
            <p>Held objectives with no supplied garrison score zero. The table lists the units that lacked supplies.</p>
          {/if}
        </section>
      {:else}
        <p class="clock" data-testid="points">Axis {report.points.axis} points · Commonwealth {report.points.cw} points</p>
      {/if}
      <table data-testid="scored">
        <thead>
          <tr><th>Objective</th><th>Held by</th><th>Points</th><th>Out of supply</th></tr>
        </thead>
        <tbody>
          {#each report.scored ?? [] as s, i (i)}
            <tr>
              <td class="obj">
                {#if s.hexes?.length === 2 && s.hexes.includes("C3922") && s.hexes.includes("C3821")}
                  Halfaya Pass
                  <small>Both C3922 and C3821 must be held and supplied.</small>
                {:else}
                  {placeName(s.objective)}
                {/if}
              </td>
              <td class="held" data-label="Held by">{s.holder ? sideName(s.holder) : "–"}</td>
              <td class="met" data-label="Points">{s.points}</td>
              <td class="unsup" class:none={!s.unsupplied?.length} data-label="Out of supply">
                {#if s.unsupplied && s.unsupplied.length > 1}
                  <details>
                    <summary>{s.unsupplied.length} units</summary>
                    <ul>{#each s.unsupplied as id}<li>{name(id)}</li>{/each}</ul>
                  </details>
                {:else}
                  {(s.unsupplied ?? []).map(name).join(", ") || "–"}
                {/if}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
    {#if report.checked.length > 0}
      <table data-testid="conditions">
        <thead>
          <tr><th>Side</th><th>Level</th><th>Objective</th><th>Held</th><th>Unsupplied</th><th>Met</th></tr>
        </thead>
        <tbody>
          {#each report.checked as c, i (i)}
            <tr data-met={c.met}>
              <td class="side">{sideName(c.side)}</td>
              <td class="lvl">{c.level}</td>
              <td class="obj">{placeName(c.objective)} <span class="hexes">{hexNote(c)}</span></td>
              <td class="held hexes" class:none={c.held.length === 0} data-label="Held">{c.held.join(", ") || "–"}</td>
              <td class="unsup" class:none={c.unsupplied.length === 0} data-label="Unsupplied">{c.unsupplied.map(name).join(", ") || "–"}</td>
              <td class="met">{c.met ? "yes" : "no"}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
    {#if view.scenario==='the-last-chance'}
      <p>Axis strategic victory requires at least one brigade equivalent in a single Alexandria hex (§63.91).</p>
    {:else if view.scenario==='rommels-arrival'}
      <p>If the Axis fails to hold Tobruk, the Commonwealth wins even when the city is empty (R-101).</p>
    {:else if view.scenario==='italian-campaign'}
      <p>Only a supplied garrison with a plain offensive or defensive close assault rating scores (§60.82).</p>
    {/if}
    {#if report.unchecked.length > 0}
      <p class="unchecked-title">Scenario notes and checks for players</p>
      <ul class="unchecked">
        {#each report.unchecked as u, i (i)}
          <li>{u.replace("Withdrawal points (64.75, Commonwealth only): see rules/scenarios/50-campaign-game.md#victory.", "§64.75 awards the Commonwealth points for eligible voluntary withdrawals. Return costs reduce that total.")}</li>
        {/each}
      </ul>
    {/if}
    <p class="buttons"><button type="button" data-testid="end-close" onclick={onclose}>Close and look at the map</button></p>
  </section>
</dialog>

<style>
  dialog {
    width: min(94vw, 790px);
    max-width: 96vw;
    max-height: 92dvh;
    padding: 0;
    overflow: auto;
    background: #f7f1e1;
    border: 1px solid #978666;
    border-radius: 7px;
    box-shadow: 0 13px 48px #0a130e80;
    font: 15px/1.35 var(--body, sans-serif);
    color: #292b22;
  }
  dialog::backdrop { background: #16231fb3; }
  header {
    display:flex;
    justify-content:space-between;
    align-items:flex-start;
    background:#293d34;
    padding:16px 22px;
    color:#fff9e8;
    border-bottom:3px solid #d6a044;
  }
  .eyebrow { font-size:12px; text-transform:uppercase; letter-spacing:1.5px; color:#ffcc74; }
  h2 { font:500 27px/1.25 var(--heading, sans-serif); margin:4px 0; }
  .date { font-size:14px; color:#e8e1cc; }
  .dismiss { flex:none; border:1px solid #ffffff63; background:transparent; font-size:24px; width:36px; height:36px; padding:0; }
  .dismiss:hover { background:#ffffff15; }
  .dialog { padding:18px 22px; overflow-wrap:anywhere; }
  .clock { margin:0 0 .7rem; font-weight:600; }
  .scores { border-block:1px solid #c4b79d; margin:0 0 16px; padding:12px 0; font-variant-numeric:tabular-nums; }
  .score { --team:#a24421; margin-bottom:12px; }
  .score[data-side="cw"] { --team:#24567b; }
  .subtotal,.items { display:flex; gap:4px 14px; flex-wrap:wrap; }
  .subtotal { justify-content:space-between; align-items:baseline; color:var(--team); font-size:17px; }
  .track { display:flex; height:10px; border-radius:2px; overflow:hidden; background:#dfd7c6; margin:4px 0; }
  .track i,.items span::before { background:var(--team); }
  .track .places,.items .places::before { background:#956813; }
  .track .adjust,.items .adjust::before { background:#21705e; }
  .items { font-size:14px; }
  .items span::before { display:inline-block; width:9px; height:9px; content:""; margin-right:5px; border-radius:1px; }
  .scores p { color:#4d493c; margin:.3rem 0 0; font-size:14px; }
  @media(max-width:560px) {
    header,.dialog { padding:12px; }
    h2 { font-size:23px; }
    .eyebrow { letter-spacing:1px; }
  }
  .levels {
    display: flex;
    gap: 0.8rem;
    margin-bottom: 0.9rem;
  }
  .level {
    flex: 1;
    padding: 0.5rem 0.7rem;
    border-left: 5px solid;
    background: #fff;
  }
  .level.side-axis { border-color: #ac4426; background: #f4e0cb; }
  .level.side-cw { border-color: #275677; background: #dce6e5; }
  .who {
    display: block;
    font-size: 12px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: #555;
  }
  .what {
    display: block;
    font-size: 18px;
    font-weight: 700;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 14px;
  }
  details { display:inline-block; vertical-align:top; }
  summary { cursor:pointer; color:#854119; font-weight:600; text-decoration:underline; text-underline-offset:2px; }
  summary:hover { color:#43210d; }
  details ul { padding:0 0 0 1.2rem; margin:6px 0; }
  @media(min-width:681px) {
    [data-testid="scored"] { table-layout:fixed; }
    [data-testid="scored"] th:nth-child(1) { width:27%; }
    [data-testid="scored"] th:nth-child(2) { width:23%; }
    [data-testid="scored"] th:nth-child(3) { width:14%; }
    [data-testid="scored"] .held, [data-testid="scored"] th { overflow-wrap:normal; }
    [data-testid="conditions"] { overflow-wrap:normal; }
    [data-testid="conditions"] .unsup { overflow-wrap:anywhere; }
  }
  th, td {
    text-align: left;
    vertical-align: top;
    padding: 0.25rem 0.4rem;
    border-bottom: 1px solid #e4dfd2;
  }
  th {
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: #555;
  }
  .hexes {
    font-variant-numeric: tabular-nums;
    color: #555;
  }
  tr[data-met="true"] .met { color: #2e7d32; font-weight: 700; }
  /* A phone's width has no room for the columns: each row folds into a
     few short lines (side · level, met at the right; the objective; held
     and unsupplied only when there are any), so nothing scrolls sideways. */
  @media (max-width: 680px) {
    thead {
      display: none;
    }
    table, tbody {
      display: block;
    }
    tr {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0 0.35rem;
      padding: 0.3rem 0;
      border-bottom: 1px solid #e4dfd2;
    }
    td {
      padding: 0;
      border: none;
    }
    /* Line one: side · level and met, or the objective and its points. */
    .side { order: 1; font-weight: 600; }
    .lvl { order: 2; }
    .lvl::before {
      content: "· ";
    }
    .met { order: 3; margin-left: auto; }
    .obj { order: 4; flex-basis: 100%; }
    [data-testid="scored"] .obj { order: 0; flex: 1 1 0; }
    [data-testid="scored"] .met::after { content:' pts'; font-size:12px; color:#615b50; }
    .unsup details { margin-left:4px; }
    .held { order: 5; }
    .unsup { order: 6; }
    .held, .unsup {
      flex-basis: 100%;
      font-size: 12px;
    }
    .held::before, .unsup::before {
      content: attr(data-label) " ";
      color: #777;
    }
    .none {
      display: none;
    }
  }
  .automatic {
    margin: 0 0 0.8rem;
    font-weight: 700;
  }
  .unchecked-title {
    margin: 0.8rem 0 0.2rem;
    color: #555;
  }
  .unchecked {
    margin: 0;
    padding-left: 1.2rem;
    color: #444;
  }
  .buttons {
    margin: 1rem 0 0;
    text-align: right;
  }
  button {
    font: inherit;
    padding: 0.3rem 0.8rem;
    background: #293d34;
    color: #f2efe6;
    border: 1px solid #0f161c;
    border-radius: 4px;
    cursor: pointer;
  }
</style>
