<script lang="ts">
  import { onMount, tick, untrack } from "svelte";
  import { listen } from "@tauri-apps/api/event";
  import { getCurrentWindow } from "@tauri-apps/api/window";
  import { CARD_STRIDE, clipboardWindow } from "$lib/clipboardWindow.js";
  import * as api from "$lib/ipc";

  let { focusRequest = 0 }: { focusRequest?: number } = $props();
  let cards = $state<HTMLDivElement>();
  let history = $state<api.ClipboardHistory>({ items: [], paused: false, total: 0, matched: 0, offset: 0 });
  let expanded = $state(true);
  let query = $state("");
  let copied = $state<number | null>(null);
  let error = $state("");
  let busy = $state(false);
  let feedbackTimer: ReturnType<typeof setTimeout>;
  let searchTimer: ReturnType<typeof setTimeout>;
  let scrollFrame = 0;
  let disposed = false;
  let requestId = 0;
  let pendingKey = "";
  let pending: Promise<void> | null = null;
  let loadedKey = "";

  $effect(() => {
    const request = focusRequest;
    if (request) untrack(() => { void focusHistory(request); });
  });

  async function refresh(force = false, offset?: number) {
    const range = clipboardWindow(cards?.scrollLeft ?? 0, cards?.clientWidth ?? 420, history.matched);
    const start = offset ?? range.offset;
    const limit = expanded ? range.limit : 0;
    const key = JSON.stringify([start, limit, query]);
    if (pending && key === pendingKey && !force) return pending;
    if (!force && loadedKey === key) return;
    const id = ++requestId;
    pendingKey = key;
    pending = (async () => {
      try {
        const result = await api.clipboardHistory(start, limit, query);
        if (disposed || id !== requestId) return;
        history = result;
        loadedKey = key;
        error = "";
      } catch (e) {
        if (id === requestId) error = String(e);
      } finally {
        if (id === requestId) { pending = null; pendingKey = ""; }
      }
    })();
    return pending;
  }

  async function focusHistory(request: number) {
    expanded = true;
    query = "";
    clearTimeout(searchTimer);
    await refresh(true, 0);
    await tick();
    if (request !== focusRequest || disposed) return;
    if (cards) cards.scrollLeft = 0;
    (cards?.querySelector<HTMLButtonElement>(".copy") ?? cards)?.focus();
  }

  async function navigate(e: KeyboardEvent) {
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || !cards?.contains(active)) return;
    if (!active.matches(".copy") && active !== cards) return;
    e.preventDefault();
    if (!history.matched) return;
    const current = active === cards ? history.offset : Number(active.dataset.index);
    const step = e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 1;
    const next = Math.max(0, Math.min(history.matched - 1, current + step));
    if (next < history.offset || next >= history.offset + history.items.length) {
      await refresh(false, Math.max(0, next - 4));
      await tick();
      if (document.activeElement !== active && document.activeElement !== document.body) return;
    }
    const button = cards?.querySelector<HTMLButtonElement>(`.copy[data-index="${next}"]`);
    button?.focus({ preventScroll: true });
    button?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  function onScroll() {
    cancelAnimationFrame(scrollFrame);
    scrollFrame = requestAnimationFrame(() => { void refresh(); });
  }

  function search() {
    clearTimeout(searchTimer);
    // Invalidate in-flight results immediately, before the debounce expires.
    requestId += 1;
    loadedKey = "";
    pending = null;
    searchTimer = setTimeout(() => {
      if (cards) cards.scrollLeft = 0;
      void refresh(true, 0);
    }, 150);
  }

  async function toggle() {
    expanded = !expanded;
    await tick();
    await refresh(true, 0);
  }

  onMount(() => {
    const subscriptions = [
      listen("clipboard-changed", () => { void refresh(true); }),
      getCurrentWindow().onFocusChanged(({ payload }) => { if (payload) void refresh(true); }),
    ];
    void refresh(true);
    return () => {
      disposed = true;
      requestId += 1;
      for (const subscription of subscriptions) void subscription.then(fn => fn()).catch(console.error);
      clearTimeout(feedbackTimer);
      clearTimeout(searchTimer);
      cancelAnimationFrame(scrollFrame);
    };
  });

  $effect(() => {
    if (!cards) return;
    const observer = new ResizeObserver(onScroll);
    observer.observe(cards);
    return () => observer.disconnect();
  });

  async function action(run: () => Promise<void>) {
    busy = true;
    try { await run(); error = ""; }
    catch (e) { error = String(e); }
    finally { busy = false; }
  }
  async function copy(item: api.ClipboardItem) {
    await action(async () => {
      await api.clipboardCopy(item.id);
      copied = item.id;
      clearTimeout(feedbackTimer);
      feedbackTimer = setTimeout(() => copied = null, 1800);
    });
  }
  const time = (timestamp: number) => new Date(timestamp).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
</script>

<svelte:window onkeydown={navigate} />

