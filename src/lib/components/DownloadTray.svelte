<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { page } from '$app/stores';
  import { goto } from '$app/navigation';
  import { jsFade, jsFly } from '$lib/motion';
  import {
    linkDownloads, retryLink, dismissLink, cancelLink, clearFinishedLinks, PLATFORM_COLORS,
  } from '$lib/stores/reels';
  import type { LinkDownload } from '$lib/stores/reels';
  import { downloads, downloadStats, loadDownloads } from '$lib/stores/downloads';
  import { videoAnchor, overlayOpen } from '$lib/stores/live';

  // Downloads, wherever you are in the app: a small notice at the bottom with
  // the progress, and a sheet with every download behind it.

  const DONE_LINGER_MS = 8000;
  const LIBRARY = '/social';
  const PLAYERS = ['/player', '/watch', '/reel'];

  let open = $state(false);
  let sheetEl = $state<HTMLDialogElement | undefined>();
  let raised = $state(false);
  let downOnScrim = false;

  // Movies and episodes saved from the IPTV library
  let movies = $derived($downloads.filter((d) => d.status === 'downloading'));

  let running = $derived($linkDownloads.filter((d) => d.status === 'downloading'));
  let failed = $derived($linkDownloads.filter((d) => d.status === 'failed'));
  let done = $derived($linkDownloads.filter((d) => d.status === 'done'));
  let active = $derived(running.length + movies.length);
  let total = $derived($linkDownloads.length + movies.length);
  let overall = $derived(
    active ? (running.reduce((s, d) => s + d.progress, 0) + movies.reduce((s, d) => s + Math.max(0, d.progress), 0)) / active : 1,
  );
  let hidden = $derived(PLAYERS.includes($page.url.pathname));

  let headline = $derived.by(() => {
    if (active === 1) return running[0]?.title ?? movies[0]?.channel_name ?? 'Downloading';
    if (active > 1) return `Downloading ${active} videos`;
    if (failed.length) return failed.length === 1 ? 'A download failed' : `${failed.length} downloads failed`;
    return done.length === 1 ? 'Downloaded' : `${done.length} videos downloaded`;
  });
  let detail = $derived.by(() => {
    if (active === 1 && running.length === 1) return progressText(running[0]);
    if (active) return `${Math.round(overall * 100)}%${failed.length ? ` · ${failed.length} failed` : ''}`;
    if (failed.length) return 'Open to try again';
    return done.length === 1 ? done[0].title : 'In your library';
  });

  onMount(() => {
    loadDownloads();
  });

  // Finished and nothing else going on: the notice leaves by itself
  $effect(() => {
    if (open || active || failed.length || !done.length) return;
    const timer = setTimeout(clearFinishedLinks, DONE_LINGER_MS);
    return () => clearTimeout(timer);
  });

  // The video is a native surface above the page: move out from under it
  $effect(() => {
    void $page.url.pathname;
    const anchor = $videoAnchor?.el;
    if (!total || !anchor) {
      raised = false;
      return;
    }
    tick().then(() => {
      const v = anchor.getBoundingClientRect();
      const bottom = innerHeight - 16;
      raised = v.left < 88 + 360 && v.right > 88 && v.bottom > bottom - 64 && v.top < bottom;
    });
  });

  $effect(() => {
    if (!open) return;
    overlayOpen.set(true);
    tick().then(() => sheetEl?.showModal());
    return () => overlayOpen.set(false);
  });

  // Nothing left to show: the sheet has no reason to stay
  $effect(() => {
    if (open && !total) open = false;
  });

  function progressText(d: LinkDownload): string {
    const pct = d.progress > 0 ? `${Math.round(d.progress * 100)}%` : 'Starting…';
    return `${pct}${d.speed ? ` · ${d.speed}` : ''}${d.eta ? ` · ${d.eta} left` : ''}`;
  }

  function speedText(bps: number | undefined): string {
    if (!bps || bps <= 0) return '';
    return bps >= 1048576 ? `${(bps / 1048576).toFixed(1)} MB/s` : `${Math.round(bps / 1024)} KB/s`;
  }

  function go(path: string) {
    open = false;
    goto(path);
  }

  function onKey(e: KeyboardEvent) {
    e.stopPropagation();
    if (e.key === 'Escape') open = false;
  }
</script>

