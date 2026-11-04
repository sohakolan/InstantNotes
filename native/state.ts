import { createSignal } from 'zinc:ui/solid';
import { EditorState, langOf, setOnEdited, edited, theme, useThemes, LIGHT, DARK } from 'zinc:editor';
import { setColorMode, setColors, NuxtColors, PALETTES } from 'zinc:ui/nuxt';
import * as ui from 'zinc:ui';
import * as dialog from 'zinc:system/dialog';
import * as opener from 'zinc:system/opener';
import { request } from 'zinc:notes';

export interface TreeNode { name: string; path: string; is_dir: boolean; children?: TreeNode[] }
export interface NoteRow { name: string; path: string; folder: boolean; depth: i32 }
export interface Link { label: string; target: string }
export interface Cell { text: string; runs: i32[]; links: Link[] }
export interface Block { kind: string; level: i32; task: string; cell: Cell; rows: Cell[][] }
export interface Clip { id: number; text: string | null; image: string | null; appName: string; appIcon: string | null; copiedAt: number }
export interface ClipPage { items: Clip[]; paused: boolean; total: i32; matched: i32; offset: i32 }
export class Settings {
  vaultPath: string = '';
  theme: string = 'light';
  panelWidthPct: number = 25;
  editorFontSize: number = 15;
  indentWidth: number = 2;
  indentSpaces: boolean = true;
  caretStyleVersion: number = 1;
  caretBlink: boolean = false;
  caretSmooth: boolean = true;
  shortcut: string = 'Ctrl+Cmd+Alt+J';
  clipboardShortcut: string = 'Ctrl+Cmd+Alt+C';
  gitEnabled: boolean = false;
  gitRemote: string = '';
  pushFrequency: string = 'manual';
  pushTime: string = '18:00';
  lastPushAt: number = 0;
  lastNote: string = '';
}
export const [settings, setSettings] = createSignal(new Settings());
export const [tree, setTree] = createSignal<TreeNode[]>([]);
export const [rows, setRows] = createSignal<NoteRow[]>([]);
export const [buffer, setBuffer] = createSignal<EditorState | null>(null);
export const [blocks, setBlocks] = createSignal<Block[]>([]);
export const [error, setError] = createSignal('');
export const [status, setStatus] = createSignal('');
export const [dirty, setDirty] = createSignal(false);
export const [busy, setBusy] = createSignal(false);
export const [ready, setReady] = createSignal(false);
export const [reading, setReading] = createSignal(false);
export const [query, setQuery] = createSignal('');
export const [selected, setSelected] = createSignal('');
export const [expanded, setExpanded] = createSignal(false);
export const [showSettings, setShowSettings] = createSignal(false);
export const [showClipboard, setShowClipboard] = createSignal(false);
export const [clipQuery, setClipQuery] = createSignal('');
export const [clips, setClips] = createSignal<ClipPage>({items: [], paused: false, total: 0, matched: 0, offset: 0});
export const [paletteOpen, setPaletteOpen] = createSignal(false);
export const [promptKind, setPromptKind] = createSignal('');
export const [draft, setDraft] = createSignal('');
export const [linkPicker, setLinkPicker] = createSignal(false);
const collapsed = new Set<string>();
let saved = '';
let saveTimer: i32 = -1;
let pending: Promise<void> | null = null;
let activity = Date.now();
let previewVersion: i32 = 0;
let clipVersion: i32 = 0;

