<script lang="ts">
  import { onMount, tick } from "svelte";
  import { listen } from "@tauri-apps/api/event";
  import { open } from "@tauri-apps/plugin-dialog";
  import * as api from "$lib/ipc";
  import { app, loadSettings, saveSettings, shiftVariant, pushRecent } from "$lib/state.svelte";
  import Editor from "$lib/Editor.svelte";
  import FileTree from "$lib/FileTree.svelte";
  import CommandPalette from "$lib/CommandPalette.svelte";
  import Settings from "$lib/Settings.svelte";
  import Clipboard from "$lib/Clipboard.svelte";
  import { panelShortcutAction } from "$lib/panelShortcut.js";
  import Logo from "$lib/Logo.svelte";

  let clipboardFocusRequest = $state(0);
  let shortcutRequest = 0;
  let focusedArea: "notes" | "clipboard" = "notes";
  let editor = $state<ReturnType<typeof Editor>>();
  let noteArea = $state<HTMLElement>();

  function trackFocus(e: FocusEvent) {
    if (!(e.target instanceof Element)) return;
    if (e.target.closest(".clipboard")) focusedArea = "clipboard";
    else if (e.target.closest(".body, .welcome")) focusedArea = "notes";
  }

  async function handleShortcut(target: "notes" | "clipboard", active: boolean) {
    const request = ++shortcutRequest;
    const action = panelShortcutAction(target, focusedArea, active, app.settingsOpen || app.paletteOpen);
    clipboardFocusRequest = 0;
    if (action === "close") {
      await flushSave();
      if (request !== shortcutRequest) return;
      await api.hidePanel();
      void autoSyncNow();
      return;
    }
    app.settingsOpen = false;
    app.paletteOpen = false;
    focusedArea = target;
    if (action === "clipboard") {
      clipboardFocusRequest = request;
    } else {
      await tick();
      if (request !== shortcutRequest) return;
      if (editor) editor.focus();
      else noteArea?.focus();
    }
  }

  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let gitTimer: ReturnType<typeof setTimeout> | null = null;
  const GIT_IDLE_MS = 120_000; // commit après 2 min d'inactivité
  const SCHED_TICK_MS = 30_000; // cadence de vérification du planning de push

  onMount(() => {
    const subscriptions = [listen<{ target: "notes" | "clipboard"; active: boolean }>("panel-shortcut", ({ payload }) => {
      handleShortcut(payload.target, payload.active).catch(console.error);
    }),
      listen("open-settings", () => (app.settingsOpen = true)),
      listen("new-note", () => createInstantNote()),
    ];
    return () => { for (const subscription of subscriptions) void subscription.then(unlisten => unlisten()).catch(console.error); };
  });

  onMount(async () => {
    await loadSettings();
    try {
      await api.setShortcut(
        app.settings.shortcut,
        shiftVariant(app.settings.shortcut),
        app.settings.panelWidthPct,
        app.settings.clipboardShortcut,
      );
    } catch (e) {
      console.error("Raccourci:", e);
    }
    if (app.settings.vaultPath) {
      try {
        await api.setVault(app.settings.vaultPath);
        await refreshTree();
        await ensureGit();
        if (app.settings.lastNote) await openNote(app.settings.lastNote);
      } catch (e) {
        console.error(e);
        app.settings.vaultPath = null;
      }
    }
    app.ready = true;
  });

  $effect(() => {
    if (!app.ready || !app.settings.gitEnabled || !app.settings.gitRemote ||
        !["hourly", "daily"].includes(app.settings.pushFrequency)) return;
    const timer = setInterval(checkSchedule, SCHED_TICK_MS);
    return () => clearInterval(timer);
  });

  async function refreshTree() {
    app.tree = await api.readTree();
  }

  async function ensureGit() {
    if (!app.settings.gitEnabled) return;
    try {
      await api.gitInit();
    } catch (e) {
      console.error("git init:", e);
    }
  }

  async function commitNow() {
    if (gitTimer) {
      clearTimeout(gitTimer);
      gitTimer = null;
    }
    if (!app.settings.gitEnabled || !app.settings.vaultPath) return;
    try {
      await api.gitCommit();
    } catch (e) {
      console.error("git commit:", e);
    }
  }

  function scheduleCommit() {
    if (!app.settings.gitEnabled) return;
    if (gitTimer) clearTimeout(gitTimer);
    gitTimer = setTimeout(autoSyncNow, GIT_IDLE_MS);
  }

  function canPush(): boolean {
    return !!(app.settings.gitEnabled && app.settings.vaultPath && app.settings.gitRemote);
  }

  // Pousse vers le dépôt distant. `commit` = effectuer un commit préalable.
  async function pushNow(commit = true) {
    if (!canPush() || app.pushing) return;
    app.pushing = true;
    app.pushError = "";
    try {
      if (commit) await commitNow();
      await api.gitPush();
      app.settings.lastPushAt = Date.now();
      saveSettings();
    } catch (e) {
      app.pushError = String(e);
      console.error("git push:", e);
    } finally {
      app.pushing = false;
    }
  }

  // Commit d'inactivité ; pousse dans la foulée si la fréquence est « à chaque sauvegarde ».
  async function autoSyncNow() {
    await commitNow();
    if (app.settings.pushFrequency === "onsave") await pushNow(false);
  }

  // Appelé à chaque tick : déclenche un push selon la fréquence choisie.
  function checkSchedule() {
    if (!canPush() || app.pushing) return;
    const { pushFrequency, pushTime, lastPushAt } = app.settings;
    if (pushFrequency === "hourly") {
      if (!lastPushAt || Date.now() - lastPushAt >= 3_600_000) pushNow();
    } else if (pushFrequency === "daily") {
      const [hh, mm] = pushTime.split(":").map(Number);
      const target = new Date();
      target.setHours(hh, mm, 0, 0);
      // Tolérant aux ticks manqués (Mac en veille) : si l'heure cible du jour est
      // passée et qu'aucun envoi n'a eu lieu depuis, on pousse. Pas de double envoi.
      if (Date.now() >= target.getTime() && (!lastPushAt || lastPushAt < target.getTime())) {
        pushNow();
      }
    }
  }

  async function chooseVault() {
    const dir = await open({ directory: true, multiple: false, title: "Choisir un vault" });
    if (typeof dir !== "string") return;
    await api.setVault(dir);
    app.settings.vaultPath = dir;
    app.currentNote = null;
    app.content = "";
    await saveSettings();
    await refreshTree();
    await ensureGit();
  }

  async function openNote(path: string) {
    await flushSave();
    app.content = await api.readNote(path);
    app.currentNote = path;
    app.settings.lastNote = path;
    pushRecent(path);
    saveSettings();
  }

  // Crée une note horodatée et l'ouvre immédiatement (raccourci +Maj).
  async function createInstantNote() {
    if (!app.settings.vaultPath) return;
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, "0");
    const name = `Note ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())}`;
    try {
      const rel = await api.createNote(name);
      await refreshTree();
      await openNote(rel);
    } catch (e) {
      console.error("note instantanée:", e);
    }
  }

  function backToList() {
    flushSave();
    app.currentNote = null;
  }

  function onEditorChange(v: string) {
    app.content = v;
    app.dirty = true;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(flushSave, 500);
    scheduleCommit();
  }

  async function flushSave() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    if (!app.dirty || !app.currentNote) return;
    app.saving = true;
    try {
      await api.writeNote(app.currentNote, app.content);
      app.dirty = false;
    } finally {
      app.saving = false;
    }
  }

  async function createNote(name: string) {
    const rel = await api.createNote(name);
    await refreshTree();
    await openNote(rel);
  }

  async function createFolder(name: string) {
    await api.createFolder(name);
    await refreshTree();
  }

  function onWindowKey(e: KeyboardEvent) {
    if ((e.metaKey || e.ctrlKey) && e.key === "p") {
      e.preventDefault();
      if (app.tree.length || app.settings.vaultPath) app.paletteOpen = !app.paletteOpen;
    } else if (e.key === "Escape" && !app.paletteOpen && !app.settingsOpen) {
      e.preventDefault();
      flushSave();
      autoSyncNow();
      api.hidePanel();
    }
  }

  let vaultName = $derived(app.settings.vaultPath?.split("/").pop() ?? "");
  let noteTitle = $derived(app.currentNote?.split("/").pop()?.replace(/\.md$/, "") ?? "");
