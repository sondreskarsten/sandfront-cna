<script lang="ts">
  import {tick} from "svelte"
  import type {TheatreOrder,TheatrePhase,FieldReport} from './types'
  import {isHex} from './map'
  let {phase,hex,field,execute,locate,warning,preview=false,hungerByHex=false}:{
    hungerByHex?:boolean
    phase:TheatrePhase;hex:string|null;field:FieldReport|undefined;preview?:boolean
    execute:(id:string)=>Promise<boolean>;locate:(hex:string|null)=>void
    warning:(order:TheatreOrder)=>string
  }=$props()
  let expanded=$state(false)
  let filter=$state(''),section=$state(''),limit=$state(10)
  // Only the active commander's campaign production report offers VP.
  const gunPlan=$derived(phase.key==='air' && phase.commands.some(c=>c.id==='aa.done'||c.id==='aa.missions'||c.id.startsWith('aa.site.')))
  const credit=$derived(phase.phase==='production' && phase.lines[0]?.includes('unused production points'))
  function orderDetail(item:TheatreOrder){
    const r=item.haul
    if(r)return r.park+' · '+r.count+' '+r.class+(r.count===1?' truck':' trucks')+' · '+r.stages+' stages · '+r.fuel+' travel fuel'+(r.keep?' · Cargo stays aboard':'')
    if(!credit || !item.id.startsWith('buy-'))return item.detail
    return item.detail?.replace(/(\d+) VP · (\d+) left/, '−$1 VP · $2 available')
  }
  const marker=$derived(field?.markers.find(m=>m.hex===hex))
  const roadPreview=$derived(preview && phase.commands.some(o=>o.haul && o.haul.to===hex))
  const matches=$derived(phase.commands.filter(o=>!hex||o.hex===hex||o.haul?.to===hex||o.title.includes(hex)||o.detail?.includes(hex)))
  const sections=$derived(Array.from(new Set(phase.commands.map(x=>x.section).filter(Boolean))))
  const options=$derived((matches.length?matches:phase.commands).filter(o=>{
    if(roadPreview)return true
    if(section && sections.includes(section)&&o.section!==section)return false
    const text=[o.hex,o.haul?.to,o.haul?.park,o.title,o.detail,o.section,o.id==='aa.plan'?'plan anti-aircraft fire flak priority':''].join(' ').toLowerCase()
    return filter.toLowerCase().trim().split(/\s+/).every(part=>text.includes(part))
  }))
  // The air report lists at most six stations. Its headline covers the
  // whole air force, including fields outside this short list.
  function reportLine(line:string){
    if(phase.key!=='air')return line
    if(line.startsWith('Ready by field · ') && line.split(' · ').length===7)
      return line.replace('Ready by field','Ready at top 6 fields')
    return line.replace(/^1 squadrons set aside/,'1 squadron set aside')
  }
  function clear(){promoted=null;section='';filter='';limit=10;locate(null)}
  let panel:HTMLElement
  // Bring the chosen command into reach without expanding a thousand rows or
  // losing the player's search, order category or current map selection.
  let promoted=$state.raw<{phase:TheatrePhase; item:TheatreOrder}|null>(null)
  $effect(()=>{
    // Selecting another location ends the previous review.
    void hex
    void phase
    promoted=null
  })
  const priority=$derived(promoted?.phase===phase ? promoted.item:null)
  const visible=$derived(priority ? [priority,...options.slice(0,limit).filter(x=>x!==priority)] : options.slice(0,limit))
  export async function showOption(id:string){
    const item=phase.commands.find(o=>o.id===id)
    if(!item)return
    promoted={phase,item}
    await tick()
    if(priority!==item)return
    const row=panel?.querySelector<HTMLElement>('[data-campaign="'+CSS.escape(id)+'"]')
    if(row){row.focus({preventScroll:true});row.scrollIntoView({block:'center'})}
  }
  async function pick(id:string){if(await execute(id))clear()}
