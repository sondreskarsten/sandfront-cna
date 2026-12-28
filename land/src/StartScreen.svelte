<script lang="ts">
  import { DEFAULT_SCENARIO, type Scenario } from "./engine";
  import { parseSeed, randomSeed } from "./saves";
  import { manual, period, plans, classic } from "./sandfront";
  import TurnSequence from "./TurnSequence.svelte";
  let { autosave, error, scenarios, oncontinue, onnew, onload, study }: {
    study:()=>void;
    autosave:string|null;error:string|null;scenarios:Scenario[];oncontinue:()=>void;
    onnew:(scenario:string,seed:number,auto:boolean,combined:boolean,navalRail:boolean)=>void;onload:(file:File)=>void;
  }=$props();
  let combined=$state(true)
  let rail=$state("naval")
  let seedText=$state(String(randomSeed()));
  const seed=$derived(parseSeed(seedText));
  let scenario=$state(DEFAULT_SCENARIO);
  const info=$derived(plans[scenario]);
  const options=$derived(Object.keys(plans).filter(id=>scenarios.some(x=>x.slug===id)));
  function onfile(e:Event){
    const input=e.target as HTMLInputElement;
    const f=input.files?.[0];input.value="";if(f)onload(f);
  }
</script>

<div class="sf-opening" data-testid="start">
  <div class="sf-mast">
    <div class="sf-brand"><i></i><span>Sandfront<small>North Africa &nbsp; 1940–43</small></span></div>
    <nav><button onclick={()=>manual()}>Field reference</button><button onclick={classic}>Classic 1942 ↗</button></nav>
  </div>
  <div class="sf-hero">
    <div class="sf-card">
      <div class="sf-cover">
        <small>{combined?'Combined campaign':'Land game'} &nbsp; / &nbsp; {info[1]}</small>
        <h1>{info[0]}</h1>
        <div class="sf-dates">{period(info[2])}{info[2]!==info[3]?' – '+period(info[3]):''} <b></b> {info[3]-info[2]+1} {info[2]===info[3]?'turn':'turns'}</div>
      </div>
      <div class="sf-plan">
        {#if autosave}
          <div class="sf-resume"><button class="sf-ochre" data-testid="continue" onclick={oncontinue}>Continue campaign →</button><span>{autosave}</span></div>
        {/if}
        <div class="sf-modes" role="group" aria-label="Campaign rules">
          <button aria-pressed={combined} data-testid="combined" onclick={()=>combined=true}>Combined operations <span>Land · Air · Logistics</span></button>
          <button aria-pressed={!combined} data-testid="land-only" onclick={()=>combined=false}>Land game <span>Abstract supply</span></button>
        </div>
        <div class="sf-row">
          <label><small>Scenario</small><select data-testid="scenario" aria-label="Scenario" bind:value={scenario}>
            {#each options as slug}<option value={slug}>{plans[slug][0]}</option>{/each}
          </select></label>
          <label><small>Seed</small><input type="text" inputmode="numeric" data-testid="seed" aria-label="Seed" bind:value={seedText}/></label>
        </div>
        <p>{info[5]} <button class="sf-link" onclick={()=>manual(info[4])}>Objectives §{info[4]}</button></p>
        {#if combined}
          <details class="sf-reading" data-testid="rules-reference">
            <summary>Campaign rules <span>1979 reference · Axis trains {rail==="naval"?"once per turn":"each stage"}</span></summary>
            <div>
              <label><small>Captured railway · §54.43</small>
                <select aria-label="Axis railway timing" data-testid="rail-timing" bind:value={rail}>
                  <option value="naval">Naval convoys · once per turn</option>
                  <option value="truck">Truck convoys · each stage</option>
                </select>
              </label>
              <p>{rail==="naval"?"Send trains before operations begin. The entire turn shares this rail window.":"Send freight, trucks and troops during each truck convoy. Troops that ride miss that stage’s rest."}</p>
            </div>
            <p>SPI 1979 with September errata · Sandfront readings F123 B and F124 B let anti-tank guns stay back and borrowed battalions use their host’s morale. The save records these choices and railway timing (F206 {rail==="naval"?"B":"A"}).</p>
          </details>
        {/if}
        <div class="sf-choices">
          <button class="sf-ochre" disabled={seed===null} data-testid="deploy" onclick={()=>seed!==null&&onnew(scenario,seed,true,combined,rail==="naval")}>Auto-deploy &amp; play <span>→</span></button>
          <button class="sf-secondary" disabled={seed===null} data-testid="new-game" onclick={()=>seed!==null&&onnew(scenario,seed,false,combined,rail==="naval")}>Deploy manually</button>
          <label class="sf-file"><span>Load save</span><input type="file" accept="application/json,.json" aria-label="Load a save" onchange={onfile}/></label>
        </div>
        {#if seed===null}<p role="alert">Use a whole number between 0 and 9,007,199,254,740,991.</p>{/if}
        {#if error}<p data-testid="load-error" role="alert">{error}</p>{/if}
        <div class="sf-foot">
          <button class="sf-link" data-testid="demo" onclick={study}>Walk through a battle →</button>
          &nbsp; · &nbsp; <TurnSequence {combined}/><br/>
          Play both sides or assign commanders in game. {combined?'Includes air missions, naval convoys and supply distribution.':'Plays with abstract supply.'}
        </div>
      </div>
    </div>
  </div>
  <div class="sf-attribution"><span>Sandfront &nbsp; / &nbsp; {combined?'Combined operations':'Land operations'}</span><span>Powered by <a href="https://github.com/basmith7/cna-engine" target="_blank" rel="noreferrer">cna-engine</a> and <a href="https://basmith.net/cna/tables/" target="_blank" rel="noreferrer">CNA Living Rules</a></span></div>
</div>
