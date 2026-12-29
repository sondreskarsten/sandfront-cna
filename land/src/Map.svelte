<script lang="ts">
  import "./map.css";
  import TheatreInset from "./TheatreInset.svelte";
  import type { Side, View } from "./types";
  import { centre } from "./geom";
  import { mapDetail } from "./map-detail";
  import { baseSvg, hexInfo, isHex, START_BOUNDS, THEATRE_BOUNDS } from "./map";
  import { centreOn, fit, isFar, panBy, resizeAroundCentre, scale, zoomAt, type Port, type ViewBox } from "./viewport";
  import { untrack, type Snippet } from "svelte";

  // `onhex` is a click on a hex (with whether shift was held), which
  // may be an order; `onhover` the hex under the pointer; `ongoto` is
  // the go-to box, which only looks.
  let {
    game,
    onfront,
    onempty,
    onhex,
    onstack,
    onhover,
    ongoto,
    overlays,
    scenario = "grazianis-offensive",
  }: {
    game?:View;
    onfront?:()=>void;
    onempty?:()=>void;
    onhex?: (hex: string, shift: boolean) => void;
    onstack?: (hex: string, side: Side) => void;
    onhover?: (hex: string | null) => void;
    ongoto?: (hex: string) => void;
    overlays?: Snippet<[number]>;
    scenario?: string;
  } = $props();

  // Rendered once: a plain string, not reactive state.
  const base = baseSvg();

  let port: Port = $state({ width: 1, height: 1 });
  let vb: ViewBox = $state({ ...START_BOUNDS });
  let mode = $state<"front"|"theatre"|"free">("front");
  let relief: HTMLCanvasElement;
  let plainTerrain = $state(false);
  // The optional miniature layer paints upright labels over the tilted map.
  // Undefined means bare ground. Null blocks a covered or stale label.
  type Badge = { hex: string; side: Side };
  let surface: SVGSVGElement & { stackBadgeAt?: (x:number, y:number) => Badge | null | undefined };
  let legend = $state(false);
  let numbers = $state(false);
  let tint = $state(false);
  let cursor = $state<string | null>(null);
  let goto = $state("");
  let gotoError = $state(false);
  const front=$derived(({
    "desert-fox-campaign":"A1719","short-campaign-game":"A1719","rommels-arrival":"A1719",
    "operation-crusader":"C4212","the-last-chance":"D2833","the-long-retreat":"D2833",
  } as Record<string,string>)[scenario]??"C4021");

  // A phone should show fewer, legible counters. Keep the whole-theatre
  // view available at a touch, including after a screen rotation.
  let lastPort: Port | undefined;
  $effect(() => {
    const { width, height } = port;
    if (width <= 1 || height <= 1) return;
    const before = lastPort;
    lastPort = { width, height };
    if (mode === "free") {
      // Closing an order preview can halve the board height. Keep the
      // player's zoom instead of silently crossing into the regional view.
      if (before && (before.width !== width || before.height !== height)) {
        vb = resizeAroundCentre(untrack(() => vb), before, lastPort);
      }
    } else if (mode === "theatre") {
      vb = fit(THEATRE_BOUNDS, port);
    } else {
      const z = Math.max(1.66,Math.min(3.3,scale(START_BOUNDS,port)));
      vb=centreOn({x:0,y:0,width:width/z,height:height/z},centre(front));
    }
  });
  $effect(() => {
    const canvas=relief;
    let draw=$state.raw<ReturnType<typeof mapDetail>>(null);
    // The inactive relief layer can lose its backing store along with
    // WebGL. Rebuild both textures and repaint the current camera even
    // when the player has not moved the map since the loss.
    function lost() {
      plainTerrain=true;
      draw=null;
    }
    function restore() {
      try {
        draw=mapDetail(canvas);
        plainTerrain=!draw;
      } catch {
        lost();
      }
    }
    canvas.addEventListener("contextlost",lost);
    canvas.addEventListener("contextrestored",restore);
    untrack(restore);
    $effect(()=>{
      try { draw?.(vb,port); } catch { lost(); }
    });
    return ()=>{
      canvas.removeEventListener("contextlost",lost);
      canvas.removeEventListener("contextrestored",restore);
    };
  });

  const viewBox = $derived(`${vb.x} ${vb.y} ${vb.width} ${vb.height}`);
  const far = $derived(isFar(vb, port));
  const px = $derived(scale(vb, port));

  // Drag to pan; a click that did not drag selects a hex. The hex is read
  // at pointerdown: the pointer is captured by the svg for the drag, so
  // pointerup's target is the svg, never the polygon.
  let drag: { x: number; y: number; moved: boolean; hex: string | null; shift: boolean;
    badge?: Badge | null; position?: View } | null = null;
  let hovered: string | null = null;
  const fingers=new Map<number,[number,number]>();
  let pinch: {x:number;y:number;distance:number}|null=null;
  const grip=()=>{
    const [[x,y],[u,v]]=Array.from(fingers.values());
    return {x:(x+u)/2,y:(y+v)/2,distance:Math.hypot(u-x,v-y)};
  };

  const hexUnder = (e: PointerEvent) => (e.target as Element).closest("[data-hex]")?.getAttribute("data-hex") ?? null;
  // Perspective adjusts clientX/Y for panning. Native x/y stay in screen space.
  const badgeUnder = (e: PointerEvent) => surface.stackBadgeAt?.(e.x, e.y);

  function down(e: PointerEvent) {
    if (e.button !== 0) return;
    fingers.set(e.pointerId,[e.clientX,e.clientY]);
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    if(fingers.size>1){
      pinch=grip();
      drag=null;
      leave();
      return;
    }
    const badge = badgeUnder(e);
    drag = { x: e.clientX, y: e.clientY, moved: false, hex: badge === undefined ? hexUnder(e) : null,
      shift: e.shiftKey, badge, position:game };
  }
  function move(e: PointerEvent) {
    if(fingers.has(e.pointerId))fingers.set(e.pointerId,[e.clientX,e.clientY]);
    if(pinch&&fingers.size>1){
      const next=grip();
      const r=(e.currentTarget as Element).getBoundingClientRect();
      mode="free";
      const box=zoomAt(vb,port,next.distance/Math.max(1,pinch.distance),pinch.x-r.left,pinch.y-r.top);
      vb=panBy(box,port,next.x-pinch.x,next.y-pinch.y);
      pinch=next;
      return;
    }
    if (!drag) {
      const badge = badgeUnder(e);
      const h = badge === undefined ? hexUnder(e) : badge?.hex ?? null;
      cursor=h;
      if (h !== hovered) {
        hovered = h;
        onhover?.(h);
      }
      return;
    }
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    mode="free";
    leave();
    vb = panBy(vb, port, dx, dy);
    drag.x = e.clientX;
    drag.y = e.clientY;
  }
  function up(e:PointerEvent) {
    if(!fingers.delete(e.pointerId))return;
    if(pinch){
      pinch=fingers.size>1?grip():null;
      if(fingers.size===1){
        const [[x,y]]=Array.from(fingers.values());
        drag={x,y,moved:true,hex:null,shift:false};
      }
      return;
    }
    if (!drag) return;
    const { moved, hex, shift, badge, position } = drag;
    drag = null;
    if (moved || e.type !== "pointerup" || position !== game) return;
    if (badge !== undefined) {
      const current = badgeUnder(e);
      if (badge && current?.hex === badge.hex && current.side === badge.side) {
        cursor = badge.hex;
        onstack?.(badge.hex, badge.side);
      }
    } else if (hex) {
      cursor=hex;
      onhex?.(hex, shift);
    } else {
      leave();
      onempty?.();
    }
  }
  function leave() {
    cursor=null;
    if (hovered !== null) {
      hovered = null;
      onhover?.(null);
    }
  }

  function wheel(e: WheelEvent) {
    e.preventDefault();
    mode="free";leave();
    const r = (e.currentTarget as Element).getBoundingClientRect();
    vb = zoomAt(vb, port, e.deltaY < 0 ? 1.25 : 0.8, e.clientX - r.left, e.clientY - r.top);
  }

  /** The zoom buttons: about the centre of the port. */
  export function zoom(factor: number) {
    mode="free";
    vb = zoomAt(vb, port, factor, port.width / 2, port.height / 2);
  }
  export function fitTheatre() {
    mode="theatre";
    vb = fit(THEATRE_BOUNDS, port);
  }
  /** Remove only the space reserved for a draft. Preserve later pans and zooms. */
  let framed: { placed: ViewBox; centred: ViewBox } | null = null;
  export function closeFrame() {
    if (framed && vb === framed.placed) vb = framed.centred;
    framed = null;
  }

  /** Pan only if none of the highlighted sites can be clicked. The 3D
   * camera projects the SVG and the inset can cover part of the board. */
  export function revealPlacement(target: string) {
    const board = surface.parentElement?.getBoundingClientRect();
    if (!board || !isHex(target)) return;
    const sites = surface.querySelectorAll<SVGPolygonElement>(".placements [data-hex]");
    for (let i = 0; i < sites.length; i++) {
      const site = sites[i];
      const box = site.getBoundingClientRect();
      const x = box.left + box.width / 2, y = box.top + box.height / 2;
      if (x < board.left || x >= board.right || y < board.top || y >= board.bottom) continue;
      const hit = document.elementFromPoint(x, y)?.closest("[data-hex]");
      if (hit?.getAttribute("data-hex") === site.dataset.hex) return;
    }
    // Keep the player's zoom and selection. Only their click places a unit.
    leave();
    mode = "free";
    vb = centreOn(vb, centre(target));
  }

  /** Centre a hex and, if the view is far out, come in to where the labels show. */
  export function goTo(hex: string, offset?: { x: number; y: number }): boolean {
    const id = hex.trim().toUpperCase();
    if (!isHex(id)) return false;
    mode="free";
    let next = centreOn(vb, centre(id));
    if (isFar(next, port)) next = zoomAt(next, port, 3 / scale(next, port), port.width / 2, port.height / 2);
    vb = offset ? panBy(next, port, offset.x, offset.y) : next;
    framed = offset ? { placed: vb, centred: next } : null;
    ongoto?.(id);
    return true;
  }
  function submitGoto(e: SubmitEvent) {
    e.preventDefault();
    gotoError = !goTo(goto);
    if (!gotoError) goto = "";
  }

