<script lang="ts">
  import notes from "./reading-notes-155.json";
  import type { CampaignReadings } from "./engine";
  let { naval, readings }: { naval: boolean, readings: CampaignReadings } = $props();
  let sheet: HTMLDialogElement;
  const train = $derived(naval ? notes.naval : notes.truck);
  const switches = $derived([notes.variants.F118[readings.F118?"B":"A"],
    notes.variants.F122[readings.F122?"B":"A"], notes.variants.F136[readings.F136?"B":"A"]]);
  const key = $derived("A"+train.rail.choice+"A"+switches.map(row=>row.choice).join(""));
  const labels: Record<string, [string,string,string]> = $derived({
    F118: ["Front-line guns", readings.F118?"Reserve half the loss, rounded up, for exposed guns before splitting the rest.":"Exposed guns suffer vulnerability losses in addition to the assault losses.", "§15.84"],
    F122: ["Hunger", readings.F122?"Combine losses for your hungry infantry in a hex. Largest fractions take priority.":"Round losses separately for each hungry unit.", "§51.22"],
    F136: ["Rommel’s return", readings.F136?"You can nominate an Axis unit’s current hex while he is away. Moving the unit leaves that destination in place.":"Rommel returns to the hex he left.", "§31.0"],
    F123: ["Anti-tank guns", "You can keep guns in the rear line even when they cannot fire a barrage.", "§12.11"],
    F124: ["Borrowed battalions", "An attached battalion fights with its host’s morale.", "§17.1"],
    F147: ["Alexandria raid", "If you miss the planned chariot raid, you lose the attempt.", "§30.42"],
    F154: ["Carried ammunition", "A weapon with several uses carries enough for its most expensive shot.", "§50.0"],
    F155: ["Replacement guns", "Guns can complete training without an instruction battalion.", "§20.43"],
    F218: ["Crusader airfields", "The Commonwealth starts with the rear fields listed for Operation Crusader.", "§62.33"]
  });
  const comparison: Record<string, string> = {
    F118: "A · Additional losses",
    F122: "B · Round by side and hex",
    F136: "A · Previous hex",
    F123: "A · Barrage guns only",
    F124: "A · Own morale",
    F206: "B · Naval convoys"
  };
  const rows = $derived([train.rail, ...switches, ...notes.fixed].map(entry => {
    const [title,effect,section] = entry.flag === "F206"
      ? ["Captured railway",naval ? "Axis trains run once per turn, before operations." : "Axis trains run in each truck convoy. Riding costs troops their rest that stage.","§54.43"]
      : labels[entry.flag];
    const source = entry.standing === "print" ? "SPI rule"
      : entry.standing === "print-inferred" ? "SPI interpretation"
      : entry.standing === "own-fill" ? "Sandfront choice"
      : entry.standing === "alternative" ? "Alternative" : "Open question";
    const baseline = entry.standing === "own-fill" ? "Campaign default" : entry.base === null ? "Sandfront choice" : entry.base === entry.choice
      ? "Matches reference" : (comparison[entry.flag] ?? "Reference "+entry.base);
    return {...entry,title,effect,section,source,baseline};
  }));
</script>

<button class="sf-link" data-testid="readings-open" onclick={()=>{sheet.showModal(); sheet.querySelector("section")?.scrollTo(0,0)}}>Review campaign rulings</button>
<dialog bind:this={sheet} aria-labelledby="readings-title" data-testid="readings">
  <header>
    <div><small>SPI 1979 · September errata</small><h2 id="readings-title">Campaign rulings</h2></div>
    <button class="close" onclick={()=>sheet.close()}>Close</button>
  </header>
  <section>
    <div class="columns"><small>Ruling</small><small>In this campaign</small><small>1979 reference</small></div>
    {#each rows as row (row.flag)}
      <article>
        <div><strong>{row.title}</strong><span>{row.section} · {row.flag} {row.choice}</span></div>
        <div>{row.effect}</div>
        <div class:changed={row.base!==row.choice}>{row.source}
          <span>{row.baseline}</span>
        </div>
      </article>
    {/each}
  </section>
    <footer>
      <div><strong>{notes.version}</strong> · Sandfront rules catalogue {notes.commit.slice(0,7)} · {notes.count} comparison points</div>
      <div>R comparison key <code data-testid="reading-key">{notes.hashes[key as keyof typeof notes.hashes]}</code></div>
    </footer>
</dialog>

<style>
  dialog {width:min(850px,92vw);max-height:min(850px,90vh);text-align:left;overflow:hidden}
  header {display:flex;align-items:center;justify-content:space-between;background:#112c3c;color:#ffefcb;padding:19px 25px}
  header small {color:#f3bf65;margin-bottom:4px}
  .close {border:1px solid #ffdc9199;padding:7px 15px;border-radius:4px}
  section {overflow:auto;padding:0 25px;color:#172d36;font:16px/1.33 var(--body)}
  .columns,article {display:grid;grid-template-columns:1fr 2fr 1fr;gap:18px;align-items:center}
  .columns {padding:16px 0 11px;color:#5d553e}
  article {padding:12px 0;border-top:1px solid #b2ab9180}
  span {display:block;color:#535550;font-size:14px}
  article>div:last-child {font-weight:600;color:#21584e}
  article>div.changed {color:#853f14}
  article>div span {font-weight:400}
  footer {background:#ebe3ce;padding:10px 25px;line-height:1.5;font-size:14px;box-shadow:0 -1px #b2ab9180}
  code {user-select:all}
  @media(max-height:780px) {article{padding:8px 0}.columns{padding:12px 0 9px}header{padding-block:12px}}
</style>
