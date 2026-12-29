<script lang="ts">
  import { sideName } from "./clock";
  import { nameLimit, type Roster } from "./local-command";
  import { duties, labels, type Duty } from "./role-journal";
  import type { Side } from "./types";

  let { roster, onchange }: { roster: Roster; onchange: (next: Roster) => void } = $props();

  function assign(side: Side, duty: Duty, name: string) {
    const team = { ...roster[side] };
    if (name.trim()) team[duty] = name;
    else delete team[duty];
    onchange({ ...roster, [side]: team });
  }
</script>

<details data-testid="role-roster">
  <summary>Staff roster</summary>
  <p>Leave names blank or use one name for several roles. Names stay in this browser and don’t change who controls each side.</p>
  <div class="roster">
    <strong>Role</strong><strong>Axis</strong><strong>Commonwealth</strong>
    {#each duties as duty}
      <span>{labels[duty]}</span>
      {#each ["axis", "cw"] as const as side}
        <input type="text" aria-label={sideName(side) + " " + labels[duty]}
          data-testid={'roster-' + side + '-' + duty}
          maxlength={nameLimit} autocomplete="off" placeholder="Optional"
          value={roster[side][duty] ?? ""}
          oninput={e => assign(side, duty, e.currentTarget.value)}
          onchange={e => assign(side, duty, e.currentTarget.value.trim())} />
      {/each}
    {/each}
  </div>
</details>

<style>
  details { margin: 12px 0; }
  p { margin: 8px 0; font-size: 14px; line-height: 1.35; }
  .roster {
    display: grid;
    grid-template-columns: 30% repeat(2, minmax(0, 1fr));
    align-items: center;
    gap: 5px;
    padding: 10px;
    border-radius: 5px;
    color: #fff8e6;
    background: #172e41;
    font-size: 14px;
    overflow-wrap: anywhere;
  }
  strong { font-size: 13px; color: #f2cf8c; }
  input {
    min-width: 0;
    padding: 5px;
    border-radius: 3px;
    border: 1px solid #677986;
    background: #fffaf0;
    color: #172e41;
    font: inherit;
  }
  input:focus-visible { outline: 2px solid #f2cf8c; outline-offset: 1px; }
</style>
