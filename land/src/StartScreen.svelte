<script lang="ts">
  import { DEFAULT_SCENARIO, type CampaignReadings, type Scenario } from "./engine";
  import { parseSeed, randomSeed } from "./saves";
  import { manual, period, plans, classic } from "./sandfront";
  import TurnSequence from "./TurnSequence.svelte";
  import ReadingNotes from "./ReadingNotes.svelte";
  import { offersAttachedTrucks } from "./attached-trucks";
  let { autosave, error, scenarios, oncontinue, onnew, onload, study }: {
    study:()=>void;
    autosave:string|null;error:string|null;scenarios:Scenario[];oncontinue:()=>void;
    onnew:(scenario:string,seed:number,auto:boolean,combined:boolean,navalRail:boolean,side?:"axis"|"cw",readings?:CampaignReadings,attachedTrucks?:boolean)=>void;onload:(file:File)=>void;
  }=$props();
  let combined=$state(true)
  let attachedTrucks=$state(false)
  let rail=$state("naval")
  const defaults = {F118:false, F122:true, F136:false} as const
  const flags = Object.keys(defaults) as (keyof typeof defaults)[]
  let readings=$state<CampaignReadings>({...defaults})
  const changes=$derived(Number(rail!=="naval")+flags.filter(flag=>readings[flag]!==defaults[flag]).length)
  let side=$state<"axis"|"cw">("axis")
  let seedText=$state(String(randomSeed()));
  const seed=$derived(parseSeed(seedText));
  let scenario=$state(DEFAULT_SCENARIO);
  const hqOption=$derived(offersAttachedTrucks(scenario,combined))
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
        <div class="solo">
          <label><small>Your side</small>
            <select aria-label="Your side" data-testid="player-side" bind:value={side}>
              <option value="axis">Axis</option>
              <option value="cw">Commonwealth</option>
            </select>
          </label>
          <div class="solo-play">
            <div id="solo-match" class="match" role="status">
              <small data-testid="solo-opponent">Computer · {side==="axis"?"Commonwealth":"Axis"}</small>
              <span>Play uses the settings below</span>
            </div>
            <button class="sf-ochre" disabled={seed===null} data-testid="play" aria-describedby="solo-match solo-staff"
              onclick={()=>seed!==null&&onnew(scenario,seed,true,combined,rail==="naval",side,readings)}>Play vs computer <span aria-hidden="true">→</span></button>
          </div>
        </div>
        <p class="staff-copy" id="solo-staff" data-testid="solo-staff">
          <span><strong>Both armies deploy automatically.</strong><br/>You choose moves, attacks and retreats.</span>
          <span>Staff handles {combined ? "support, routine repairs and default combat losses" : "default combat losses"}.<br/>Adjust in Commanders.</span>
        </p>
        <div class="sf-modes" role="group" aria-label="Campaign rules">
          <button aria-pressed={combined} data-testid="combined" onclick={()=>combined=true}>Combined operations <span>Land · Air · Logistics</span></button>
          <button aria-pressed={!combined} data-testid="land-only" onclick={()=>combined=false}>Land game <span>Abstract supply</span></button>
        </div>
        <div class="sf-row">
          <label><small>Scenario</small><select data-testid="scenario" aria-label="Scenario" bind:value={scenario}>
            {#each options as slug}<option value={slug}>{plans[slug][0]}</option>{/each}
          </select></label>
          <label><small>Seed</small><input type="text" inputmode="numeric" data-testid="seed" aria-label="Seed" aria-invalid={seed===null} aria-describedby={seed===null?"seed-error":undefined} bind:value={seedText}/></label>
        </div>
        <p>{combined && scenario==='operation-crusader'
          ? 'Fight for Tobruk. Halfaya Pass scores if you hold and supply both C3922 and C3821.'
          : info[5]} <button class="sf-link" onclick={()=>manual(info[4])}>Objectives §{info[4]}</button></p>
        {#if combined}
          <details class="sf-reading" data-testid="rules-reference">
            <summary>Campaign rules <span>{changes ? changes+" custom "+(changes===1?"choice":"choices") : "1979 reference"} · Axis trains {rail==="naval"?"once per turn":"each stage"}</span></summary>
            <div class="rulings">
            <div>
              <label><small>Captured railway · §54.43</small>
                <select aria-label="Axis railway timing" data-testid="rail-timing" bind:value={rail}>
                  <option value="naval">Naval convoys · once per turn</option>
                  <option value="truck">Truck convoys · each stage</option>
                </select>
              </label>
              <p>{rail==="naval"?"Send trains before operations begin.":"Troops riding a train miss that stage’s rest."}</p>
            </div>
            <div>
              <label><small>Front-line guns · §15.84</small>
                <select aria-label="Gun losses" data-testid="gun-losses" bind:value={readings.F118}>
                  <option value={false}>Add gun losses to assault losses</option>
                  <option value={true}>Include guns in assault losses</option>
                </select>
              </label>
              <p>{readings.F118?"Exposed guns take a share of the losses.":"Exposed guns take extra losses in assaults."}</p>
            </div>
            <div>
              <label><small>Hunger · §51.22</small>
                <select aria-label="Hunger losses" data-testid="hunger-losses" bind:value={readings.F122}>
                  <option value={false}>Round for each unit</option>
                  <option value={true}>Round for each side per hex</option>
                </select>
              </label>
              <p>{readings.F122?"Small losses can add up in a crowded hex.":"Each unit resolves its own shortage."}</p>
            </div>
            <div>
              <label><small>Rommel’s return · §31.0</small>
                <select aria-label="Rommel’s return" data-testid="rommel-return" bind:value={readings.F136}>
                  <option value={false}>Return to his previous hex</option>
                  <option value={true}>Allow a new destination</option>
                </select>
              </label>
              <p>{readings.F136?"While he’s away, pick an Axis unit’s current hex.":"Rommel rejoins the army where he left it."}</p>
            </div>
            </div>
            <div class="record">Your save records these choices. <ReadingNotes naval={rail==="naval"} {readings} />
              {#if changes}<button class="sf-link" onclick={()=>{rail="naval";readings={...defaults}}}>Restore defaults</button>{/if}
            </div>
          </details>
        {:else if hqOption}
          <div class="manual-transport">
            <label><input type="checkbox" data-testid="attached-trucks" bind:checked={attachedTrucks} />
              Keep trucks with HQs · manual deployment only</label>
            {#if attachedTrucks}
              <p>Optional Land setup · §59.63. Stage a convoy at an HQ to receive its trucks during organisation. Automatic deployment keeps the usual pools.</p>
            {/if}
          </div>
        {/if}
        <div class="sf-choices">
          <button class="sf-secondary" disabled={seed===null} data-testid="deploy" title="Auto-deploy both armies and choose every order" onclick={()=>seed!==null&&onnew(scenario,seed,true,combined,rail==="naval",undefined,readings)}>Play both sides</button>
          <button class="sf-secondary" disabled={seed===null} data-testid="new-game" title="Place and command both armies yourself" onclick={()=>seed!==null&&onnew(scenario,seed,false,combined,rail==="naval",undefined,readings,hqOption && attachedTrucks)}>Deploy manually</button>
          <label class="sf-file"><span>Load save</span><input type="file" accept="application/json,.json" aria-label="Load a save" onchange={onfile}/></label>
        </div>
        {#if seed===null}<p role="alert" id="seed-error">Enter a seed as a whole number between 0 and 9,007,199,254,740,991.</p>{/if}
        {#if error}<p data-testid="load-error" role="alert">{error}</p>{/if}
        <div class="sf-foot">
          <button class="sf-link" data-testid="demo" onclick={study}>Walk through a battle →</button>
          &nbsp; · &nbsp; <TurnSequence {combined}/>
        </div>
      </div>
    </div>
  </div>
  <div class="sf-attribution"><span>Sandfront &nbsp; / &nbsp; {combined?'Combined operations':'Land operations'}</span><span>Powered by <a href="https://github.com/basmith7/cna-engine" target="_blank" rel="noreferrer">cna-engine</a> and <a href="https://basmith.net/cna/tables/" target="_blank" rel="noreferrer">CNA Living Rules</a></span></div>
</div>

<style>
  .manual-transport label {display:flex;align-items:center;gap:8px;font-size:14px;cursor:pointer}
  .manual-transport input[type="checkbox"] {flex:none;width:17px;height:17px;margin:0;accent-color:#b89145}
  .manual-transport p {font-size:13px;margin:4px 0 6px 25px}
  .match {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 2px 8px;
    margin-bottom: 5px;
    font-size: 14px;
  }
  .match small { color: inherit; }
  .solo-play button { width: 100%; }
  .staff-copy {
    display: grid;
    grid-template-columns: minmax(11rem,.85fr) 1.15fr;
    gap: 10px;
  }
</style>