</script>
<section bind:this={panel} class="sf-dispatch" data-testid="support">
  {#if !gunPlan}
  <div class="sf-status">
    <div class="sf-status-title"><small>{phase.key==='air'?'Air command':phase.key==='convoys'?'Naval command':phase.key==='production'?'Replacements':phase.key==='training'?'Training command':phase.key==='works'?'Engineer command':'Quartermaster'}</small>
      <span>{phase.commands.length} {phase.commands.length===1?'option':'options'}</span></div>
    {#each phase.lines.slice(0,expanded?undefined:4) as line,i}
      {#if credit && i===0}
        <details class="credit" data-testid="production-credit">
          <summary>{line} · §64.74</summary>
          <p>At a points finish, each replacement point you order costs 1 VP from this total, even before delivery. Axis infantry counts. Commonwealth infantry, trucks and aircraft are exempt.</p>
        </details>
      {:else}
        <p>{reportLine(line)}</p>
      {/if}
    {/each}
    {#if phase.lines.length>4}
      <button class="sf-deselect" aria-expanded={expanded} onclick={()=>expanded=!expanded}>
        {expanded?'Show less ↑':'Full report · '+(phase.lines.length-4)+' more ↓'}
      </button>
    {/if}
    {#if hex}
      {#snippet site()}
        {[hex,marker?.air && marker.air+' ready',marker?.dump && marker.dump+' stock',marker?.truck && marker.truck+' trucks'].filter(Boolean).join(' · ')}
      {/snippet}
      {#if preview}
        <p class="sf-deselect" data-testid="support-preview">Preview · {@render site()}</p>
      {:else}
        <button class="sf-deselect" onclick={clear}>{@render site()} ×</button>
      {/if}
      {#if marker?.dump}
        <p class="sf-stock">{marker.stores||0} stores · {marker.ammo||0} ammo · {marker.fuel||0} fuel · {marker.water||0} water</p>
        {#if marker.received}
          <p class="sf-stock">Received this stage · {Object.entries(marker.received).map(([kind,n])=>n+" "+kind).join(" · ")}. Reload next stage at a depot.</p>
        {/if}
      {/if}
      {#if !matches.length}<p>No local orders. Showing all locations.</p>{/if}
    {/if}
  </div>
  {/if}
  {#if phase.phase==='stores' && phase.commands.length}
    <p class="sf-stock">{hungerByHex?"Hungry infantry in the same hex can lose strength together. Small losses add up.":"Hungry infantry lose strength separately by unit."} A successful issue ends the shortage.</p>
  {/if}
  {#if !roadPreview && phase.commands.length>6 && !phase.commands.some(c=>c.id==='aa.done')}
    <input type="search" placeholder="Find order or hex…" aria-label="Find order or hex" bind:value={filter} oninput={()=>{limit=10;promoted=null}}/>
  {/if}
  {#if !roadPreview && sections.length>1}
    <select aria-label="Order type" bind:value={section} onchange={()=>{limit=10;promoted=null}}>
      <option value="">All order types</option>
      {#each sections as s}<option value={s}>{s}</option>{/each}
    </select>
  {/if}
  {#if priority}
    <div class="jumped" data-testid="reviewing-order">
      <span>{options.includes(priority)?'Selected order':'Selected order outside current filters'}</span>
      <button type="button" onclick={()=>promoted=null}>Back to list</button>
    </div>
  {/if}
  {#each visible as item (item.id)}
    {@const location=item.haul?.to??item.hex}
    {@const risk=phase.phase==='replacement' ? warning(item) : ''}
    <div class="sf-command-row" class:priority={item===priority}>
      <button class="sf-issue" data-campaign={item.id} onclick={()=>pick(item.id)}>
        <strong>{item.id==='aa.plan'?'Plan anti-aircraft fire':item.title}</strong>
        {#if item.detail}<span>{orderDetail(item)}</span>{/if}
        {#if risk}
          <span class="dry-warning" data-testid="dry-rebuild">
            <svg aria-hidden="true" viewBox="0 0 20 22" width="18" height="20" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M10 2C8 6 3 10 3 14a7 7 0 0 0 14 0c0-4-5-8-7-12Z M1 3l18 17"/>
            </svg>
            {risk}
          </span>
        {/if}
      </button>
      {#if location&&isHex(location)}
        <button class="sf-locate" aria-label={'Locate '+location} title="Show on map" onclick={()=>locate(location)}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
            <circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/>
            <path d="M12 1v6M12 17v6M1 12h6M17 12h6"/>
          </svg>{location}
        </button>
      {/if}
    </div>
  {:else}
    <button class="sf-link" onclick={clear}>Show all orders</button>
  {/each}
  {#if options.length>limit}
    <button class="sf-secondary" onclick={()=>limit+=15}>More orders · {options.length-limit} left ↓</button>
  {/if}
</section>

<style>
  .jumped{display:flex;align-items:center;justify-content:space-between;gap:6px;
    padding:6px 8px;background:#f6da9d;color:#132e40;font:600 14px var(--body)}
  .jumped button{font:inherit;color:inherit;white-space:nowrap;text-decoration:underline}
  :global(#app) .sf-command-row.priority{outline:2px solid #edbc63;outline-offset:-1px}
  .credit summary { cursor:pointer; font-weight:600; }
  .credit summary:hover, .credit summary:focus-visible { text-decoration:underline; }
  .sf-issue .dry-warning {
    display:flex; align-items:center; gap:6px; margin-top:5px; padding:4px 6px;
    background:#ffe7bd; color:#632e11; font-weight:600; font-size:15px; line-height:1.25;
  }
  .dry-warning svg { flex:none; }
</style>
