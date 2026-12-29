<script lang="ts">
  // The game's history as the engine told it (spec, *Log*), newest at
  // the bottom and kept in view.
  import { logPage, PAGE_SIZE, type LogEntry } from "./log";

  let { entries }: { entries: LogEntry[] } = $props();

  let list: HTMLElement | undefined = $state();
  // Hold an older page steady as orders arrive. A new game or a load
  // replaces the first entry and always opens on the latest page.
  let cursor = $state.raw<{ first: LogEntry; end: number } | null>(null);
  const end = $derived(cursor && cursor.first === entries[0] ? cursor.end : entries.length);
  const latest = $derived(end === entries.length);
  const page = $derived(logPage(entries, end));
  function show(stop: number) {
    cursor = stop < entries.length ? { first: entries[0], end: stop } : null;
  }
  $effect(() => {
    void end;
    if (list) list.scrollTop = latest ? list.scrollHeight : 0;
  });
</script>

<section class="log" data-testid="log">
  <div class="heading">
    <h3>Session log</h3>
    {#if entries.length > PAGE_SIZE}
      <nav aria-label="Session log pages">
        <button disabled={!page.start} onclick={() => show(page.start)}>Older</button>
        <button disabled={latest} onclick={() => show(end + PAGE_SIZE)}>Newer</button>
        <button disabled={latest} onclick={() => show(entries.length)}>Latest</button>
      </nav>
    {/if}
  </div>
  <!-- Panorama follows the live log even while the player reads older lines. -->
  <ol bind:this={list} data-testid="log-entries"
      aria-label={end ? `Session log, lines ${page.start + 1} to ${end} of ${entries.length}` : "Session log"}
      data-third-last={entries.at(-3)?.text} data-second-last={entries.at(-2)?.text} data-last={entries.at(-1)?.text}>
    {#if page.clock}<li class="header">{page.clock.text} (continued)</li>{/if}
    {#each page.lines as e, i (page.start + i)}
      <li class={e.kind}>{e.text}</li>
    {:else}
      <li class="empty">Continue campaign restores your position. The session log starts fresh.</li>
    {/each}
  </ol>
</section>

<style>
  .log {
    display: flex;
    flex-direction: column;
    min-height: 0;
    font: 13px/1.35 system-ui, sans-serif;
    color: #1b1b1b;
  }
  .heading, nav {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 4px;
    flex-wrap: wrap;
  }
  button {
    background: #f4efdf;
    color: #26352f;
    border: 1px solid #a99c7d;
    border-radius: 3px;
    font: 600 12px/1.4 system-ui, sans-serif;
    padding: 2px 5px;
  }
  button:enabled:hover {
    background: #f9d792;
  }
  h3 {
    margin: 0 0 0.3rem;
    font-size: 14px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: #333;
  }
  ol {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    margin: 0;
    padding: 0.3rem 0.5rem;
    list-style: none;
    background: #fbf8f0;
    border: 1px solid #d8d1c0;
    border-radius: 4px;
  }
  li {
    padding: 0.1rem 0;
  }
  .header {
    margin-top: 0.4rem;
    font-weight: 700;
    color: #1f2a33;
    border-bottom: 1px solid #d8d1c0;
  }
  .header:first-child {
    margin-top: 0;
  }
  .illegal {
    color: #a4161a;
  }
  .empty {
    color: #56544d;
    font-style: italic;
  }
</style>