</script>

<div class="board" class:plainTerrain bind:clientWidth={port.width} bind:clientHeight={port.height}>
  <canvas class="relief" bind:this={relief} aria-hidden="true"></canvas>
  <!-- One delegated handler reads data-hex; the polygons themselves hold no listeners. -->
  <!-- Keyboard access is not a goal of this mission (spec, Non-goals). -->
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <svg
    class="map"
    bind:this={surface}
    class:far
    class:numbers
    class:tint
    role="application"
    aria-label="The theatre map"
    data-testid="map"
    data-scale={px.toFixed(3)}
    {viewBox}
    preserveAspectRatio="xMidYMid meet"
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={up}
    onlostpointercapture={up}
    onpointerleave={leave}
    onwheel={wheel}
  >
    <g class="base">{@html base}</g>
    <g class="overlays">{@render overlays?.(px)}</g>
  </svg>
  {#if game?.combined&&!legend}
    <TheatreInset {game} {vb} jump={goTo} width={port.width}/>
  {/if}
  <form class="controls" onsubmit={submitGoto}>
    <button type="button" title="Zoom in" aria-label="Zoom in" onclick={() => zoom(1.5)}>+</button>
    <button type="button" title="Zoom out" aria-label="Zoom out" onclick={() => zoom(1 / 1.5)}>−</button>
    <button type="button" title="Fit the whole theatre" aria-pressed={mode==="theatre"} onclick={fitTheatre}>Fit</button>
    <button type="button" title="Return to the opening front" aria-pressed={mode==="front"} onclick={()=>{mode="front";onfront?.()}}>Front</button>
    <button type="button" title="Hex coordinates" aria-label="Hex coordinates" aria-pressed={numbers} onclick={()=>numbers=!numbers}>123</button>
    <input
      bind:value={goto}
      class:bad={gotoError}
      placeholder="go to hex"
      aria-label="Go to hex"
      size="8"
      spellcheck="false"
      oninput={() => (gotoError = false)}
    />
    <button type="submit" title="Go to hex" aria-label="Locate hex">→</button>
    <button type="button" title="Map key" aria-label="Map key" aria-expanded={legend} onclick={()=>legend=!legend}>?</button>
  </form>
  {#if legend}
    <div class="key">
      <strong>Map key</strong>
      <span><i class="a"></i> Axis <i class="b"></i> Commonwealth</span>
      <span>The bottom row shows strength, unit symbol and capability. A circular badge counts stacked units. HQ artwork shows the most common combat arm in its stack.</span>
      <span><i class="route"></i> Road &nbsp; <i class="track"></i> Track &nbsp; <i class="rail"></i> Rail</span>
      <span>A dashed ring with a number is a fortification and its level. Three dots are a minefield in the colour of its side, open dots a dummy of your own. An anchor shows one of your ports below its full efficiency, M for mines and B for blocked.</span>
      <span>Broken route lines show unfinished work. Ticks on slopes and escarpments point downhill.</span>
      <button type="button" aria-pressed={tint} onclick={()=>tint=!tint}>Terrain shading {tint?"on":"off"}</button>
      <span>Drag to pan. Pinch or scroll to zoom. Enter a sheet and hex such as C4021 to jump there.</span>
    </div>
  {/if}
  {#if cursor && isHex(cursor)}
    {@const here=hexInfo(cursor)}
    <div class="locator"><strong>{cursor}</strong> · {here.place??here.terrain.replaceAll("-"," ")}</div>
  {/if}
</div>

<style>
  .board {
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background:#28342f;
    isolation:isolate;
  }
  .relief,.board::after { position:absolute;inset:0;width:100%;height:100%;pointer-events:none }
  .board::after {content:"";box-shadow:inset 0 0 32px #271c103d,inset 0 0 4px #271c103d;}
  .map {
    position:relative;
    display: block;
    width: 100%;
    height: 100%;
    touch-action: none;
    cursor: grab;
    user-select: none;
  }
  .controls {
    position: absolute;
    bottom: 0.5rem;
    right: 0.5rem;
    display: flex;
    gap: 2px;
    padding: 4px;
  }
  .controls,.key,.locator {
    z-index:1;box-sizing:border-box;
    color:#fff3da;background:#1f2c26f5;
    border:1px solid #786f55;border-radius:5px;box-shadow:0 2px 6px #2d251539;
    font:500 15px/1.3 Plex,"Arial Narrow",sans-serif;
  }
  .board:has(:global(.inset.expanded:not(.compact))) .locator{bottom:153px}
  .locator{position:absolute;bottom:10px;left:10px;pointer-events:none;padding:6px 11px;letter-spacing:.3px;text-transform:capitalize}
  .key{position:absolute;right:8px;bottom:60px;max-height:calc(100% - 69px);overflow:auto;width:min(290px,95%);display:grid;gap:9px;padding:14px}
  .key i{display:inline-block;margin:0 3px;width:14px;height:14px;vertical-align:-2px}
  .key .a{background:#c35b33}.key .b{background:#397497}
  .key i.route,.key i.track,.key i.rail{width:23px;height:4px;vertical-align:2px}
  .route{border-top:3px solid #ee9462}
  .track{border-top:2px dashed #dcc09b}
  .rail{border-top:3px double #e4e4dd}
  .key strong{font:500 20px Oswald,sans-serif}
  .key button{background:#3e5249;color:#fff3d6;border-radius:3px;cursor:pointer;padding:6px;border:0}
  .controls button {
    min-width: 32px;height:34px;
    padding:0 8px;
    font:600 15px Plex,sans-serif;
    color:inherit;
    background: transparent;
    border: none;
    border-radius: 3px;
    cursor: pointer;
  }
  .controls button:first-child,.controls button:nth-child(2){font-size:20px}
  .controls button:hover,.controls button[aria-pressed=true],.controls button[aria-expanded=true]{background:#42564b;color:#ffcc76}
  .controls input {
    font: inherit;
    font-variant-numeric: tabular-nums;
    text-transform: uppercase;
    width:78px;background:#f4ecd7;color:#262c24;
    border: 1px solid #b9b2a2;
    border-radius: 3px;
    padding: 0 0.3rem;
  }
  .controls input::placeholder {
    text-transform: none;
  }
  .controls input.bad {
    border-color: #a4161a;
    background: #fde8e8;
  }
  @media(max-width:540px) {
    .locator{bottom:auto;top:8px}
    .controls{max-width:calc(100% - 16px);padding:2px;gap:1px}
    .controls button{min-width:25px;padding:0 5px;font-size:14px}
    .controls input{width:66px;min-width:48px}
  }
</style>
