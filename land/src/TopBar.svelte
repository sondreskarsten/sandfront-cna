<script lang="ts">
  import { clockLine, sideName, toActLine, weatherName } from "./clock";
  import type { View } from "./types";
  import { manual,period,plans } from "./sandfront";
  let {view,hex,title,oncommand,studying,reports,reading=false,folded=false,planning=false}:{reports?:()=>void;reading?:boolean;folded?:boolean;planning?:boolean;studying:boolean;view:View;hex:string|null;title:string;oncommand:()=>void}=$props();
</script>

<header class="sf-mast sf-active">
  <button class="sf-brand" title="Campaign selection" onclick={()=>location.reload()}><i></i><span>Sandfront<small>← Scenarios</small></span></button>
  <div class="sf-sector">
    <span class="sf-title">{plans[view.scenario]?.[0]||title}</span>
    <span class="sf-clock" data-testid="clock">{clockLine(view)}</span>
  </div>
  <div class="sf-weather" title={'Initiative · '+sideName(view.initiative)+'  /  Player A · '+sideName(view.player_a)}>
    <small>{period(view.over ? Math.min(view.clock.game_turn,plans[view.scenario][3]) : view.clock.game_turn)} &nbsp; · &nbsp; {weatherName(view.weather)}</small>
    <strong data-testid="to-act">{toActLine(view)}</strong>
  </div>
  <nav>{#if reports}<button data-testid="reports" title={folded?"Reopen the report where you left it":reading?"Close reports":"View reports beside the map"} aria-pressed={reading} onclick={reports}>{folded?"Reopen report":"Reports"}</button>{/if}{#if !studying}<button disabled={planning} onclick={oncommand} data-testid="commanders">Commanders</button>{:else}<button onclick={()=>location.reload()}>Exit tour</button>{/if}<button onclick={()=>manual()} data-testid="reference">Rulebook</button></nav>
  <span data-testid="hex" class="sf-hover">{hex||''}</span>
</header>
<style>
  :global(#app) .sf-mast nav button[aria-pressed=true]{border-color:#ffdb8e;background:#34576b;color:#ffdb8e}
  @media(max-width:1460px){
    :global(#app) .sf-mast.sf-active{gap:15px;padding-inline:15px}
    :global(#app) .sf-active nav{gap:6px}
    :global(#app) .sf-active nav button{padding-inline:9px}
  }
</style>