<section class="clipboard" aria-label="Historique du presse-papiers">
  <div class="heading">
    <button class="toggle" onclick={toggle} aria-expanded={expanded} aria-controls="clipboard-content">
      Presse-papiers <span class="count">{history.total}</span>
      <span class="chevron">{expanded ? "⌄" : "⌃"}</span>
    </button>
    <button class="control" class:paused={history.paused} disabled={busy} onclick={() => action(() => api.clipboardPause(!history.paused))} title={history.paused ? "Reprendre la capture" : "Suspendre la capture"}>{history.paused ? "Reprendre" : "Pause"}</button>
    <button class="control" disabled={busy || !history.total} onclick={() => action(api.clipboardClear)} title="Effacer l’historique de cette session">Effacer</button>
  </div>
  {#if expanded}
    <div id="clipboard-content">
      {#if history.total}
        <div class="tools">
          <input type="search" bind:value={query} oninput={search} maxlength="1024" placeholder="Rechercher…" aria-label="Rechercher dans le presse-papiers" />
        </div>
      {/if}
      <div class="cards" bind:this={cards} onscroll={onScroll} role="region" aria-label="Copies : flèches pour naviguer, Espace pour recopier" tabindex="-1">
        {#if history.matched}
          <div class="track" style:width={`${history.matched * CARD_STRIDE}px`}>
            {#each history.items as item, i (item.id)}
              <div class="card" style:left={`${(history.offset + i) * CARD_STRIDE}px`} class:copied={copied === item.id}>
                <button class="copy" data-index={history.offset + i} aria-disabled={busy} onclick={() => !busy && copy(item)} title={`Application détectée : ${item.appName}. Recopier, puis ⌘V pour coller.`} aria-label={`Recopier ${item.image ? "l’image" : "le texte"} · ${item.appName}`}>
                  <span class="source">
                    {#if item.appIcon}<img class="app-icon" src={item.appIcon} alt="" decoding="async" />{:else}<span class="fallback" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M3 9h18"/></svg></span>{/if}
                    <span class="app-name">{item.appName}</span><span class="time">{copied === item.id ? "Copié ✓" : time(item.copiedAt)}</span>
                  </span>
                  {#if item.image}<span class="preview image"><img src={item.image} alt={`Image copiée depuis ${item.appName}`} loading="lazy" decoding="async" /></span>
                  {:else}<span class="preview text">{item.text}</span>{/if}
                </button>
                <button class="remove" disabled={busy} onclick={() => action(() => api.clipboardRemove(item.id))} title="Supprimer de l’historique" aria-label={`Supprimer ${item.image ? "l’image" : "le texte"} de ${item.appName} de l’historique`}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V4h6v2M5 6l1 14h12l1-14M10 10v6m4-6v6" /></svg>
                </button>
              </div>
            {/each}
          </div>
        {:else}
          <p class="empty">{query ? "Aucun résultat." : history.paused ? "Capture en pause." : "Copiez du texte ou une image pour les retrouver ici."}</p>
        {/if}
      </div>
    </div>
  {/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <span class="sr-only" role="status">{copied !== null ? "Élément recopié. Prêt à coller." : ""}</span>
</section>

<style>
  .clipboard { flex-shrink: 0; border-top: 1px solid var(--border); padding: 6px 0; }
  .heading, .tools { display: flex; align-items: center; gap: 6px; padding: 0 8px; }
  button { cursor: pointer; }
  button:disabled { cursor: default; opacity: .5; }
  .toggle { display: flex; flex: 1; align-items: center; gap: 6px; min-width: 0; padding: 4px 0; border: 0; background: none; text-align: left; font-size: 11px; font-weight: 500; }
  .count, .chevron { color: var(--text-dim); font-size: 10px; }
  .chevron { margin-left: auto; }
  .control { border: 0; background: none; color: var(--text-dim); font-size: 10px; padding: 4px; border-radius: 3px; }
  .control:hover { background: var(--hover); color: var(--text); }
  .paused { color: var(--accent); }
  .tools { margin: 2px 0 4px; }
  input { width: 100%; min-width: 0; border: 0; border-radius: 3px; background: var(--hover); padding: 5px 6px; font: inherit; font-size: 11px; color: var(--text); }
  .cards { overflow-x: auto; padding: 2px 8px; }
  .track { position: relative; height: 95px; }
  .card { position: absolute; top: 0; width: 164px; min-width: 0; border-radius: 3px; }
  .copy { display: flex; flex-direction: column; width: 100%; border: 0; border-radius: 3px; background: none; padding: 5px; overflow: hidden; text-align: left; }
  .remove { position: absolute; right: 3px; bottom: 3px; display: grid; place-items: center; width: 24px; height: 24px; padding: 0; border: 0; border-radius: 3px; background: var(--panel-solid); color: var(--text-dim); opacity: 0; pointer-events: none; }
  .card:hover .remove, .card:focus-within .remove { opacity: 1; pointer-events: auto; }
  .remove:hover { color: var(--text); background: var(--elevated); }
  @media (hover: none) { .remove { opacity: 1; pointer-events: auto; } }
  .card:has(.copy:focus-visible) { background: var(--hover); }
  .copy:focus-visible { outline-offset: -2px; }
  .card:hover { background: var(--hover); }
  .card.copied { background: var(--accent-soft); }
  .source { display: flex; align-items: center; gap: 5px; margin-bottom: 5px; }
  .app-icon, .fallback { width: 16px; height: 16px; flex-shrink: 0; object-fit: contain; }
  .fallback { display: grid; place-items: center; color: var(--text-dim); font-size: 11px; }
  .app-name { font-size: 10px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .time { margin-left: auto; font-size: 9px; color: var(--text-dim); white-space: nowrap; }
  .copied .time { color: var(--accent); }
  .preview { height: 64px; overflow: hidden; }
  .text { font-size: 11px; line-height: 1.45; white-space: pre-wrap; overflow-wrap: anywhere; }
  .image { display: grid; place-items: center; }
  .image img { width: 100%; height: 64px; object-fit: contain; }
  .empty { margin: 5px 0; font-size: 11px; color: var(--text-dim); line-height: 1.5; }
  .error { color: #d44848; font-size: 11px; padding: 0 8px; }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
</style>
