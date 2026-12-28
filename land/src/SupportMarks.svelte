<svelte:options namespace="svg" />
<script lang="ts">
  import {centre,polygonPoints} from './geom'
  import {isHex} from './map'
  import type {FieldReport,TheatrePhase} from './types'
  let {field,phase,selected,scale}:{field:FieldReport;phase?:TheatrePhase;selected:string|null;scale:number}=$props()
  const spots=$derived([...new Set(phase?.commands.flatMap(o=>o.hex&&isHex(o.hex)?[o.hex]:[])||[])])
  const air=$derived(phase?.key==='air')
</script>
<g pointer-events="none">
  {#each phase?.routes||[] as route}
    {#if isHex(route.from)&&isHex(route.to)}
      {@const [x,y]=centre(route.from)}
      {@const [ex,ey]=centre(route.to)}
      {@const cx=(x+ex)/2+(ey-y)*.12}
      {@const cy=(y+ey)/2-(ex-x)*.12}
      {@const curve='M'+x+' '+y+'Q'+cx+' '+cy+' '+ex+' '+ey}
      <g data-testid="flight-line">
        <path d={curve} stroke="#ffefbe" fill="none" stroke-width="2.4" opacity=".8"/>
        <path d={curve} stroke="#155367" stroke-dasharray="5 2" stroke-width="1.4" fill="none"/>
        <path transform={'translate('+((x+2*cx+ex)/4)+' '+((y+2*cy+ey)/4)+') rotate('+(Math.atan2(ey-y,ex-x)*180/Math.PI+90)+')'}
          fill="#154b60" stroke="#fff5ce" stroke-width=".6" d="M0-7L1.6-5 1.6-2 6 .3 6 1.7 1.6 .9 1 4 2.6 5.5 0 5 -2.6 5.5 -1 4 -1.6 .9 -6 1.7 -6 .3 -1.6-2 -1.6-5Z"/>
      </g>
    {/if}
  {/each}
  {#if phase?.target&&isHex(phase.target)}
    {@const [x,y]=centre(phase.target)}
    <g transform={'translate('+x+' '+y+')'} fill="none" stroke="#a72c1c" stroke-width="1.5">
      <circle r="14" stroke="#fff4cf" stroke-width="3.2"/><circle r="14"/>
      <path d="M-18 0h8M18 0h-8M0 18v-8M0-18v8"/>
    </g>
  {/if}
  {#each spots as h (h)}
    <polygon points={polygonPoints(h)} fill={air?'#2789a1':'#fcaf32'} fill-opacity=".08"
      stroke={selected===h?'#ffb600':air?'#12677a':'#97491e'} stroke-width={selected===h?2:1.1}
      stroke-dasharray={selected===h?'none':'4 1.7'}/>
  {/each}
  {#if selected && phase && isHex(selected)}
    <polygon points={polygonPoints(selected)} fill="none" stroke="#ffda59" stroke-width="2"/>
  {/if}
  {#each field.damage||[] as damage (damage.hex)}
    {#if isHex(damage.hex)}
      {@const [x,y]=centre(damage.hex)}
      <g data-testid="works-marker" data-works-at={damage.hex} role="img"
        aria-label={[damage.closed && 'Workshop closed',damage.rail && 'Rail line cut',damage.road && 'Road reduced to track',damage.work && 'Engineering in progress'].filter(Boolean).join(' · ')}
        transform={`translate(${x-8} ${y-9}) scale(${Math.min(1.35,Math.max(.85,2.2/scale))})`}>
        <circle r="5.7" fill={damage.work?'#5d411d':'#9d392a'} stroke="#fff1c4" stroke-width=".65"/>
        {#if damage.work}
          <path d="M-2.7 3.2 1.5-1.4M-1-2.8Q2-3.5 3 1" stroke-linecap="round" stroke-width="1.6" fill="none" stroke="#ffdb76"/>
        {:else}
          <path d="M-2.25-2.25 2.25 2.25M-2.25 2.25 2.25-2.25" stroke="#ffefc7" stroke-width="1.65" stroke-linecap="round"/>
        {/if}
      </g>
    {/if}
  {/each}
  {#each field.markers as mark (mark.hex)}
    {#if isHex(mark.hex) && (phase||scale>1.3) && (air?mark.air:mark.dump||mark.truck)}
      {@const [x,y]=centre(mark.hex)}
      {@const plane=air&&mark.air}
      <g transform={`translate(${x+8} ${y-10}) scale(${Math.min(1.2,Math.max(.8,1.9/scale))})`}>
        <circle r="5.1" fill={plane?'#184b60':'#315045'} stroke="#fff1c4" stroke-width=".55"/>
        {#if plane}
          <path d="M0-4L.9-3 .9-1 3.6.2 3.6 1 .8.6 .6 2.3 1.6 3.2 0 3 -1.6 3.2 -.6 2.3 -.8.6 -3.6 1 -3.6.2 -.9-1 -.9-3Z" fill="#ffedb9"/>
        {:else if mark.dump}
          <path d="M-3-2.6h6v5.2h-6zM-3-2.6l6 5.2m0-5.2-6 5.2" stroke="#ffedb9" stroke-width=".75" fill="none"/>
        {:else}
          <path d="M-3.5-2h4v3h-4zM1-1.4h1.4L3.5 0v1.1H1z" fill="#ffedb9"/>
          <circle cx="-2" cy="1.9" r=".8" fill="#ffedb9"/><circle cx="2" cy="1.9" r=".8" fill="#ffedb9"/>
        {/if}
      </g>
    {/if}
  {/each}
</g>
