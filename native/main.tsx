import { render, createNodeRef, onMount } from 'zinc:ui/solid';
import * as ui from 'zinc:ui';
import { CodeEditor, EditorState, stepMenuKeys, noteKey, stepEditor, stepCursors, theme, bg, fg, bd } from 'zinc:editor';
import { Button } from 'zinc:ui/nuxt';
import { poll, clipboardRevision } from 'zinc:notes';
import { Markdown } from './Markdown';
import { Clipboard, clipboardKey } from './Clipboard';
import { SettingsPage } from './Settings';
import { installDesktop, organize, panel, hide } from './desktop';
import * as s from './state';
import { Explorer, rename } from './Explorer';
import { Cursor } from './Cursor';
import { editingKey } from './editing';
import { Palette, paletteOpen, openPalette, closePalette } from './Palette';

const promptRef = createNodeRef();
function fieldClass(): string { return `h-[36] px-3 rounded-lg border text-[13px] ${bg(theme().surface)} ${fg(theme().text)} ${bd(theme().border)}`; }
function Prompt(): i32 {
  onMount(() => { ui.focusNode(promptRef.node); });
  return <View className={`flex-col gap-1 px-2 py-1 border-b ${bd(theme().border)} ${bg(theme().elevated)}`}>
    <Text className={`text-[12px] ${fg(theme().text)}`}>{s.promptKind() === 'rename' ? 'Nouveau nom ou chemin (dossier/nom.md)' : s.promptKind() === 'folder' ? 'Nom du dossier' : 'Nom de la note'}</Text>
    <View className="flex-row gap-2"><Input ref={promptRef} className={`grow ${fieldClass()}`} value={s.draft()} onInput={s.setDraft} onKeyDown={(e: ui.KeyEvent) => {
      if (e.key === 'Enter') { e.preventDefault(); s.confirmPrompt(); }
      if (e.key === 'Escape') { e.preventDefault(); s.setPromptKind(''); }
    }} /><Button label="OK" disabled={s.busy()} onClick={() => { s.confirmPrompt(); }} /><Button label="Annuler" variant="ghost" color="neutral" onClick={() => s.setPromptKind('')} /></View>
  </View>;
}
function NoteEditor(props: { state: EditorState }): i32 {
  const b = props.state;
  return <View className="absolute inset-0 flex-col">
    <CodeEditor state={b} visible={() => !s.reading() && !s.busy()} wrap={() => true}
      className={() => `text-[${s.settings().editorFontSize}px] leading-[25] pl-[16] pr-[12] pt-[12] pb-0`}
      fontPx={() => s.settings().editorFontSize} padLeft={16} padTop={12} onKey={(e: ui.KeyEvent): boolean => {
        if (editingKey(b, e, s.settings().indentWidth, s.settings().indentSpaces)) return true;
        if (e.key === 'Escape') return false;
        return key(e);
      }} onEscape={() => { hide(); }} />
    <Cursor state={b} />
    <Show when={s.reading()}><Markdown /></Show>
  </View>;
}
function Notes(): i32 {
  return <View className="grow flex-col min-h-0">
    <Show when={s.buffer() !== null}>
      <View className={`flex-row flex-wrap items-center gap-1 px-2 py-1 border-b ${bd(theme().border)}`}>
        <View className="grow" />
        <Button label="Écriture" size="xs" variant={s.reading() ? 'ghost' : 'soft'} onClick={() => { s.setReadMode(false); }} />
        <Button label="Lecture" size="xs" variant={s.reading() ? 'soft' : 'ghost'} onClick={() => { s.guard(async (): Promise<void> => { await s.setReadMode(true); }); }} />
        <Button label="Lien" icon="link" size="xs" variant="ghost" color="neutral" onClick={() => s.setLinkPicker(!s.linkPicker())} />
      </View>
      <Show when={s.linkPicker()}><ScrollView className={`max-h-[180] p-2 border-b ${bd(theme().border)}`}><View className="flex-col gap-1">
        <For each={s.allNotes()}>{(note: s.TreeNode) => <Button label={note.path} icon="link" size="xs" variant="ghost" color="neutral" onClick={() => s.insertLink(note.path)} />}</For>
      </View></ScrollView></Show>
    </Show>
    <View className="grow min-h-0 relative">
      <For each={s.buffer() === null ? [] : [s.buffer() as EditorState]}>{(b: EditorState) => <NoteEditor state={b} />}</For>
    </View>
    <Show when={s.buffer() === null}><View className="grow flex-col items-center justify-center gap-4 p-6">
      <Text className={`text-[28px] font-semibold ${fg(theme().text)}`}>Une place pour tes idées.</Text>
      <Text className={`text-[14px] ${fg(theme().muted)}`}>Crée une note, puis relie-la avec [[Nom de note]].</Text>
      <Button label={s.settings().vaultPath === '' ? 'Choisir mon dossier de notes' : 'Nouvelle note · ⌘N'} icon="plus" onClick={() => { if (s.settings().vaultPath === '') s.chooseVault(); else s.begin('note'); }} />
    </View></Show>
  </View>;
}
function title(): string {
  const b = s.buffer();
  const path = b === null ? s.settings().vaultPath : b.path;
  return path === '' ? 'InstantNotes' : path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/, '');
}
function App(): i32 {
  onMount(() => { panel(); s.initialize().then(() => installDesktop()).catch((e: Error) => s.setError(e.message)); });
  return <View className={`h-full relative flex-col ${bg(theme().bg)}`}>
    <View className={`h-[38] shrink-0 px-2 flex-row items-center gap-1 border-b ${bd(theme().border)} ${bg(theme().chrome)}`}>
      <Button icon="arrow-left" variant="ghost" color="neutral" size="xs" onClick={() => { s.guard(async (): Promise<void> => { await s.flush(); s.setBuffer(null); s.setShowSettings(false); }); }} />
      <Text className={`grow font-semibold text-[13px] ${fg(theme().text)}`}>{title()}</Text>
      <Button icon="plus" size="xs" variant="ghost" color="neutral" onClick={() => { s.instantNote(); }} />
      <View className={`w-[7] h-[7] rounded-full ${s.dirty() ? bg(theme().muted) : ''}`} />
      <Button icon="panel-left" size="xs" variant="ghost" color="neutral" onClick={() => { if (s.expanded()) panel(); else organize(); }} />
      <Button icon="settings" size="xs" variant="ghost" color="neutral" onClick={() => s.setShowSettings(!s.showSettings())} />
    </View>
    <Show when={s.error() !== ''}><View className="p-3 flex-row items-center gap-2 bg-red-100"><Text className="grow text-red-800 text-[13px]">{s.error()}</Text><Button icon="x" size="xs" variant="ghost" color="neutral" onClick={() => s.setError('')} /></View></Show>
    <Show when={s.promptKind() !== ''}><Prompt /></Show>
    <View className="grow flex-row min-h-0">
      <Show when={(s.expanded() || s.buffer() === null) && !s.showSettings()}><Explorer /></Show>
      <View className={`${!s.showSettings() && (s.expanded() || (s.buffer() === null && s.settings().vaultPath !== '')) ? 'hidden' : 'grow'} flex-col min-w-0 min-h-0`}>
        <Show when={s.showSettings()}><SettingsPage /></Show>
        <Show when={!s.showSettings() && !s.expanded() && (s.buffer() !== null || s.settings().vaultPath === '')}><Notes /></Show>
      </View>
    </View>
    <Show when={!s.showSettings() && !s.expanded()}><View className={`${s.clips().total === 0 ? 'h-[76]' : 'h-[190]'} shrink-0 border-t ${bd(theme().border)} ${bg(theme().chrome)}`}><Clipboard /></View></Show>
    <View className={`h-[24] px-3 flex-row items-center justify-between border-t ${bd(theme().border)} ${bg(theme().chrome)}`}>
      <Text className={`text-[10px] ${fg(theme().muted)}`}>{s.settings().vaultPath.split('/').pop() || 'InstantNotes'}</Text>
      <Text className={`text-[10px] ${fg(theme().muted)}`}>{s.busy() ? 'En cours…' : s.dirty() ? 'Modifié' : s.status()}</Text>
    </View>
    <Show when={paletteOpen()}><Palette /></Show>
  </View>;
}
function key(e: ui.KeyEvent): boolean {
  noteKey(e);
  const active = s.buffer();
  if (active !== null && ui.focusedField() === active.node()) s.setShowClipboard(false);
  if (s.showClipboard() && !s.showSettings() && clipboardKey(e)) return true;
  if (e.key === 'F2' && s.selected() !== '') { s.setExpanded(true); rename(s.selected()); return true; }
  if (e.primary && e.key === 'p') { if (paletteOpen()) closePalette(); else openPalette(); return true; }
  if (e.primary && e.key === 'n') { s.begin('note'); return true; }
  if (e.primary && e.key === 's') { s.flush().catch((err: Error) => s.setError(err.message)); return true; }
  if (e.key === 'Escape') {
    const b = s.buffer(); if (b !== null && ui.focusedField() === b.node() && b.sels.length > 2) return false;
    if (paletteOpen()) closePalette();
    else if (s.promptKind() !== '') s.setPromptKind('');
    else if (s.linkPicker()) s.setLinkPicker(false);
    else if (s.showSettings()) s.setShowSettings(false);
    else if (s.expanded()) s.setExpanded(false);
    else hide();
    return true;
  }
  return false;
}
ui.onKey((e: ui.KeyEvent) => { if (key(e)) e.preventDefault(); });
let lastRevision = -1;
let clipClock = 0;
function tick(dt: number): void {
  poll(); stepMenuKeys(); s.schedule();
  const b = s.buffer(); if (b !== null && !s.reading() && !s.showSettings() && !s.expanded() && !s.busy()) { stepCursors(b); stepEditor(b, [], 0, -1); }
  clipClock += dt;
  if (clipClock > 0.6) {
    clipClock = 0; const revision = clipboardRevision();
    if (revision !== lastRevision && !s.showSettings()) {
      lastRevision = revision; s.refreshClips().catch((e: Error) => s.setError(e.message));
    }
  }
}
render(App, 0xf6f6f8, tick);