{#if total && !hidden && !open}
  <div class="pill" class:raised class:bad={!active && failed.length > 0} transition:jsFly={{ y: 12, duration: 200 }}>
    <button class="main" onclick={() => (open = true)} aria-label="Show all downloads">
      <span class="icon" aria-hidden="true">
        {#if active}
          <svg class="ring" viewBox="0 0 36 36"><circle cx="18" cy="18" r="15" /><circle class="fill" cx="18" cy="18" r="15" stroke-dasharray="{Math.max(0.03, overall) * 94.25} 94.25" /></svg>
          <svg class="arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v12"/><polyline points="7 12 12 17 17 12"/></svg>
        {:else if failed.length}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><line x1="12" y1="6" x2="12" y2="13"/><line x1="12" y1="17.5" x2="12" y2="17.6"/></svg>
        {:else}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="5 12.5 10 17 19 7"/></svg>
        {/if}
      </span>
      <span class="text">
        <b dir="auto">{headline}</b>
        <small dir="auto">{detail}</small>
      </span>
      {#if total > 1}<span class="count">{total}</span>{/if}
    </button>
    {#if !active}
      <button class="x" onclick={() => { clearFinishedLinks(); failed.forEach((d) => dismissLink(d.id)); }} aria-label="Dismiss">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>
      </button>
    {/if}
    {#if active}<span class="bar" aria-hidden="true"><i style:width="{Math.max(2, overall * 100)}%"></i></span>{/if}
  </div>
{/if}

{#if open}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_click_events_have_key_events -->
  <dialog
    bind:this={sheetEl}
    class="scrim"
    aria-labelledby="downloads-title"
    transition:jsFade={{ duration: 160 }}
    onkeydown={onKey}
    oncancel={(e) => e.preventDefault()}
    onpointerdown={(e) => (downOnScrim = e.target === sheetEl)}
    onclick={(e) => downOnScrim && e.target === sheetEl && (open = false)}
  >
    <div class="sheet" in:jsFly={{ y: 40, duration: 240 }}>
      <span class="grab" aria-hidden="true"></span>
      <header class="head">
        <h2 id="downloads-title">Downloads</h2>
        <span class="sum">{active ? `${active} in progress` : 'Nothing in progress'}</span>
        <span class="grow"></span>
        {#if done.length}<button class="btn ghost" onclick={clearFinishedLinks}>Clear finished</button>{/if}
        <button class="ib" onclick={() => (open = false)} aria-label="Close" title="Close · Esc">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>
        </button>
      </header>

      <ul class="list">
        {#each $linkDownloads as d (d.id)}
          <li class="row" class:failed={d.status === 'failed'}>
            <span class="shot">
              {#if d.thumbnail}<img src={d.thumbnail} alt="" referrerpolicy="no-referrer" />{/if}
            </span>
            <span class="info">
              <b dir="auto">{d.title}</b>
              {#if d.status === 'failed'}
                <small class="bad" title={d.error}>Failed{d.error ? `: ${d.error}` : ''}</small>
              {:else if d.status === 'done'}
                <small><span style:color={PLATFORM_COLORS[d.platform]}>{d.platform}</span> · In your library</small>
              {:else}
                <small><span style:color={PLATFORM_COLORS[d.platform]}>{d.platform}</span> · {progressText(d)}</small>
                <span class="bar"><i style:width="{Math.max(2, d.progress * 100)}%"></i></span>
              {/if}
            </span>
            {#if d.status === 'failed'}
              <button class="btn ghost" onclick={() => retryLink(d)}>Retry</button>
              <button class="ib" onclick={() => dismissLink(d.id)} aria-label="Remove from the list">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>
              </button>
            {:else if d.status === 'done'}
              <span class="ok" aria-label="Finished">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="5 12.5 10 17 19 7"/></svg>
              </span>
            {:else}
              <button class="btn ghost" onclick={() => cancelLink(d.id)}>Cancel</button>
            {/if}
          </li>
        {/each}
        {#each movies as d (d.id)}
          <li class="row">
            <span class="shot film" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/></svg>
            </span>
            <span class="info">
              <b dir="auto">{d.channel_name ?? 'Video'}</b>
              <small>{Math.round(Math.max(0, d.progress) * 100)}%{speedText($downloadStats[d.id]?.speed_bps) ? ` · ${speedText($downloadStats[d.id]?.speed_bps)}` : ''}</small>
              <span class="bar"><i style:width="{Math.max(2, d.progress * 100)}%"></i></span>
            </span>
          </li>
        {/each}
      </ul>

      <footer class="foot">
        <button class="btn ghost" onclick={() => go(LIBRARY)}>Open library</button>
        <button class="btn ghost" onclick={() => go('/downloads')}>Movie downloads</button>
      </footer>
    </div>
  </dialog>
{/if}

<style>
  /* Bottom left, clear of the mini player in the bottom right corner */
  .pill {
    position: fixed;
    left: 88px;
    bottom: 16px;
    z-index: 390;
    width: min(360px, calc(100vw - 104px));
    display: flex;
    align-items: center;
    border-radius: 14px;
    overflow: hidden;
    background: oklch(var(--n210));
    box-shadow: 0 24px 50px -16px oklch(0 0 0 / 0.9), 0 0 0 1px oklch(var(--n1000) / 0.1);
  }
  .pill.raised { bottom: auto; top: 16px; }
  .pill.bad { box-shadow: 0 24px 50px -16px oklch(0 0 0 / 0.9), 0 0 0 1px oklch(0.58 0.225 27 / 0.55); }
  .main {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 11px 14px 13px 12px;
    background: none;
    color: var(--color-text);
    text-align: left;
  }
  .main:hover { background: oklch(var(--n1000) / 0.05); }
  .main:focus-visible { outline: 2px solid var(--color-text); outline-offset: -2px; border-radius: 14px; }

  .icon { position: relative; flex: none; width: 36px; height: 36px; display: grid; place-items: center; border-radius: 50%; background: oklch(var(--n1000) / 0.07); }
  .icon :global(svg) { width: 17px; height: 17px; }
  .pill.bad .icon { background: oklch(0.58 0.225 27 / 0.18); color: var(--color-accent-soft); }
  .icon .ring { position: absolute; inset: 0; width: 36px; height: 36px; transform: rotate(-90deg); }
  .ring circle { fill: none; stroke: oklch(var(--n1000) / 0.12); stroke-width: 3; }
  .ring .fill { stroke: var(--color-accent); stroke-linecap: round; transition: stroke-dasharray 300ms var(--ease-out); }
  .icon .arrow { width: 15px; height: 15px; }

  .text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
  .text b, .info b { font-size: 0.875rem; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-align: left; }
  .text small, .info small { font-size: 0.75rem; font-weight: 600; color: var(--color-text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-align: left; }
  .count { flex: none; min-width: 24px; height: 24px; padding: 0 7px; display: grid; place-items: center; border-radius: 12px; background: oklch(var(--n1000) / 0.1); font-size: 0.75rem; font-weight: 800; }
  .x { flex: none; width: 30px; height: 30px; margin-right: 10px; display: grid; place-items: center; border-radius: 50%; background: none; color: var(--color-text-muted); }
  .x:hover { background: oklch(var(--n1000) / 0.1); color: var(--color-text); }
  .x :global(svg) { width: 13px; height: 13px; }

  .bar { display: block; height: 3px; border-radius: 2px; background: oklch(var(--n1000) / 0.1); overflow: hidden; }
  .bar i { display: block; height: 100%; border-radius: 2px; background: var(--color-accent); transition: width 300ms var(--ease-out); }
  .pill > .bar { position: absolute; left: 0; right: 0; bottom: 0; border-radius: 0; }

  /* The sheet: rises from the bottom edge. No backdrop-filter (WebKitGTK repaints it slowly). */
  .scrim {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    max-width: none;
    max-height: none;
    margin: 0;
    padding: 0;
    border: none;
    background: oklch(0 0 0 / 0.6);
    color: var(--color-text);
  }
  .scrim[open] { display: flex; justify-content: center; align-items: flex-end; }
  .scrim::backdrop { background: none; }
  .sheet {
    width: min(640px, 100%);
    max-height: min(72vh, 640px);
    display: flex;
    flex-direction: column;
    border-radius: 18px 18px 0 0;
    background: var(--color-surface);
    box-shadow: 0 0 0 1px var(--color-border), 0 -30px 80px -20px oklch(0 0 0 / 0.8);
  }
  .grab { flex: none; align-self: center; width: 40px; height: 4px; margin-top: 8px; border-radius: 2px; background: oklch(var(--n1000) / 0.18); }
  .head { flex: none; display: flex; align-items: center; gap: 10px; padding: 10px 14px 12px 20px; }
  .head h2 { font-size: 1.0625rem; font-weight: 700; }
  .sum { font-size: 0.8125rem; color: var(--color-text-muted); }
  .grow { flex: 1; }

  .list { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 6px; padding: 2px 14px 14px; }
  .row { display: flex; align-items: center; gap: 12px; padding: 8px 10px 8px 8px; border-radius: 10px; background: var(--color-base); box-shadow: inset 0 0 0 1px var(--color-border); }
  .row.failed { box-shadow: inset 0 0 0 1px oklch(0.58 0.225 27 / 0.5); }
  .shot { flex: none; width: 88px; height: 50px; display: grid; place-items: center; border-radius: 6px; overflow: hidden; background: oklch(var(--n140)); color: var(--color-text-muted); }
  .shot img { width: 100%; height: 100%; object-fit: cover; }
  .shot.film :global(svg) { width: 22px; height: 22px; }
  .info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
  .info small.bad { color: var(--color-accent-soft); }
  .ok { flex: none; width: 32px; height: 32px; display: grid; place-items: center; border-radius: 50%; background: oklch(0.7 0.17 150 / 0.16); color: oklch(0.78 0.17 150); }
  .ok :global(svg) { width: 15px; height: 15px; }

  .foot { flex: none; display: flex; gap: 8px; padding: 12px 14px 14px; border-top: 1px solid var(--color-border); }
  .btn {
    flex: none;
    height: 34px;
    padding: 0 13px;
    border-radius: 8px;
    font-size: 0.8125rem;
    font-weight: 700;
    white-space: nowrap;
  }
  .btn.ghost { background: oklch(var(--n1000) / 0.08); color: var(--color-text); }
  .btn.ghost:hover { background: oklch(var(--n1000) / 0.14); }
  .ib { flex: none; width: 34px; height: 34px; display: grid; place-items: center; border-radius: 8px; background: none; color: var(--color-text-muted); }
  .ib:hover { background: oklch(var(--n1000) / 0.08); color: var(--color-text); }
  .ib :global(svg) { width: 17px; height: 17px; }
  .btn:focus-visible, .ib:focus-visible, .x:focus-visible { outline: 2px solid var(--color-text); outline-offset: 2px; }
</style>
