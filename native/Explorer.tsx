import { createSignal, createNodeRef, onMount, onCleanup } from 'zinc:ui/solid';
import * as ui from 'zinc:ui';
import * as dnd from 'zinc:ui/dnd';
import * as menu from 'zinc:system/menu';
import { theme, bg, fg, bd } from 'zinc:editor';
import { Button } from 'zinc:ui/nuxt';
import { Icon } from 'zinc:icons';
import * as s from './state';
export const [renaming, setRenaming] = createSignal('');
const [name, setName] = createSignal('');
const [dragging, setDragging] = createSignal('');
const [over, setOver] = createSignal('');
export function rename(path: string): void { s.setSelected(path); setName(path.slice(path.lastIndexOf('/') + 1)); setRenaming(path); }
export function canMove(from: string, folder: string): boolean {
  return from !== folder && !folder.startsWith(from + '/') && from.slice(0, Math.max(0, from.lastIndexOf('/'))) !== folder;
}
async function commitRename(): Promise<void> {
  const from = renaming(), value = name().trim(); if (value === '') return;
  await s.guard(async (): Promise<void> => {
    const base = from.slice(0, from.lastIndexOf('/') + 1);
    const to = base + (from.endsWith('.md') && !value.endsWith('.md') ? value + '.md' : value);
    await s.relocate(from, to); setRenaming('');
  });
}
export async function context(path: string, folder: boolean, x: number, y: number): Promise<void> {
  s.setSelected(path);
  const action = await menu.popup([menu.item('open-file', folder ? 'Déplier / replier' : 'Ouvrir'), menu.item('rename-file', 'Renommer'), menu.item('move-file', 'Déplacer vers…'), menu.separator(), menu.item('new-note', 'Nouvelle note'), menu.item('new-folder', 'Nouveau dossier'), menu.separator(), menu.item('delete-file', 'Supprimer…')], x, y);
  if (action === 'open-file') { if (folder) s.toggleFolder(path); else open(path); }
  if (action === 'rename-file') rename(path);
  if (action === 'move-file') s.begin('rename');
  if (action === 'new-note') s.begin('note');
  if (action === 'new-folder') s.begin('folder');
  if (action === 'delete-file') await s.removeSelected();
}
function open(path: string): void { s.guard(async (): Promise<void> => { await s.openNote(path); s.setExpanded(false); }); }
function RenameField(): i32 {
  const ref = createNodeRef();
  const path = renaming();
  onMount(() => { setTimeout(() => { if (renaming() !== path) return; ui.focusNode(ref.node); ui.select(ref.node, 0, name().endsWith('.md') ? name().length - 3 : name().length); }, 10); });
  return <Input ref={ref} value={name()} onInput={setName} className={`grow h-[30] px-2 rounded border ${bg(theme().elevated)} ${fg(theme().text)} ${bd(theme().accent)}`}
    onKeyDown={(e: ui.KeyEvent) => { if (e.key === 'Enter') { e.preventDefault(); commitRename(); } if (e.key === 'Escape') { e.preventDefault(); setRenaming(''); } }} />;
}
function Row(props: { row: s.NoteRow }): i32 {
  const row = props.row, ref = createNodeRef();
  onMount(() => {
    const off = dnd.draggable(ref.node, {data: row.path, threshold: 6, canDrag: (): boolean => !s.busy() && renaming() === '', onDragStart: () => setDragging(row.path), onDrop: (d: dnd.DragInfo) => {
      setDragging(''); setOver(''); if (d.targets.length > 0) s.moveInto(row.path, d.targets[0].data);
    }});
    const target = row.folder ? dnd.dropTarget(ref.node, {data: row.path, canDrop: (d: dnd.DragInfo): boolean => canMove(d.data, row.path), onDragEnter: () => setOver(row.path), onDragLeave: () => setOver('')}) : (): void => {};
    onCleanup(() => { off(); target(); });
  });
  return <View ref={ref} role="button" aria-label={row.path} tabIndex={0}
    className={`h-[40] flex-row items-center gap-2 px-2 rounded-lg cursor-pointer ${bg(over() === row.path ? theme().accentSoft : s.selected() === row.path ? theme().elevated : theme().chrome)} hover:${bg(theme().hover)}`}
    style={{paddingLeft: 10 + row.depth * 16, opacity: dragging() === row.path ? 0.45 : 1}}
    onClick={() => { s.setSelected(row.path); }} onDoubleClick={() => rename(row.path)}
    onContextMenu={(e: ui.PointerEvent) => { context(row.path, row.folder, e.gx, e.gy); }}
    onKeyDown={(e: ui.KeyEvent) => { if (e.key === 'F2') { e.preventDefault(); rename(row.path); } if (e.key === 'Enter' && renaming() === '') { e.preventDefault(); if (row.folder) s.toggleFolder(row.path); else open(row.path); } }}>
    <View className="w-[22] h-[28] items-center justify-center" role="button" aria-label={row.folder ? 'Déplier ' + row.name : 'Ouvrir ' + row.name} onClick={() => { if (row.folder) s.toggleFolder(row.path); else open(row.path); }}><Icon name={row.folder ? 'folder' : 'file-text'} size={15} color={() => theme().muted} /></View>
    <Show when={renaming() === row.path}><RenameField /></Show>
    <Show when={renaming() !== row.path}><View className="grow flex-row items-center"><Text className={`grow text-[13px] ${fg(theme().text)}`}>{row.name}</Text><Button icon="arrow-right" size="xs" variant="ghost" color="neutral" onClick={() => { if (row.folder) s.toggleFolder(row.path); else open(row.path); }} /></View></Show>
  </View>;
}
export function Explorer(): i32 {
  const root = createNodeRef(), scroll = createNodeRef();
  onMount(() => {
    const off = dnd.dropTarget(root.node, {data: '', canDrop: (d: dnd.DragInfo): boolean => canMove(d.data, ''), onDragEnter: () => setOver('/'), onDragLeave: () => setOver('')});
    const auto = dnd.autoScroll(scroll.node); onCleanup(() => { off(); auto(); });
  });
  return <View className="grow flex-col min-h-0 px-4 py-3 gap-3">
    <View className="flex-row items-center"><Text className={`grow text-[20px] font-semibold ${fg(theme().text)}`}>Notes</Text><Button icon="plus" label="Note" variant="ghost" color="neutral" size="xs" onClick={() => s.begin('note')} /><Button icon="folder" size="xs" variant="ghost" color="neutral" onClick={() => s.begin('folder')} /></View>
    <Input className={`h-[34] px-3 rounded-lg text-[12px] ${bg(theme().surface)} ${fg(theme().text)}`} placeholder="Filtrer les notes…" value={s.query()} onInput={s.search} />
    <View ref={root} className={`h-[32] px-2 justify-center rounded ${bg(over() === '/' ? theme().accentSoft : theme().chrome)}`}><Text className={`text-[11px] ${fg(theme().muted)}`}>{dragging() === '' ? 'DOSSIER DE NOTES' : 'Déposer ici pour déplacer à la racine'}</Text></View>
    <ScrollView ref={scroll} className="grow min-h-0"><View className="flex-col gap-1"><For each={s.rows()}>{(row: s.NoteRow) => <Row row={row} />}</For></View></ScrollView>
    <Text className={`text-[10px] ${fg(theme().muted)}`}>{dragging() !== '' ? 'Dépose sur un dossier pour déplacer' : 'Double-clic : renommer · Clic droit : actions'}</Text>
  </View>;
}
