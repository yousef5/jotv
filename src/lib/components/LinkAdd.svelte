<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import { jsFade, jsScale } from '$lib/motion';
  import { getSocialVideoInfo, checkYtdlp, reelCategorySave } from '$lib/tauri';
  import type { SocialVideoInfo } from '$lib/tauri';
  import {
    reels, reelCats, categoryOptions, addFromLink, fmtDuration, cleanTitle, titleHashtags, PLATFORM_COLORS,
  } from '$lib/stores/reels';
  import Dropdown from '$lib/components/Dropdown.svelte';
  import TagInput from '$lib/components/TagInput.svelte';

  // A dialog: paste a link → preview → pick quality, category and tags → it
  // downloads straight into the library.

  let {
    initialUrl = '',
    categoryId = null,
    onclose,
  }: { initialUrl?: string; categoryId?: number | null; onclose: () => void } = $props();

  const SITES = ['YouTube', 'Instagram', 'TikTok', 'Facebook', 'X', 'Reddit', 'Vimeo', 'Twitch', '+1000 more'];

  // Seeded once from the props: the dialog is remounted for each new link
  let url = $state(untrack(() => initialUrl));
  let fetching = $state(false);
  let error = $state('');
  let missingTool = $state(false);
  let info = $state<SocialVideoInfo | null>(null);
  let name = $state('');
  let format = $state('');
  let category = $state(untrack(() => (categoryId === null ? '' : String(categoryId))));
  let tags = $state<string[]>([]);
  let allTags = $derived.by(() => {
    const m = new Map<string, string>();
    for (const r of $reels) for (const t of r.tags) if (!m.has(t.toLowerCase())) m.set(t.toLowerCase(), t);
    return [...m.values()].sort((a, b) => a.localeCompare(b));
  });

  // New category right here
  let newCat = $state<{ name: string; parent: string } | null>(null);
  let newCatEl = $state<HTMLInputElement | undefined>();
  let newCatError = $state('');
  let parentOptions = $derived([
    { value: '', label: 'Main category' },
    ...$reelCats.filter((c) => c.parent_id === null).map((c) => ({ value: String(c.id), label: `Inside ${c.name}` })),
  ]);

  async function openNewCat() {
    // Default: a sub-category of the chosen main category
    const cur = $reelCats.find((c) => String(c.id) === category);
    const main = cur ? (cur.parent_id ?? cur.id) : null;
    newCat = { name: '', parent: main === null ? '' : String(main) };
    newCatError = '';
    await tick();
    newCatEl?.focus({ preventScroll: true });
  }

  async function createCat() {
    if (!newCat || !newCat.name.trim()) return;
    try {
      const c = await reelCategorySave(null, newCat.name, newCat.parent === '' ? null : Number(newCat.parent), null);
      reelCats.update((l) => [...l.filter((x) => x.id !== c.id), c]);
      category = String(c.id);
      newCat = null;
    } catch (e) {
      newCatError = String(e);
    }
  }
  let dialogEl = $state<HTMLDialogElement | undefined>();
  let inputEl = $state<HTMLInputElement | undefined>();
  let fetchedFor = '';
  let downOnScrim = false;

  let formatOptions = $derived((info?.formats ?? []).map((f) => ({ value: f.format_id, label: f.label })));

  onMount(() => {
    const opener = document.activeElement;
    // Modal: the library behind goes inert and Tab stays inside
    dialogEl?.showModal();
    inputEl?.focus({ preventScroll: true });
    checkYtdlp().catch(() => (missingTool = true));
    if (initialUrl) fetchInfo();
    return () => {
      dialogEl?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  });

  function looksLikeLink(s: string): boolean {
    return /^https?:\/\/\S+\.\S+/i.test(s.trim());
  }

  async function fetchInfo() {
    const u = url.trim();
    if (!u || u === fetchedFor) return;
    if (!looksLikeLink(u)) {
      error = 'That doesn’t look like a link. Copy the address of the video (it starts with https://).';
      return;
    }
    fetchedFor = u;
    fetching = true;
    error = '';
    info = null;
    try {
      const i = await getSocialVideoInfo(u);
      if (url.trim() !== u) return; // the link changed meanwhile
      info = i;
      name = cleanTitle(i.title, i.uploader);
      tags = titleHashtags(i.title);
      format = i.formats[0]?.format_id ?? 'bestvideo+bestaudio/best';
    } catch (e) {
      fetchedFor = '';
      const msg = String(e);
      error = /unsupported url/i.test(msg)
        ? 'This site isn’t supported, or the link doesn’t point to a video.'
        : /private|login|sign in|cookies/i.test(msg)
          ? 'This video is private or needs a login, so it can’t be downloaded.'
          : msg.replace(/^yt-dlp error:\s*/, '').replace(/^ERROR:\s*/, '').slice(0, 220);
    } finally {
      fetching = false;
    }
  }

  async function onPaste() {
    await tick();
    if (looksLikeLink(url)) fetchInfo();
  }

  function add() {
    if (!info) return;
    const label = info.formats.find((f) => f.format_id === format)?.label ?? null;
    addFromLink(
      { url: info.url, title: name.trim() || info.title, thumbnail: info.thumbnail, platform: info.platform },
      {
        url: info.url,
        format,
        label,
        categoryId: category === '' ? null : Number(category),
        tags,
      },
    );
    onclose();
  }

  function reset() {
    info = null;
    url = '';
    tags = [];
    error = '';
    fetchedFor = '';
    inputEl?.focus({ preventScroll: true });
  }

  function onKey(e: KeyboardEvent) {
    // Keys typed in the dialog never reach the library's shortcuts behind it
    e.stopPropagation();
    if (e.key === 'Escape') onclose();
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_click_events_have_key_events -->
<dialog
  bind:this={dialogEl}
  class="scrim"
  aria-labelledby="linkadd-title"
  transition:jsFade={{ duration: 160 }}
  onkeydown={onKey}
  oncancel={(e) => e.preventDefault()}
  onpointerdown={(e) => (downOnScrim = e.target === dialogEl)}
  onclick={(e) => downOnScrim && e.target === dialogEl && onclose()}
>
  <div class="card" in:jsScale={{ start: 0.97, duration: 200 }}>
    <header class="head">
      <span class="mark" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 007.5.5l3-3a5 5 0 00-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 00-7.5-.5l-3 3a5 5 0 007 7l1.7-1.7"/></svg>
      </span>
      <div class="titles">
        <h2 id="linkadd-title">Add from a link</h2>
        <p>Paste a video link and it downloads straight into your library.</p>
      </div>
      <button class="ib" onclick={onclose} aria-label="Close" title="Close · Esc">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>
      </button>
    </header>

    <div class="body">
      <label class="url" class:busy={fetching}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><line x1="16.5" y1="16.5" x2="21" y2="21"/></svg>
        <input
          bind:this={inputEl}
          bind:value={url}
          onpaste={onPaste}
          onkeydown={(e) => e.key === 'Enter' && (info ? add() : fetchInfo())}
          placeholder="https://…"
          aria-label="Video link"
          spellcheck="false"
        />
        {#if fetching}<span class="spin" aria-label="Looking up the video"></span>{/if}
      </label>

      {#if missingTool}
        <p class="note warn">Downloading needs <b>yt-dlp</b>. Install it (<code>sudo pacman -S yt-dlp</code> or <code>pip install yt-dlp</code>) and reopen this dialog.</p>
      {:else if error}
        <p class="note warn" transition:jsFade={{ duration: 120 }}>{error}</p>
      {:else if !info && !fetching}
        <div class="sites">
          <span class="cap">Works with</span>
          {#each SITES as s (s)}<span class="site" style:--c={PLATFORM_COLORS[s === 'X' ? 'Twitter/X' : s] ?? 'oklch(var(--n600))'}>{s}</span>{/each}
        </div>
      {/if}

      {#if fetching}
        <div class="preview skeleton" aria-hidden="true"><span class="shot"></span><span class="lines"><i></i><i></i><i></i></span></div>
      {:else if info}
        <div class="preview" in:jsFade={{ duration: 160 }}>
          <div class="shot">
            {#if info.thumbnail}<img src={info.thumbnail} alt="" referrerpolicy="no-referrer" />{/if}
            {#if info.duration}<span class="dur">{fmtDuration(info.duration)}</span>{/if}
          </div>
          <div class="meta">
            <p class="src">
              <span class="plat" style:--c={PLATFORM_COLORS[info.platform] ?? 'var(--color-text-muted)'}>{info.platform}</span>
              {#if info.uploader}<span class="by" dir="auto">{info.uploader}</span>{/if}
            </p>
            <label class="fld">
              <span>Name</span>
              <input bind:value={name} dir="auto" />
            </label>
          </div>
        </div>

        <div class="form" in:jsFade={{ duration: 160 }}>
          <div class="fld">
            <span>Quality</span>
            <Dropdown full label="Quality" value={format} options={formatOptions} onchange={(v) => (format = v)} />
          </div>
          <div class="fld">
            <span class="lab">
              Category
              {#if !newCat}<button class="add-cat" onclick={openNewCat}>+ New</button>{/if}
            </span>
            {#if !newCat}
              <Dropdown full label="Category" value={category} options={categoryOptions($reelCats)} onchange={(v) => (category = v)} />
            {/if}
          </div>
          {#if newCat}
            <div class="fld wide">
              <div class="newcat" transition:jsFade={{ duration: 120 }}>
                <input
                  bind:this={newCatEl}
                  bind:value={newCat.name}
                  onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); createCat(); } else if (e.key === 'Escape') { e.stopPropagation(); newCat = null; } }}
                  placeholder="Category name"
                  dir="auto"
                  maxlength="40"
                />
                <Dropdown label="Where" value={newCat.parent} options={parentOptions} onchange={(v) => newCat && (newCat = { ...newCat, parent: v })} />
                <button class="btn" onclick={createCat} disabled={!newCat.name.trim()}>Create</button>
                <button class="ib small" onclick={() => (newCat = null)} aria-label="Cancel">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>
                </button>
              </div>
              {#if newCatError}<small class="bad">{newCatError}</small>{/if}
            </div>
          {/if}
          <div class="fld wide">
            <span>Tags</span>
            <TagInput bind:tags suggestions={allTags} placeholder="Type a tag and press Enter" />
          </div>
        </div>
      {/if}
    </div>

    <footer class="foot">
      {#if info}
        <button class="btn ghost" onclick={reset}>Different link</button>
        <span class="grow"></span>
        <button class="btn ghost" onclick={onclose}>Cancel</button>
        <button class="btn primary" onclick={add}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11"/><polyline points="7 10 12 15 17 10"/><path d="M4 19.5h16"/></svg>
          Download to library
        </button>
      {:else}
        <span class="hint"><kbd>Ctrl</kbd><kbd>V</kbd> anywhere in the library opens this with your link</span>
        <span class="grow"></span>
        <button class="btn ghost" onclick={onclose}>Cancel</button>
        <button class="btn" onclick={fetchInfo} disabled={fetching || !url.trim() || missingTool}>{fetching ? 'Looking…' : 'Find video'}</button>
      {/if}
    </footer>
  </div>
</dialog>

<style>
  /* The dialog element is the dimmed layer itself, so it fades from script
     (::backdrop can't) and scrolls when the window is shorter than the card.
     No backdrop-filter: WebKitGTK repaints it slowly. */
  .scrim {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    max-width: none;
    max-height: none;
    margin: 0;
    padding: 11vh 24px 48px;
    border: none;
    background: oklch(0 0 0 / 0.66);
    color: var(--color-text);
    overflow-y: auto;
  }
  .scrim[open] { display: flex; justify-content: center; align-items: flex-start; }
  .scrim::backdrop { background: none; }

  .card {
    flex: none;
    width: min(640px, 100%);
    border-radius: 16px;
    background: var(--color-surface);
    box-shadow: 0 0 0 1px var(--color-border), 0 40px 80px -24px oklch(0 0 0 / 0.75);
  }

  .head { display: flex; align-items: center; gap: 14px; padding: 18px 16px 16px 20px; }
  .mark {
    flex: none;
    width: 40px;
    height: 40px;
    display: grid;
    place-items: center;
    border-radius: 10px;
    background: oklch(0.58 0.225 27 / 0.14);
    color: var(--color-accent-soft);
  }
  .mark svg { width: 20px; height: 20px; }
  .titles { flex: 1; min-width: 0; }
  .titles h2 { font-size: 1.0625rem; font-weight: 700; line-height: 1.3; }
  .titles p { margin-top: 2px; font-size: 0.8125rem; color: var(--color-text-muted); }

  .body { display: flex; flex-direction: column; gap: 14px; padding: 2px 20px 20px; }
  .url {
    display: flex;
    align-items: center;
    gap: 10px;
    height: 48px;
    padding: 0 14px;
    border-radius: 10px;
    background: var(--color-base);
    box-shadow: inset 0 0 0 1px var(--color-border);
  }
  .url:focus-within { box-shadow: inset 0 0 0 2px var(--color-text-muted); }
  .url > svg { flex: none; width: 18px; height: 18px; color: var(--color-text-muted); }
  .url input { flex: 1; min-width: 0; height: 100%; padding: 0; border: none; background: none; color: var(--color-text); font-size: 0.9375rem; outline: none; }
  .spin {
    flex: none;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    border: 2.5px solid oklch(var(--n1000) / 0.15);
    border-top-color: var(--color-text);
    animation: spin 700ms linear infinite;
  }
  @keyframes spin { to { transform: rotate(360deg); } }

  .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    height: 40px;
    padding: 0 16px;
    border-radius: 9px;
    background: var(--color-text);
    color: oklch(var(--n160));
    font-size: 0.875rem;
    font-weight: 700;
    white-space: nowrap;
  }
  .btn :global(svg) { width: 18px; height: 18px; }
  .btn:hover { background: oklch(var(--n860)); }
  .btn:disabled { opacity: 0.45; pointer-events: none; }
  .btn.primary { background: var(--color-accent); color: var(--color-on-accent); }
  .btn.primary:hover { background: var(--color-accent-hover); }
  .btn.ghost { background: oklch(var(--n1000) / 0.08); color: var(--color-text); }
  .btn.ghost:hover { background: oklch(var(--n1000) / 0.14); }
  .btn:focus-visible { outline: 2px solid var(--color-text); outline-offset: 2px; }
  .ib { flex: none; width: 36px; height: 36px; display: grid; place-items: center; border-radius: 8px; background: none; color: var(--color-text-muted); }
  .ib:hover { background: oklch(var(--n1000) / 0.08); color: var(--color-text); }
  .ib:focus-visible { outline: 2px solid var(--color-text); outline-offset: 1px; }
  .ib :global(svg) { width: 18px; height: 18px; }

  .sites { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  .cap { margin-right: 4px; font-size: 0.75rem; font-weight: 600; color: var(--color-text-muted); }
  .site {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 26px;
    padding: 0 10px;
    border-radius: 13px;
    background: oklch(var(--n1000) / 0.06);
    font-size: 0.75rem;
    font-weight: 600;
    color: oklch(var(--n880));
  }
  .site::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: var(--c); }
  .note { padding: 10px 12px; border-radius: 8px; font-size: 0.8125rem; line-height: 1.5; }
  .note.warn { background: oklch(0.58 0.225 27 / 0.12); color: oklch(0.88 0.04 27); }
  .note code { padding: 1px 5px; border-radius: 4px; background: oklch(0 0 0 / 0.3); font-size: 0.75rem; }

  .preview { display: flex; gap: 16px; align-items: stretch; }
  .shot {
    position: relative;
    flex: none;
    width: 192px;
    aspect-ratio: 16 / 9;
    border-radius: 10px;
    overflow: hidden;
    background: oklch(var(--n140));
  }
  .shot img { width: 100%; height: 100%; object-fit: cover; }
  .dur { position: absolute; right: 6px; bottom: 6px; padding: 2px 6px; border-radius: 4px; background: oklch(0 0 0 / 0.7); color: oklch(0.98 0 0); font-size: 0.75rem; font-weight: 700; }
  .meta { flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: space-between; gap: 10px; }
  .src { display: flex; gap: 12px; align-items: center; min-width: 0; font-size: 0.8125rem; font-weight: 600; color: var(--color-text-muted); }
  .plat { flex: none; display: inline-flex; align-items: center; gap: 6px; color: var(--color-text); font-weight: 700; }
  .plat::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: var(--c); }
  .by { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

  .form { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
  .fld { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
  .fld.wide { grid-column: 1 / -1; }
  .fld > span { font-size: 0.75rem; font-weight: 700; color: var(--color-text-muted); }
  .fld input { height: 40px; padding: 0 11px; border-radius: 8px; border: none; background: var(--color-base); box-shadow: inset 0 0 0 1px var(--color-border); color: var(--color-text); font-size: 0.875rem; font-weight: 600; }
  .fld input:focus { outline: none; box-shadow: inset 0 0 0 2px var(--color-text-muted); }
  .body :global(.trigger) { --dd-bg: var(--color-base); }
  .lab { display: flex; align-items: center; justify-content: space-between; }
  .add-cat { padding: 0 4px; background: none; color: var(--color-accent-soft); font-size: 0.75rem; font-weight: 800; }
  .add-cat:hover { color: var(--color-text); text-decoration: underline; text-underline-offset: 3px; }
  .newcat { display: flex; gap: 6px; align-items: center; }
  .newcat input { flex: 1; min-width: 0; box-shadow: inset 0 0 0 2px var(--color-accent); text-align: left; }
  .newcat input:focus { box-shadow: inset 0 0 0 2px var(--color-accent); }
  .newcat :global(.dd) { flex: none; width: 150px; }
  .ib.small { width: 34px; height: 34px; }
  .bad { font-size: 0.75rem; color: var(--color-accent-soft); }
  [dir="auto"] { text-align: left; }

  .foot {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 14px 20px;
    border-top: 1px solid var(--color-border);
    border-radius: 0 0 16px 16px;
    background: oklch(var(--n1000) / 0.025);
  }
  .grow { flex: 1; }
  .hint { min-width: 0; font-size: 0.75rem; color: var(--color-text-muted); }
  kbd {
    display: inline-block;
    margin-right: 4px;
    padding: 1px 6px;
    border-radius: 5px;
    background: oklch(var(--n1000) / 0.08);
    box-shadow: inset 0 0 0 1px var(--color-border);
    font: inherit;
    font-weight: 700;
    color: var(--color-text);
  }

  .skeleton .shot, .skeleton .lines i {
    background: linear-gradient(100deg, oklch(var(--n220)) 40%, oklch(var(--n270)) 50%, oklch(var(--n220)) 60%) 0 0 / 300% 100%;
    animation: shimmer 1.3s linear infinite;
  }
  .skeleton .lines { flex: 1; display: flex; flex-direction: column; gap: 10px; padding-top: 6px; }
  .skeleton .lines i { height: 14px; border-radius: 4px; }
  .skeleton .lines i:nth-child(1) { width: 30%; }
  .skeleton .lines i:nth-child(2) { width: 85%; height: 20px; }
  .skeleton .lines i:nth-child(3) { width: 60%; }
  @keyframes shimmer { to { background-position: -150% 0; } }

  @media (max-width: 620px) {
    .scrim { padding: 16px 12px 32px; }
    .preview { flex-direction: column; }
    .shot { width: 100%; }
    .form { grid-template-columns: 1fr; }
    .hint { display: none; }
  }
  @media (prefers-reduced-motion: reduce) {
    .spin, .skeleton .shot, .skeleton .lines i { animation: none; }
  }
</style>
