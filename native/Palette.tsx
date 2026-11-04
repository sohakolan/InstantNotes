import { createSignal, createNodeRef, onMount } from 'zinc:ui/solid';
import * as ui from 'zinc:ui';
import { theme, bg, fg, bd } from 'zinc:editor';
import { request } from 'zinc:notes';
import * as s from './state';

const input = createNodeRef();
export interface Match { path: string; folder: boolean; create: boolean }
import { paletteOpen, setPaletteOpen } from './state';
export { paletteOpen, setPaletteOpen };
export const [paletteQuery, setPaletteQuery] = createSignal('');
export const [paletteIndex, setPaletteIndex] = createSignal<i32>(0);
export function matches(): Match[] {
  const q = paletteQuery().trim(), lower = q.toLowerCase();
  const out: Match[] = [];
  function walk(nodes: s.TreeNode[]): void {
    for (const n of nodes) {
      const path = n.is_dir ? n.path + '/' : n.path;
      if (path.toLowerCase().includes(lower) && !(n.is_dir && path.toLowerCase() === lower)) out.push({path, folder: n.is_dir, create: false});
      if (n.is_dir) walk(n.children ?? []);
    }
  }
  walk(s.tree());
  out.sort((a: Match, b: Match): number => {
    const x = a.path.toLowerCase(), y = b.path.toLowerCase();
    const ax = x.replace(/\.md$/, '') === lower ? 0 : x.startsWith(lower) ? 1 : 2;
    const by = y.replace(/\.md$/, '') === lower ? 0 : y.startsWith(lower) ? 1 : 2;
    return ax - by || x.localeCompare(y);
  });
  const path = q.endsWith('.md') ? q : q + '.md';
  if (q !== '' && !q.endsWith('/') && !s.allNotes().some((n: s.TreeNode): boolean => n.path.toLowerCase() === path.toLowerCase())) {
    out.push({path, folder: false, create: true});
  }
  return out;
}
export function changeQuery(value: string): void { setPaletteQuery(value); setPaletteIndex(0); }
export function openPalette(): void {
  if (s.busy()) return;
  s.setPromptKind(''); s.setShowClipboard(false); changeQuery(''); setPaletteOpen(true);
  s.refresh().catch((e: Error) => s.setError(e.message));
}
export function closePalette(): void {
  setPaletteOpen(false);
  setTimeout(() => { const b = s.buffer(); if (b !== null && !s.showSettings() && !s.reading() && !paletteOpen() && s.promptKind() === '') ui.focusNode(b.node()); }, 20);
}
export function complete(): void {
  const list = matches(); if (paletteIndex() < 0 || paletteIndex() >= list.length) return;
  const row = list[paletteIndex()]; if (row.create) return;
  fill(row.folder ? row.path : row.path.replace(/\.md$/, ''));
}
function fill(value: string): void {
  changeQuery(value); ui.setValue(input.node, value); ui.select(input.node, value.length, value.length); ui.focusNode(input.node);
}
export async function accept(): Promise<void> {
  if (s.busy() || s.settings().vaultPath === '') return;
  const list = matches(); if (paletteIndex() < 0 || paletteIndex() >= list.length) return;
  const row = list[paletteIndex()];
  if (row.folder) { fill(row.path); return; }
  await s.guard(async (): Promise<void> => {
    await s.flush();
    // Refresh before deciding to create: never replace a file created since the palette opened.
    await s.refresh();
    let path = row.path;
    const existing = s.allNotes().find((n: s.TreeNode): boolean => n.path.toLowerCase() === path.toLowerCase());
    if (existing !== undefined) path = existing.path;
    else path = JSON.parse(await request('create_note', JSON.stringify({path}))) as string;
    s.setShowSettings(false); s.setShowClipboard(false); s.setExpanded(false); s.setReading(false);
    await s.openNote(path); await s.refresh(); closePalette();
  });
}
export function Palette(): i32 {
  onMount(() => ui.focusNode(input.node));
  return <View className={`absolute left-2 right-2 top-[42] max-h-[440] flex-col p-3 gap-2 rounded-lg border ${bd(theme().border)} ${bg(theme().elevated)}`}>
    <Text className={`text-[13px] font-semibold ${fg(theme().text)}`}>Ouvrir ou créer une note</Text>
    <Input ref={input} className={`h-[36] px-2 rounded border ${bg(theme().surface)} ${fg(theme().text)} ${bd(theme().border)}`}
      placeholder="Dev/PHP/Premier cours" value={paletteQuery()} onInput={changeQuery} onKeyDown={(e: ui.KeyEvent) => {
        if (e.key === 'Escape' || (e.primary && e.key === 'p')) { e.preventDefault(); closePalette(); }
        else if (e.key === 'Tab') { e.preventDefault(); complete(); }
        else if (e.key === 'Enter') { e.preventDefault(); accept(); }
        else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault(); const length = matches().length;
          setPaletteIndex(Math.max(0, Math.min(length - 1, paletteIndex() + (e.key === 'ArrowDown' ? 1 : -1))));
        }
      }} />
    <Text className={`text-[10px] ${fg(theme().muted)}`}>↑↓ choisir · Tab compléter · Entrée ouvrir / créer · Échap fermer</Text>
    <ScrollView className="max-h-[310]"><View className="flex-col gap-1">
      <For each={matches().slice(Math.max(0, paletteIndex() - 6), Math.max(0, paletteIndex() - 6) + 12)}>{(row: Match, i: i32) => <View role="button" aria-label={row.path}
        className={`p-2 rounded cursor-pointer ${i + Math.max(0, paletteIndex() - 6) === paletteIndex() ? bg(theme().selected) : ''}`}
        onClick={() => { setPaletteIndex(i + Math.max(0, paletteIndex() - 6)); accept(); }}>
        <Text className={`text-[12px] ${fg(theme().text)}`}>{row.create ? 'Créer : ' + row.path : row.path}</Text>
      </View>}</For>
    </View></ScrollView>
    <Show when={s.error() !== ''}><Text className="text-red-600 text-[12px]">{s.error()}</Text></Show>
    <Show when={s.settings().vaultPath === ''}><Text className={`text-[12px] ${fg(theme().muted)}`}>Choisis d’abord ton dossier de notes dans les réglages.</Text></Show>
  </View>;
}
