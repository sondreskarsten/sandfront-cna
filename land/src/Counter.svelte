<svelte:options namespace="svg" />

<script lang="ts">
  // One counter, drawn from the piece (spec, *Counters*): a band in the
  // nation's colour, a NATO frame with a branch glyph, the size mark,
  // the abbreviation and ID code, TOE and CPA, and the small markers.
  // Drawn in a COUNTER x COUNTER box with its origin at the top-left.
  import { COUNTER, glyphFor, label, shown, sizeMark, type Marker, type Glyph } from "./counters";
  import type { Piece } from "./types";

  let { piece, markers = [], muted = false, branch }: { piece: Piece; markers?: Marker[]; muted?: boolean; branch?: Glyph } = $props();

  const S = COUNTER;
  const glyph = $derived(glyphFor(piece.kind, piece.unit_type));
  const text = $derived(label(piece));
  const size = $derived(sizeMark(piece.equivalent));
  const isSupply = $derived(glyph === "supply");
  const nation = $derived(piece.nation ?? piece.side);
  // HQ silhouettes use the predominant branch visible in the stack.
  // The symbol, title, size and numbers are always those of the top piece.
  const art=(globalThis as typeof globalThis & {FieldArt?:{icon:(type:string)=>string}}).FieldArt;
  const arm=$derived(glyph==="hq"&&branch?branch:glyph);
  const silhouette=$derived(arm==="infantry"?"infantry":arm==="armour"?"armor":
    arm==="artillery"||arm==="anti-tank"||arm==="anti-air"?"guns":
    arm==="recce"||arm==="supply"||arm==="engineer"?"motor":"");
  const plate=$derived(silhouette&&art?art.icon(silhouette).replace("<svg ",'<svg width="17" height="9" '):"");

  // The frame: a NATO rectangle in the middle of the counter.
  const fw = S * 0.5;
  const fh = S * 0.32;
  const fx = (S - fw) / 2;
  const fy = S * 0.39;
  const cx = S / 2;
  const cy = fy + fh / 2;
  const toe = $derived(isSupply ? "" : shown(piece.toe));
  const cpa = $derived(piece.cpa ?? "");
  // A long abbreviation is squeezed to the room left of the ID code, so it
  // never runs into it; widths are a system-ui estimate (~0.62 em a
  // character for the name at 4.2 map units, a generous ~0.8 em for the code at 3.6).
  const room = $derived(S * 0.86 - (piece.id_code ? piece.id_code.length * 3.6 * 0.8 + S * 0.08 : 0));
  const squeeze = $derived(text.short.length * 4.2 * 0.62 > room ? room : undefined);
</script>