</script>

<svelte:window onkeydown={onWindowKey} onfocusin={trackFocus} />

<div class="app-root">
  {#if !app.ready}
    <div class="splash"><span class="spinner"></span></div>
  {:else if !app.settings.vaultPath}
    <div class="welcome" bind:this={noteArea} tabindex="-1">
      <Logo size={72} />
      <h1>InstantNotes</h1>
      <p>Choisis un dossier qui contiendra tes notes markdown.</p>
      <button class="primary" onclick={chooseVault}>Choisir un vault…</button>
    </div>
    <Clipboard focusRequest={clipboardFocusRequest} />
  {:else}
    <div class="panel">
      <header class="bar">
        {#if app.currentNote}
          <button class="icon" title="Retour aux notes" onclick={backToList}>‹</button>
        {:else}
          <button class="icon" title="Notes (⌘P)" onclick={() => (app.paletteOpen = true)}>⌘P</button>
        {/if}
        <span class="title">{noteTitle || vaultName}</span>
        <button class="icon" title="Nouvelle note" aria-label="Nouvelle note" onclick={createInstantNote}>＋</button>
        <span class="dot" class:saving={app.saving} class:dirty={app.dirty}></span>
        <button class="icon" title="Organiser les notes" onclick={() => api.openManager()}>⊞</button>
        <button class="icon" title="Réglages" onclick={() => (app.settingsOpen = true)}>⚙</button>
      </header>

      <main class="body" bind:this={noteArea} tabindex="-1">
        {#if app.currentNote}
          <div class="editor-wrap">
            <Editor bind:this={editor} value={app.content} notePath={app.currentNote} onChange={onEditorChange} />
          </div>
        {:else if app.tree.length}
          <FileTree nodes={app.tree} current={app.currentNote} onOpen={openNote} />
        {:else}
          <div class="empty">
            <p>Aucune note pour l'instant.</p>
            <button class="ghost" onclick={() => (app.paletteOpen = true)}>
              Créer une note (⌘P)
            </button>
          </div>
        {/if}
      </main>

      <Clipboard focusRequest={clipboardFocusRequest} />

      <footer class="statusbar">
        <span class="vault" title={app.settings.vaultPath}>{vaultName}</span>
        <span class="state">
          {#if app.saving}Enregistrement…{:else if app.dirty}Modifié{:else}Enregistré{/if}
          {#if app.settings.gitEnabled}<span class="git" title="Git activé">⎇</span>{/if}
          {#if app.settings.gitRemote}
            <span
              class="sync"
              class:pushing={app.pushing}
              class:err={!!app.pushError}
              title={app.pushError || (app.pushing ? "Envoi en cours…" : "Synchronisé avec le dépôt distant")}
            >⇡</span>
          {/if}
        </span>
      </footer>
    </div>
  {/if}
</div>

{#if app.paletteOpen}
  <CommandPalette
    nodes={app.tree}
    recents={app.settings.recents}
    onOpen={openNote}
    onCreateNote={createNote}
    onCreateFolder={createFolder}
    onChangeVault={chooseVault}
    onClose={() => (app.paletteOpen = false)}
  />
{/if}

{#if app.settingsOpen}
  <Settings
    onClose={() => (app.settingsOpen = false)}
    onChangeVault={chooseVault}
    onPushNow={() => pushNow()}
  />
{/if}

<style>
  .app-root {
    display: flex;
    flex-direction: column;
    height: 100vh;
  }

  .panel {
    display: flex;
    flex-direction: column;
    height: 100vh;
  }

  /* Barre supérieure */
  .bar {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 38px;
    padding: 0 8px;
    flex-shrink: 0;
    -webkit-app-region: drag;
    border-bottom: 1px solid var(--border);
  }
  .bar :global(button),
  .bar .icon {
    -webkit-app-region: no-drag;
  }
  .title {
    min-width: 0;
    flex: 1;
    font-size: 13px;
    font-weight: 600;
    letter-spacing: -0.01em;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .icon {
    border: none;
    background: transparent;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    padding: 5px 8px;
    border-radius: 8px;
    opacity: 0.7;
    transition: background 0.12s, opacity 0.12s;
  }
  .icon:hover {
    background: var(--hover);
    opacity: 1;
  }
  .dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: transparent;
    transition: background 0.2s;
  }
  .dot.dirty {
    background: var(--text-dim);
  }
  .dot.saving {
    background: var(--accent);
  }

  /* Corps */
  .body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 6px 8px;
  }
  .editor-wrap {
    height: 100%;
    max-width: 720px;
    margin: 0 auto;
    padding: 2px 4px;
  }
  .empty {
    height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
    color: var(--text-dim);
    text-align: center;
  }

  /* Barre de statut */
  .statusbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 24px;
    padding: 0 8px;
    flex-shrink: 0;
    border-top: 1px solid var(--border);
    font-size: 11px;
    color: var(--text-dim);
  }
  .statusbar .vault {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 55%;
  }
  .state {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .git {
    opacity: 0.7;
  }
  .sync {
    opacity: 0.7;
    color: var(--accent);
  }
  .sync.pushing {
    animation: sync-pulse 0.9s ease-in-out infinite;
  }
  .sync.err {
    color: #ef4444;
    opacity: 1;
  }
  @keyframes sync-pulse {
    0%,
    100% {
      opacity: 0.3;
      transform: translateY(0);
    }
    50% {
      opacity: 1;
      transform: translateY(-1px);
    }
  }

  /* Accueil & splash */
  .welcome,
  .splash {
    height: 100vh;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 14px;
    text-align: center;
    padding: 28px;
  }
  .welcome { flex: 1; min-height: 0; height: auto; }
  .welcome h1 {
    font-size: 20px;
    margin: 4px 0 0;
    letter-spacing: -0.02em;
  }
  .welcome p {
    color: var(--text-dim);
    margin: 0 0 6px;
    max-width: 260px;
    line-height: 1.5;
  }
  .primary {
    border: none;
    background: var(--accent);
    color: white;
    font-size: 13px;
    font-weight: 600;
    padding: 10px 18px;
    border-radius: var(--radius);
    cursor: pointer;
    transition: background 0.12s, transform 0.08s;
  }
  .primary:hover {
    background: var(--accent-strong);
  }
  .primary:active {
    transform: scale(0.97);
  }
  .ghost {
    border: 1px solid var(--border-strong);
    background: transparent;
    font-size: 12px;
    padding: 7px 14px;
    border-radius: 8px;
    cursor: pointer;
    transition: background 0.12s;
  }
  .ghost:hover {
    background: var(--hover);
  }

  .spinner {
    width: 22px;
    height: 22px;
    border: 2px solid var(--border-strong);
    border-top-color: var(--accent);
    border-radius: 50%;
    animation: spin 0.7s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
</style>
