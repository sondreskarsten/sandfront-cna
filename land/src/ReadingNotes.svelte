<script lang="ts">
  import notes from "./reading-notes.json";
  let { naval }: { naval: boolean } = $props();
  let sheet: HTMLDialogElement;
  const train = $derived(naval ? notes.naval : notes.truck);
  const labels: Record<string, [string,string,string]> = {
    F123: ["Anti-tank guns", "You can keep guns in the rear line even when they cannot fire a barrage.", "§12.11"],
    F124: ["Borrowed battalions", "An attached battalion fights with its host’s morale.", "§17.1"],
    F147: ["Alexandria raid", "If you miss the planned chariot raid, you lose the attempt.", "§30.42"],
    F154: ["Carried ammunition", "A weapon with several uses carries enough for its most expensive shot.", "§50.0"],
    F155: ["Replacement guns", "Guns can complete training without an instruction battalion.", "§20.43"],
    F218: ["Crusader airfields", "The Commonwealth starts with the rear fields listed for Operation Crusader.", "§62.33"]
  };
  const comparison: Record<string, string> = {
    F123: "A · Barrage guns only",
    F124: "A · Own morale",
    F206: "B · Naval convoys"
  };
  const rows = $derived([train.rail, ...notes.fixed].map(entry => {
    const [title,effect,section] = entry.flag === "F206"
      ? ["Captured railway",naval ? "Axis trains run once per turn, before operations." : "Axis trains run in each truck convoy. Riding costs troops their rest that stage.","§54.43"]
      : labels[entry.flag];
    const source = entry.standing === "print-inferred" ? "SPI interpretation"
      : entry.standing === "alternative" ? "Alternative" : "Open question";
    const baseline = entry.base === null ? "Sandfront choice" : entry.base === entry.choice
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
    <footer>
      <div><strong>{notes.version}</strong> · Sandfront rules catalogue {notes.commit.slice(0,7)} · {notes.count} comparison points</div>
      <div>R comparison key <code data-testid="reading-key">{train.hash}</code></div>
    </footer>
  </section>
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
  footer {background:#ebe3ce;padding:14px 25px;margin:0 -25px;line-height:1.6;font-size:14px}
  code {user-select:all}
  @media(max-height:780px) {article{padding:8px 0}.columns{padding:12px 0 9px}header{padding-block:12px}}
</style>
