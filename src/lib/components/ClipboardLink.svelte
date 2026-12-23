<script lang="ts">
  import { tick } from 'svelte';
  import { get } from 'svelte/store';
  import { page } from '$app/stores';
  import { jsFly } from '$lib/motion';
  import { clipboardLink } from '$lib/tauri';
  import { videoLink, sameVideo } from '$lib/clipboardLink';
  import type { VideoLink } from '$lib/clipboardLink';
  import { clipboardLinks } from '$lib/stores/settings';
  import { reels, reelsLoaded, loadReels, linkDownloads, PLATFORM_COLORS } from '$lib/stores/reels';
  import { videoAnchor, overlayOpen } from '$lib/stores/live';
  import LinkAdd from '$lib/components/LinkAdd.svelte';

  // Copy a video link anywhere (the browser, a chat) and this card offers to
  // download it. "Download" opens the usual Add-from-link dialog (progress then
  // shows in the downloads tray); ignored, the card leaves by itself and that
  // link is never offered again.

  const CHECK_MS = 1500;
  const AUTO_CLOSE_MS = 12000;
  const SEEN_KEY = 'jotv.clipboardLink';
  const LIBRARY = '/social';
  const PLAYERS = ['/player', '/watch', '/reel'];

  let offer = $state<VideoLink | null>(null);
  /** Found while a full-window player was up: shown once it closes */
  let waiting = $state<VideoLink | null>(null);
  let dialogUrl = $state<string | null>(null);
  let el = $state<HTMLDivElement | undefined>();
  let held = $state(false);
  let shownAt = $state(0);
  let now = $state(0);

  let frame = 0;
  let checking = false;
  let lastText = '';
  let coveredVideo = false;

  let inPlayer = $derived(PLAYERS.includes($page.url.pathname));
  let remaining = $derived(held ? 1 : Math.max(0, 1 - (now - shownAt) / AUTO_CLOSE_MS));

  function seen(): string {
    try { return localStorage.getItem(SEEN_KEY) ?? ''; } catch { return ''; }
  }

  async function check() {
    if (checking) return;
    checking = true;
    try {
      const text = await clipboardLink();
      if (!text || text === lastText) return;
      lastText = text;
      const link = videoLink(text);
      if (!link || link.key === seen()) return;
      try { localStorage.setItem(SEEN_KEY, link.key); } catch {}
      if (!get(reelsLoaded)) await loadReels().catch(() => {});
      const have =
        get(reels).some((r) => sameVideo(r.url, link.url)) ||
        get(linkDownloads).some((d) => sameVideo(d.request.url, link.url));
      if (!have) waiting = link;
    } catch {
      // Outside the desktop app, or the clipboard is unreadable: nothing to offer
    } finally {
      checking = false;
    }
  }

  // Watch the clipboard while the setting is on
  $effect(() => {
    if (!$clipboardLinks) {
      waiting = null;
      close();
      return;
    }
    check();
    const timer = setInterval(check, CHECK_MS);
    addEventListener('focus', check);
    return () => {
      clearInterval(timer);
      removeEventListener('focus', check);
    };
  });

  // Never over a film: hold the offer until the player is closed
  $effect(() => {
    if (!waiting || inPlayer || dialogUrl !== null) return;
    const link = waiting;
    waiting = null;
    // Another dialog is open (the library's own link dialog): the card would sit dead under it
    if (document.querySelector('dialog[open]')) return;
    show(link);
  });

  async function show(link: VideoLink) {
    close();
    offer = link;
    held = false;
    shownAt = now = performance.now();
    const loop = () => {
      now = performance.now();
      if (!offer) return;
      if (!held && now - shownAt > AUTO_CLOSE_MS) return close();
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    await tick();
    avoidVideo();
  }

  // The video is a native surface above the page: never sit under it
  function avoidVideo() {
    const v = $videoAnchor?.el.getBoundingClientRect();
    const r = el?.getBoundingClientRect();
    if (!v || !r) return;
    if (r.left < v.right && r.right > v.left && r.top < v.bottom && r.bottom > v.top) {
      coveredVideo = true;
      overlayOpen.set(true);
    }
  }

  function close() {
    cancelAnimationFrame(frame);
    offer = null;
    if (coveredVideo) {
      coveredVideo = false;
      overlayOpen.set(false);
    }
  }

  function download() {
    if (!offer) return;
    const url = offer.url;
    close();
    dialogUrl = url;
    overlayOpen.set(true);
  }

  function closeDialog() {
    dialogUrl = null;
    overlayOpen.set(false);
  }

  function onKey(e: KeyboardEvent) {
    if (offer && e.key === 'Escape') {
      e.stopPropagation();
      close();
    }
  }

  function onPaste() {
    // Pasted into the library: its own dialog takes the link from here
    if (offer && $page.url.pathname === LIBRARY) close();
  }

  function short(url: string): string {
    return url.replace(/^https?:\/\/(www\.)?/i, '');
  }
</script>

<svelte:window onkeydowncapture={onKey} onpaste={onPaste} />

{#if offer}
  <div
    class="card"
    bind:this={el}
    role="dialog"
    aria-label="Download the copied video link"
    tabindex="-1"
    onpointerenter={() => (held = true)}
    onpointerleave={() => { held = false; shownAt = performance.now(); }}
    onfocusin={() => (held = true)}
    transition:jsFly={{ y: -10, duration: 200 }}
  >
    <div class="head">
      {#if offer.thumbnail}
        <img class="shot" src={offer.thumbnail} alt="" referrerpolicy="no-referrer" />
      {:else}
        <span class="mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 007.5.5l3-3a5 5 0 00-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 00-7.5-.5l-3 3a5 5 0 007 7l1.7-1.7"/></svg>
        </span>
      {/if}
      <div class="titles">
        <b>Download this video?</b>
        <span class="site" style:--c={PLATFORM_COLORS[offer.site] ?? 'oklch(var(--n600))'}>{offer.site} link copied</span>
      </div>
      <button class="x" onclick={close} aria-label="Close" title="Close · Esc">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>
      </button>
    </div>
    <p class="link" dir="ltr" title={offer.url}>{short(offer.url)}</p>
    <div class="foot">
      <button class="btn ghost" onclick={close}>Not now</button>
      <button class="btn primary" onclick={download}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11"/><polyline points="7 10 12 15 17 10"/><path d="M4 19.5h16"/></svg>
        Download
      </button>
    </div>
    <span class="timer" aria-hidden="true"><i style:transform="scaleX({remaining})"></i></span>
  </div>
{/if}

{#if dialogUrl !== null}
  {#key dialogUrl}
    <LinkAdd initialUrl={dialogUrl} onclose={closeDialog} />
  {/key}
{/if}

<style>
  /* Top right: the mini player owns the bottom right corner */
  .card {
    position: fixed;
    top: 16px;
    right: 16px;
    z-index: 400;
    width: min(360px, calc(100vw - 32px));
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 14px;
    border-radius: 14px;
    overflow: hidden;
    background: oklch(var(--n210));
    box-shadow: 0 28px 60px -16px oklch(0 0 0 / 0.9), 0 0 0 1px oklch(var(--n1000) / 0.1);
  }
  .card:focus { outline: none; }

  .head { display: flex; align-items: center; gap: 11px; }
  .shot { flex: none; width: 72px; aspect-ratio: 16 / 9; border-radius: 7px; object-fit: cover; background: oklch(var(--n140)); }
  .mark {
    flex: none;
    width: 38px;
    height: 38px;
    display: grid;
    place-items: center;
    border-radius: 10px;
    background: oklch(0.58 0.225 27 / 0.16);
    color: var(--color-accent-soft);
  }
  .mark :global(svg) { width: 19px; height: 19px; }
  .titles { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
  .titles b { font-size: 0.9375rem; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .titles span { font-size: 0.75rem; color: var(--color-text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-align: left; }
  .site { display: inline-flex; align-items: center; gap: 6px; font-weight: 600; }
  .site::before { content: ''; flex: none; width: 7px; height: 7px; border-radius: 50%; background: var(--c); }
  .x { flex: none; align-self: flex-start; width: 28px; height: 28px; display: grid; place-items: center; border-radius: 50%; background: none; color: var(--color-text-muted); }
  .x:hover { background: oklch(var(--n1000) / 0.1); color: var(--color-text); }
  .x :global(svg) { width: 13px; height: 13px; }

  .link {
    padding: 7px 10px;
    border-radius: 7px;
    background: oklch(var(--n1000) / 0.05);
    font-size: 0.75rem;
    color: oklch(var(--n880));
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    text-align: left;
  }

  .foot { display: flex; justify-content: flex-end; gap: 8px; }
  .btn {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    height: 34px;
    padding: 0 14px;
    border-radius: 8px;
    font-size: 0.8125rem;
    font-weight: 800;
    white-space: nowrap;
  }
  .btn :global(svg) { width: 16px; height: 16px; }
  .btn.primary { background: var(--color-accent); color: var(--color-on-accent); }
  .btn.primary:hover { background: var(--color-accent-hover); }
  .btn.ghost { background: oklch(var(--n1000) / 0.1); color: var(--color-text); }
  .btn.ghost:hover { background: oklch(var(--n1000) / 0.18); }
  .btn:focus-visible, .x:focus-visible { outline: 2px solid var(--color-text); outline-offset: 2px; }

  /* Time left before it closes by itself */
  .timer { position: absolute; left: 0; right: 0; bottom: 0; height: 2px; background: oklch(var(--n1000) / 0.06); }
  .timer i { display: block; height: 100%; background: var(--color-accent); transform-origin: left; }
</style>