export async function guard(action: () => Promise<void>): Promise<void> {
  if (busy()) return;
  setBusy(true); setError('');
  try { await action(); } catch (e) { setError((e as Error).message); }
  finally { setBusy(false); }
}
export function allNotes(nodes: TreeNode[] = tree()): TreeNode[] {
  const notes: TreeNode[] = [];
  for (const node of nodes) {
    if (node.is_dir) notes.push(...allNotes(node.children ?? [])); else notes.push(node);
  }
  return notes;
}
export function updateRows(): void {
  const out: NoteRow[] = [];
  const q = query().trim().toLowerCase();
  function walk(nodes: TreeNode[], depth: i32): void {
    for (const node of nodes) {
      if (q !== '') {
        if (!node.is_dir && node.path.toLowerCase().includes(q)) out.push({name: node.name, path: node.path, folder: false, depth: 0});
        if (node.is_dir) walk(node.children ?? [], 0);
      } else {
        out.push({name: node.name, path: node.path, folder: node.is_dir, depth});
        if (node.is_dir && !collapsed.has(node.path)) walk(node.children ?? [], depth + 1);
      }
    }
  }
  walk(tree(), 0); setRows(out);
}
export function search(value: string): void { setQuery(value); updateRows(); }
export function toggleFolder(path: string): void {
  setSelected(path);
  if (collapsed.has(path)) collapsed.delete(path); else collapsed.add(path);
  updateRows();
}
export async function refresh(): Promise<void> {
  setTree(JSON.parse(await request('read_tree')) as TreeNode[]); updateRows();
}
export async function saveSettings(): Promise<void> { await request('settings_save', JSON.stringify(settings())); }
export function appearance(): void {
  const dark = settings().theme === 'dark';
  LIGHT.bg = LIGHT.chrome = LIGHT.sidebar = 0xf6f6f8; LIGHT.text = 0x1d1d20; LIGHT.border = 0xe5e5e7;
  DARK.bg = DARK.chrome = DARK.sidebar = 0x1e1e22; DARK.text = 0xececef; DARK.elevated = 0x2a2a30; DARK.border = 0x303034;
  LIGHT.accent = DARK.accent = LIGHT.caret = DARK.caret = 0x4f7cff;
  const colors = new NuxtColors(); colors.primary = 'notes';
  PALETTES.set('notes', ['#f0f3ff', '#e3eaff', '#d0dcff', '#a8bfff', '#4f7cff', '#4f7cff', '#446bdb', '#395bbd', '#304b9b', '#293f7a', '#1a2645']);
  setColors(colors);
  useThemes(LIGHT, DARK, dark); setColorMode(dark ? 'dark' : 'light'); ui.setScheme(dark ? 'dark' : 'light');
}
export async function flush(): Promise<void> {
  if (saveTimer >= 0) { clearTimeout(saveTimer); saveTimer = -1; }
  if (pending !== null) await pending;
  const b = buffer();
  if (b === null || b.text() === saved) return;
  const snapshot = b.text();
  setStatus('Enregistrement…');
  const write = async (): Promise<void> => {
    await request('write_note', JSON.stringify({path: b.path, content: snapshot}));
    if (buffer() === b) { saved = snapshot; setDirty(b.text() !== saved); }
  };
  pending = write();
  try { await pending; setStatus('Enregistré'); } finally { pending = null; }
  if (buffer() === b && b.text() !== saved) await flush();
}
setOnEdited((b: EditorState) => {
  if (b !== buffer()) return;
  setDirty(b.text() !== saved); activity = Date.now();
  if (saveTimer >= 0) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { flush().catch((e: Error) => setError(e.message)); }, 500);
});
export async function openNote(path: string): Promise<void> {
  await flush();
  const text = JSON.parse(await request('read_note', JSON.stringify({path}))) as string;
  const b = new EditorState(path, text, langOf(path));
  saved = text; setBuffer(b); setDirty(false); setSelected(path); setStatus('Enregistré');
  if (text === '') setReading(false);
  settings().lastNote = path;
  await saveSettings();
  if (reading()) await preview();
  else setTimeout(() => { if (buffer() === b && !showSettings() && !showClipboard() && !reading() && !expanded() && !paletteOpen() && promptKind() === '') ui.focusNode(b.node()); }, 30);
}
export async function preview(): Promise<void> {
  const b = buffer(); if (b === null) return;
  const version = ++previewVersion;
  const value = JSON.parse(await request('markdown', JSON.stringify({content: b.text()}))) as Block[];
  if (version === previewVersion && buffer() === b) setBlocks(value);
}
export async function setReadMode(on: boolean): Promise<void> { if (on) await preview(); setReading(on); }
export function begin(kind: string): void {
  setPromptKind(kind);
  if (kind === 'rename') setDraft(selected());
  else {
    const row = rows().find((r: NoteRow): boolean => r.path === selected());
    setDraft(row !== undefined && row.folder ? row.path + '/' : '');
  }
}
export async function relocate(from: string, to: string): Promise<void> {
  if (from === to) return;
  await flush();
  // shortcut: les liens restent inchangés ; ajouter une migration transactionnelle pour les suivre au renommage.
  await request('move_path', JSON.stringify({from, to}));
  const b = buffer();
  if (b !== null && (b.path === from || b.path.startsWith(from + '/'))) await openNote(to + b.path.slice(from.length));
  setSelected(to); settings().lastNote = buffer()?.path ?? ''; await saveSettings(); await refresh();
}
export async function moveInto(from: string, folder: string): Promise<void> {
  const name = from.slice(from.lastIndexOf('/') + 1);
  await guard(async (): Promise<void> => { await relocate(from, folder === '' ? name : folder + '/' + name); });
}
export async function confirmPrompt(): Promise<void> {
  const name = draft().trim(); if (name === '') return;
  const kind = promptKind(); const from = selected();
  await guard(async (): Promise<void> => {
    await flush();
    if (kind === 'rename') {
      const to = from.endsWith('.md') && !name.endsWith('.md') ? name + '.md' : name;
      await relocate(from, to);
    } else if (kind === 'folder') await request('create_folder', JSON.stringify({path: name}));
    else {
      const path = JSON.parse(await request('create_note', JSON.stringify({path: name}))) as string;
      setExpanded(false); await openNote(path); setReading(false);
    }
    await refresh(); setPromptKind('');
  });
}
export async function instantNote(): Promise<void> {
  if (settings().vaultPath === '') return;
  await guard(async (): Promise<void> => {
    const name = 'Note ' + new Date().toISOString().replace(/[:.]/g, '-');
    const path = JSON.parse(await request('create_note', JSON.stringify({path: name}))) as string;
    await refresh(); setExpanded(false); await openNote(path);
  });
}
export async function removeSelected(): Promise<void> {
  const path = selected(); if (path === '') return;
  if (!await dialog.confirm('Supprimer définitivement « ' + path + ' » et son contenu ?')) return;
  await guard(async (): Promise<void> => {
    await flush(); await request('delete_path', JSON.stringify({path}));
    const b = buffer();
    if (b !== null && (b.path === path || b.path.startsWith(path + '/'))) { setBuffer(null); setDirty(false); saved = ''; }
    setSelected(''); settings().lastNote = buffer()?.path ?? ''; await saveSettings(); await refresh();
  });
}
export async function chooseVault(): Promise<void> {
  const options = new dialog.OpenOptions(); options.directory = true; options.title = 'Choisir le dossier de notes';
  const paths = await dialog.open(options); if (paths === null || paths.length === 0) return;
  await guard(async (): Promise<void> => {
    await flush(); await request('set_vault', JSON.stringify({path: paths[0]}));
    settings().vaultPath = paths[0]; settings().lastNote = ''; setBuffer(null); saved = ''; setDirty(false);
    await saveSettings(); await refresh();
  });
}
export function resolveLink(target: string): string {
  let path = target.split('#')[0].trim();
  if (path === '') return buffer()?.path ?? '';
  if (!path.endsWith('.md')) path += '.md';
  if (path.startsWith('/') || path.includes('\\') || path.split('/').includes('..')) throw new Error('Chemin de note invalide');
  const current = buffer()?.path ?? '';
  const folder = current.includes('/') ? current.slice(0, current.lastIndexOf('/') + 1) : '';
  const notes = allNotes();
  const exact = notes.find((n: TreeNode): boolean => n.path === folder + path) ?? notes.find((n: TreeNode): boolean => n.path === path);
  if (exact !== undefined) return exact.path;
  const matches = notes.filter((n: TreeNode): boolean => n.path.split('/').pop() === path);
  if (matches.length > 1) throw new Error('Plusieurs notes portent ce nom : précise le dossier.');
  return matches.length === 1 ? matches[0].path : path;
}
export async function navigate(target: string): Promise<void> {
  if (/^(https?:|mailto:)/i.test(target)) { opener.openUrl(target); return; }
  await guard(async (): Promise<void> => {
    if (/^[a-z][a-z0-9+.-]*:/i.test(target)) throw new Error('Ce type de lien n’est pas pris en charge.');
    if (/\.(png|jpe?g|gif|webp|svg|pdf)(#.*)?$/i.test(target)) throw new Error('Le rendu des pièces jointes Markdown n’est pas encore disponible.');
    const path = resolveLink(target); if (path === '') return;
    if (!allNotes().some((n: TreeNode): boolean => n.path === path)) {
      if (!await dialog.confirm('Créer la note « ' + path + ' » ?')) return;
      await request('create_note', JSON.stringify({path})); await refresh();
    }
    await openNote(path);
  });
}
export function insertLink(path: string): void {
  const b = buffer(); if (b === null) return;
  const at = b.caret(); const text = '[[' + path.replace(/\.md$/, '') + ']]';
  edited(b, b.text().slice(0, at) + text + b.text().slice(at));
  b.sels = [at + text.length, at + text.length]; setLinkPicker(false); setReading(false);
}
export async function refreshClips(offset: i32 = 0): Promise<void> {
  const version = ++clipVersion;
  const page = JSON.parse(await request('clipboard_history', JSON.stringify({offset, limit: 20, query: clipQuery()}))) as ClipPage;
  if (version === clipVersion) setClips(page);
}
export async function clipAction(command: string, args: string = '{}'): Promise<void> {
  await guard(async (): Promise<void> => { await request(command, args); await refreshClips(clips().offset); });
}
export async function sync(push: boolean): Promise<void> {
  await guard(async (): Promise<void> => {
    await flush(); setStatus(push ? 'Envoi Git…' : 'Historique Git…');
    await request('git_init'); await request('git_commit');
    if (push) {
      if (settings().gitRemote.trim() === '') throw new Error('Configure un dépôt distant dans les réglages.');
      await request('git_set_remote', JSON.stringify({url: settings().gitRemote})); await request('git_push');
      settings().lastPushAt = Date.now(); await saveSettings();
    }
    setStatus(push ? 'Envoyé' : 'Historique enregistré');
  });
}
let lastSchedule = 0;
export function schedule(): void {
  const now = Date.now(); if (now - lastSchedule < 30000 || busy() || !ready() || !settings().gitEnabled || settings().vaultPath === '') return;
  lastSchedule = now;
  const s = settings();
  let push = s.pushFrequency === 'hourly' && now - s.lastPushAt >= 3600000;
  if (s.pushFrequency === 'daily') {
    const parts = s.pushTime.split(':'); const at = new Date(); at.setHours(parseInt(parts[0]), parseInt(parts[1]), 0, 0);
    push = now >= at.getTime() && s.lastPushAt < at.getTime();
  }
  if (push || now - activity > 120000) { activity = now; sync(push || s.pushFrequency === 'onsave'); }
}
export async function initialize(): Promise<void> {
  await guard(async (): Promise<void> => {
    const raw = JSON.parse(await request('settings_load')) as Partial<Settings>;
    const s = new Settings();
    s.vaultPath = raw.vaultPath ?? ''; s.lastNote = raw.lastNote ?? ''; s.theme = raw.theme ?? 'light';
    s.panelWidthPct = raw.panelWidthPct ?? 25; s.editorFontSize = raw.editorFontSize ?? 15;
    const indentWidth = raw.indentWidth ?? 2;
    s.indentWidth = Number.isInteger(indentWidth) && indentWidth >= 1 && indentWidth <= 8 ? indentWidth : 2;
    s.indentSpaces = raw.indentSpaces !== false;
    s.caretBlink = raw.caretStyleVersion === 1 ? raw.caretBlink ?? false : false; s.caretSmooth = raw.caretStyleVersion === 1 ? raw.caretSmooth ?? true : true;
    s.shortcut = raw.shortcut ?? s.shortcut; s.clipboardShortcut = raw.clipboardShortcut ?? s.clipboardShortcut;
    s.gitEnabled = raw.gitEnabled ?? false; s.gitRemote = raw.gitRemote ?? ''; s.pushFrequency = raw.pushFrequency ?? 'manual';
    s.pushTime = raw.pushTime ?? '18:00'; s.lastPushAt = raw.lastPushAt ?? 0;
    setSettings(s); appearance();
    if (s.vaultPath !== '') {
      await request('set_vault', JSON.stringify({path: s.vaultPath})); await refresh();
      if (s.lastNote !== '' && allNotes().some((n: TreeNode): boolean => n.path === s.lastNote)) await openNote(s.lastNote);
    }
  });
  setReady(true);
}
