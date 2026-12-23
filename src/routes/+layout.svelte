<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/stores';
  import { afterNavigate } from '$app/navigation';
  import Sidebar from '$lib/components/Sidebar.svelte';
  import VideoSurface from '$lib/components/VideoSurface.svelte';
  import SearchPalette from '$lib/components/SearchPalette.svelte';
  import FavoriteSaved from '$lib/components/FavoriteSaved.svelte';
  import ClipboardLink from '$lib/components/ClipboardLink.svelte';
  import DownloadTray from '$lib/components/DownloadTray.svelte';
  import { setupDownloadListeners } from '$lib/stores/downloads';
  import { syncOnLaunch } from '$lib/stores/sync';
  import { theme, loadSettings } from '$lib/stores/settings';
  import '@fontsource-variable/inter';
  import '@fontsource/ibm-plex-sans-arabic/arabic-400.css';
  import '@fontsource/ibm-plex-sans-arabic/arabic-500.css';
  import '@fontsource/ibm-plex-sans-arabic/arabic-600.css';
  import '@fontsource/ibm-plex-sans-arabic/arabic-700.css';
  import '../app.css';

  let { children } = $props();

  // Full-window players: no sidebar, no page padding
  let isPlayerRoute = $derived(['/player', '/watch', '/reel'].includes($page.url.pathname));

  // Pages scroll inside <main>; start new pages at the top. Back/forward is
  // handled by each page's snapshot (see $lib/scroll).
  afterNavigate((nav) => {
    if (nav.type !== 'popstate') document.querySelector('main')?.scrollTo({ top: 0 });
  });

  // Theme: a data attribute on <html> switches the colour tokens (see app.css).
  // Also kept in localStorage so app.html can set it before the first paint.
  $effect(() => {
    const t = $theme === 'light' ? 'light' : 'dark';
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem('jotv.theme', t); } catch {}
  });

  onMount(() => {
    let cleanup: (() => void) | undefined;

    loadSettings();

    setupDownloadListeners().then((unlisten) => {
      cleanup = unlisten;
    });

    syncOnLaunch().catch((e) => console.error('Launch sync failed:', e));

    return () => {
      cleanup?.();
    };
  });
</script>

<svelte:head>
  <title>JoTV</title>
</svelte:head>

{#if !isPlayerRoute}
  <Sidebar />
{/if}

<VideoSurface />
<SearchPalette />
<FavoriteSaved />
<ClipboardLink />
<DownloadTray />

<main class:has-sidebar={!isPlayerRoute} class:cinema-mode={isPlayerRoute} class:dark-zone={isPlayerRoute}>
  {@render children()}
</main>

<style>
  main.has-sidebar {
    margin-left: 72px;
    height: 100vh;
    overflow-y: auto;
    /* Never scroll sideways: a stray scrollIntoView or wide child would shift every page */
    overflow-x: clip;
    padding: 24px;
  }

  main.cinema-mode {
    height: 100vh;
    width: 100vw;
    overflow: hidden;
    padding: 0;
  }
</style>
