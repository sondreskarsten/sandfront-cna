<script lang="ts" module>
  import { centre } from './geom'
  import { geography,isHex,THEATRE_BOUNDS as box } from './map'
  import type { ViewBox } from './viewport'
  import type { View } from './types'

  // Keep the overview geographically aligned with the board at every zoom.
  const sites=geography.hexes.map(h=>({id:h.id,xy:centre(h.id),sea:h.terrain==='sea'}))
  const land=sites.filter(h=>!h.sea).map(({xy:[x,y]})=>'M'+Math.round(x-18)+' '+y+'h36').join('')
  const places=[['A4827','Benghazi'],['C4807','Tobruk'],['D3714','Matruh'],['E3613','Alexandria']]
</script>
<script lang="ts">
  let {game,vb,jump,width}:{game:View;vb:ViewBox;jump:(h:string)=>void;width:number}=$props()
  let mode=$state<boolean|null>(null)
  const expanded=$derived(mode??width>660)
  const armies=$derived.by(()=>{
    const seen=new Map<string,string>()
    for(const p of Object.values(game.pieces))if(p.kind==='combat'&&typeof p.location==='object'&&'hex' in p.location)seen.set(p.location.hex,p.side)
    return [...seen]
  })
  const field=$derived(game.field?.markers.filter(m=>isHex(m.hex)&&(game.support?.key==='air'?m.air:m.dump||m.truck))||[])
  function travel(id:string){jump(id);if(width<=660)mode=false}
  function navigate(e:MouseEvent){
    const target=e.currentTarget as HTMLButtonElement
    if(e.detail===0){travel(places[1][0]);return}
    const rect=target.getBoundingClientRect()
    const x=box.x+(e.clientX-rect.left)/rect.width*box.width,y=box.y+(e.clientY-rect.top)/rect.height*box.height
    let best='',dist=Infinity
    for(const h of sites){
      const d=(h.xy[0]-x)**2+(h.xy[1]-y)**2
      if(d<dist){dist=d;best=h.id}
    }
    if(best)travel(best)
  }
</script>
<div class="inset" class:compact={width<=660} class:expanded>
  <button class="fold" aria-expanded={expanded} onclick={()=>mode=!expanded} data-testid="overview">
    <svg width="15" height="15" viewBox="0 0 20 20" aria-hidden="true" stroke="currentColor" fill="none" stroke-width="1.6">
      <path d="M2 4l5-2 6 2 5-2v14l-5 2-6-2-5 2zM7 2v14m6-12v14"/>
    </svg>
    Theatre {#if expanded}<span>{game.support?.key==='air'?'Airfields':'Supply'} · Front</span>{/if}
    <b>{expanded?'−':'+'}</b>
  </button>
  {#if expanded}
    <button class="overview" onclick={navigate} title="Click to centre the main map" aria-label="Jump to a point on the theatre map">
      <svg viewBox={[box.x,box.y,box.width,box.height].join(' ')} preserveAspectRatio="none" aria-hidden="true">
        <path d={land} stroke="#d8ba86" stroke-width="32" fill="none"/>
        {#each field as mark}
          {@const [x,y]=centre(mark.hex)}
          <circle cx={x} cy={y} r="39" stroke="#223529" stroke-width="18" fill="#ffdf82"/>
        {/each}
        {#each armies as [hex,side]}
          {@const [x,y]=centre(hex)}
          <rect x={x-29} y={y-29} width="58" height="58" fill={side==='cw'?'#113766':'#a93c10'}/>
        {/each}
        {#each game.support?.routes||[] as route}
          {#if isHex(route.from)&&isHex(route.to)}
            {@const [x,y]=centre(route.from)}
            {@const [ex,ey]=centre(route.to)}
            <path d={'M'+x+' '+y+'L'+ex+' '+ey} stroke="#fff3d6" stroke-width="22" fill="none"/>
          {/if}
        {/each}
        <rect {...vb} fill="none" stroke="#1e251e" stroke-width="63"/>
        <rect {...vb} fill="#ffffff15" stroke="#fffadd" stroke-width="26"/>
      </svg>
    </button>
    <div class="jump">
      {#each places as [id,name]}
        <button data-port={id} onclick={()=>travel(id)} title={'Go to '+name+' · '+id}>{name}</button>
      {/each}
    </div>
  {/if}
</div>
<style>
  .inset{position:absolute;z-index:1;bottom:8px;left:8px;box-sizing:border-box;border-radius:5px;
    border:1px solid #796e54;box-shadow:0 2px 6px #2d251539;background:#202e28fa;color:#fff4d8;padding:4px 6px}
  .compact{top:8px;bottom:auto;left:auto;right:8px}
  button{border:0;background:none;color:inherit;cursor:pointer;font:500 14px/1 Plex,sans-serif}
  .fold,.jump{display:flex;justify-content:space-between;align-items:center;width:100%;gap:6px}
  .fold{padding:5px 3px;color:#ffdd8d}
  .fold span{font-size:12px;font-weight:400;flex:1;text-align:right;color:#eee3c9;margin-right:6px}
  .overview{display:block;width:255px;height:76px;padding:0;cursor:crosshair;background:#498493;border-radius:2px;overflow:hidden}
  .overview svg{width:100%;height:100%;display:block}
  .jump button{font-size:13px;padding:7px 2px 3px}
  button:hover{color:#ffca63}
</style>
