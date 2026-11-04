import * as win from 'zinc:system/window';
import * as menu from 'zinc:system/menu';
import * as tray from 'zinc:system/tray';
import * as shortcut from 'zinc:system/shortcut';
import * as dock from 'zinc:system/dock';
import * as gfx from 'zinc:gfx';
import * as ui from 'zinc:ui';
import { setMenuKeys, menuKey } from 'zinc:editor';
import { isActive, positionPanel, request } from 'zinc:notes';
import { settings, expanded, setExpanded, setShowSettings, showClipboard, setShowClipboard, setError, flush, instantNote, begin, refreshClips, saveSettings, buffer, reading, paletteOpen, promptKind } from './state';

let visible = true;
let quitting = false;
let registered: string[] = [];
export function organize(): void {
  panel(); setExpanded(true); setShowSettings(false);
}
export function panel(): void {
  setExpanded(false); win.setTitleBar('none'); win.setAlwaysOnTop(true);
  positionPanel(settings().panelWidthPct);
  show();
}
export function show(): void { win.show(); win.focus(); visible = true; }
export async function hide(): Promise<void> {
  try { await flush(); win.hide(); visible = false; }
  catch (e) { setError((e as Error).message); }
}
async function quit(): Promise<void> {
  if (quitting) return;
  quitting = true;
  try { await flush(); await saveSettings(); gfx.quit(); }
  catch (e) { quitting = false; show(); setError((e as Error).message); }
}
function activate(clipboard: boolean): void {
  if (visible && isActive() && !expanded() && showClipboard() === clipboard) { hide(); return; }
  panel(); setShowSettings(false); setShowClipboard(clipboard);
  if (clipboard) refreshClips().catch((e: Error) => setError(e.message));
  else setTimeout(() => { const b = buffer(); if (b !== null && !reading() && !paletteOpen() && promptKind() === '') ui.focusNode(b.node()); }, 20);
}
export async function registerShortcuts(): Promise<void> {
  const old = registered.slice();
  const values = [settings().shortcut, settings().clipboardShortcut, settings().shortcut.replace(/\+([^+]+)$/, '+Shift+$1')];
  for (const acc of old) if (acc !== '') shortcut.unregister(acc);
  registered = [];
  const handlers: (() => void)[] = [() => activate(false), () => activate(true), () => { panel(); instantNote(); }];
  for (let i = 0; i < values.length; i++) {
    const value = values[i]; if (value === '') continue;
    const result = await shortcut.register(value, handlers[i]);
    if (result !== 'ok') {
      for (const acc of registered) shortcut.unregister(acc);
      registered = [];
      for (let j = 0; j < old.length; j++) { if (old[j] !== '') await shortcut.register(old[j], handlers[j]); registered.push(old[j]); }
      throw new Error('Raccourci « ' + value + ' » : ' + result);
    }
    registered.push(value);
  }
  registered = values;
}
export async function installDesktop(): Promise<void> {
  menu.setApp([
    menu.role('appMenu'),
    menu.submenu('Fichier', [menu.item('new', 'Nouvelle note', 'CmdOrCtrl+N'), menu.item('organize', 'Organiser les notes'), menu.separator(), menu.item('save', 'Enregistrer', 'CmdOrCtrl+S'), menu.role('quit')]),
    menu.role('editMenu'),
    menu.submenu('Affichage', [menu.item('panel', 'Panneau rapide'), menu.item('settings', 'Réglages', 'CmdOrCtrl+Comma'), menu.item('clipboard', 'Presse-papiers')]),
    menu.role('windowMenu'),
  ]);
  setMenuKeys(true);
  menu.onClick('role:undo', () => menuKey('z', ui.META));
  menu.onClick('role:redo', () => menuKey('z', ui.META | ui.SHIFT));
  menu.onClick('role:cut', () => menuKey('x', ui.META));
  menu.onClick('role:copy', () => menuKey('c', ui.META));
  menu.onClick('role:paste', () => menuKey('v', ui.META));
  menu.onClick('role:selectAll', () => menuKey('a', ui.META));
  menu.onClick('new', () => begin('note'));
  menu.onClick('save', () => { flush().catch((e: Error) => setError(e.message)); });
  menu.onClick('organize', () => organize());
  menu.onClick('panel', () => panel());
  menu.onClick('settings', () => { show(); setShowSettings(true); });
  menu.onClick('clipboard', () => activate(true));
  menu.onClick('role:quit', () => { quit(); });
  menu.onClick('quit-notes', () => { quit(); });
  win.onCloseRequested(() => { win.keepOpen(); hide(); });
  win.setMinSize(360, 440);
  panel();
  dock.setVisible(false);
  const options = new tray.Options('instantnotes');
  options.icon = JSON.parse(await request('tray_icon')) as string;
  options.template = false; options.tooltip = 'InstantNotes'; options.hasMenu = true; options.menuOnLeftClick = true;
  options.menu = [menu.item('panel', 'Ouvrir InstantNotes'), menu.item('organize', 'Organiser les notes'), menu.item('settings', 'Réglages'), menu.separator(), menu.item('quit-notes', 'Quitter InstantNotes')];
  await tray.create(options);
  try { await registerShortcuts(); } catch (e) { setError((e as Error).message); }
}
