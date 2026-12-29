<script lang="ts">
  import type { Duty } from "./role-journal";
  let {duty, size=36}:{duty:Duty;size?:number}=$props()
</script>

<svg width={size} height={size} viewBox="0 0 48 48" fill="none" stroke="currentColor"
     stroke-linejoin="round" stroke-linecap="round" stroke-width="1.6" aria-hidden="true">
  <circle cx="24" cy="24" r="22" fill="#132f40"/>
  <path d="M7 18a18 18 0 0 1 34 0 M7 30a18 18 0 0 0 34 0" opacity=".5"/>
  {#if duty==='chief'}
    <path d="m24 8 3 12 11 4-11 3-3 13-3-13-11-3 11-4z"/>
    <path d="m24 9 3 11-3 4-3 3 3 11V9" fill="currentColor"/>
    <path d="m15 15 4 4m14-4-4 4m4 14-4-4m-14 4 4-4"/>
  {:else if duty==='logistics'}
    <path d="M9 17h18v12H9zm18 3h6l5 6v3H27M30 21v5h7M9 26h18"/>
    <path d="M13 20v3m4-3v3m4-3v3"/>
    <circle cx="16" cy="30" r="3" fill="#132f40"/><circle cx="32" cy="30" r="3" fill="#132f40"/>
  {:else if duty==='rear'}
    <path d="M10 32h28l-2-5h-3V16h-4v4h-3v-4h-4v4h-3v-4h-4v11h-3z"/>
    <path d="M21 32v-4a3 3 0 0 1 6 0v4M15 23h18M24 15v-5l7 2-7 1"/>
  {:else if duty==='air'}
    <path d="m24 9 2 4 1 7 12 7v2l-13-3-1 7 4 3v1l-5-1-5 1v-1l4-3-1-7-13 3v-2l12-7 1-7z" fill="currentColor"/>
  {:else}
    <path d="M13 11l6 3 16 19-2 2-19-18zm22 0-6 3-16 19 2 2 19-18z" fill="#132f40"/>
    <path d="m26 34 8-8m-20 0 8 8m-8 0-3 3m23-3 3 3" stroke-width="2.5"/>
  {/if}
</svg>
<style>svg{flex:none;display:block}</style>