<g class="counter side-{piece.side} nation-{nation}" class:muted>
  <rect class="shadow" x=".65" y=".95" width={S} height={S} rx={S * 0.06} />
  <rect class="body" width={S} height={S} rx={S * 0.06} />
  <rect class="band" x=".5" y=".55" width={S-1} height={S * 0.23} rx={S * 0.04} />
  <path class="bevel" d="M.9 {S-.9}V.9H{S-.9}" />
  <path class="edge" d="M.9 {S-.9}H{S-.9}V.9" />
  <text class="abbr" x={S * 0.07} y={S * 0.204} textLength={squeeze} lengthAdjust={squeeze ? "spacingAndGlyphs" : undefined}>{text.short}</text>
  {#if piece.id_code}<text class="code" x={S * 0.93} y={S * 0.204}>{piece.id_code}</text>{/if}
  {#if size}<text class="size" x={cx} y={fy - S * 0.025}>{size}</text>{/if}
  {#if plate}
    <g class="silhouette" transform="translate({piece.side==='axis'?cx-8.5:cx+8.5} {S*.395}) scale({piece.side==='axis'?1:-1} 1)" aria-hidden="true">{@html plate}</g>
  {/if}
  <g transform={plate ? 'translate('+(cx*.36)+' '+(S*.843-cy*.64)+') scale(.64)' : undefined}>
  <rect class="frame" x={fx} y={fy} width={fw} height={fh} />
  {#if glyph === "infantry"}
    <path class="glyph" d="M {fx} {fy} L {fx + fw} {fy + fh} M {fx + fw} {fy} L {fx} {fy + fh}" />
  {:else if glyph === "armour"}
    <ellipse class="glyph" {cx} {cy} rx={fw * 0.32} ry={fh * 0.32} />
  {:else if glyph === "artillery"}
    <circle class="glyph filled" {cx} {cy} r={fh * 0.22} />
  {:else if glyph === "recce"}
    <path class="glyph" d="M {fx} {fy + fh} L {fx + fw} {fy}" />
  {:else if glyph === "engineer"}
    <path class="glyph" d="M {fx + fw * 0.2} {fy + fh * 0.7} V {fy + fh * 0.3} H {fx + fw * 0.8} V {fy + fh * 0.7} M {cx} {fy + fh * 0.3} V {fy + fh * 0.7}" />
  {:else if glyph === "supply"}
    <path class="glyph" d="M {fx + fw * 0.2} {fy + fh * 0.3} H {fx + fw * 0.8} M {fx + fw * 0.2} {fy + fh * 0.5} H {fx + fw * 0.8} M {fx + fw * 0.2} {fy + fh * 0.7} H {fx + fw * 0.8}" />
  {:else if glyph === "hq" || glyph === "anti-tank" || glyph === "anti-air" || glyph === "commander" || glyph === "workshop" || glyph === "ground-support"}
    <text class="glyph-text" x={cx} y={cy + fh * 0.17}>{glyph === "hq" ? "HQ" : glyph === "anti-tank" ? "AT" : glyph === "anti-air" ? "AA" : glyph === "workshop" ? "TR" : glyph === "ground-support" ? "GS" : "C"}</text>
  {:else}
    <text class="glyph-text" x={cx} y={cy + fh * 0.17}>?</text>
  {/if}
  </g>
  <text class="toe" x={S * 0.075} y={S * 0.932}>{toe}</text>
  <text class="cpa" x={S * 0.925} y={S * 0.932}>{cpa}</text>
  {#each markers as m, i (m)}
    <g class="marker {m}" transform="translate({S * 0.96} {S * 0.3 + i * S * 0.2})">
      <circle r={S * 0.09} />
      <text y={S * 0.035}>{m === "hidden" ? "H" : m === "reserve-I" ? "I" : m === "reserve-II" ? "II" : m === "contact" ? "C" : m === "engaged" ? "E" : m === "pinned" ? "P" : "F"}</text>
    </g>
  {/each}
</g>

<style>
  .counter text {
    font-family: Plex, sans-serif;
    pointer-events: none;
    fill: #fff5dc;
  }
  .silhouette {color:#fff3d2;pointer-events:none}
  .shadow {fill:#3f280e63}
  .bevel,.edge {stroke-width:.7;fill:none;stroke-linejoin:round}
  .bevel {stroke:#fff2bf7d}
  .edge {stroke:#34201d63}
  .body {
    stroke-width: 0.8;
  }
  .side-axis .body { stroke: #702c18;fill:#b9502c }
  .side-cw .body { stroke: #173951;fill:#2c6183 }
  /* Nation bands: Axis warm, Commonwealth cool. */
  .nation-it .band,.nation-axis .band { fill: #893212; }
  .nation-de .band { fill: #574431; }
  .nation-cw .band { fill: #193e57; }
  .abbr { font-size: 4.65px; font-weight: 700; }
  .code { font-size: 3.9px; text-anchor: end; }
  .size { font-size: 3.4px; text-anchor: middle; font-weight: 600; }
  .frame { fill: #fceccd; stroke-width: 0.7; }
  .side-axis .frame, .side-axis .glyph { stroke: #7a2e1f; }
  .side-cw .frame, .side-cw .glyph { stroke: #1f3a5f; }
  .glyph { fill: none; stroke-width: 0.8; }
  .glyph.filled { fill: currentColor; stroke: none; }
  .side-axis .glyph.filled { fill: #7a2e1f; }
  .side-cw .glyph.filled { fill: #1f3a5f; }
  .counter .glyph-text {fill:#253429;font-size: 5.5px; font-weight: 700; text-anchor: middle; }
  .counter .toe,.counter .cpa {font:500 4.9px Oswald,sans-serif}
  .cpa {text-anchor: end;}
  .marker circle { stroke: #fff; stroke-width: 0.5; }
  .marker text { font-size: 3px; font-weight: 700; text-anchor: middle; fill: #fff; }
  .marker.reserve-I circle, .marker.reserve-II circle { fill: #b8860b; }
  .marker.contact circle { fill: #e07b00; }
  .marker.engaged circle { fill: #b3261e; }
  .marker.pinned circle { fill: #555; }
  .marker.hidden circle { fill: #6a1b9a; }
  .marker.forward circle { fill: #2e7d32; }
  .muted { opacity: 0.55; }
</style>
