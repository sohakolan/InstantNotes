import { createSignal, createNodeRef, createEffect, onCleanup } from 'zinc:ui/solid';
import * as ui from 'zinc:ui';
import { imageFromBytes } from 'zinc:gfx';
import { base64Decode } from 'zinc:web';
import { theme, bg, fg, bd } from 'zinc:editor';
import { Button, Input as Field } from 'zinc:ui/nuxt';
import { clips, Clip, clipQuery, setClipQuery, refreshClips, clipAction, setError, busy, showClipboard } from './state';

const [selectedIndex, setSelectedIndex] = createSignal<i32>(0);
export function clipboardKey(e: ui.KeyEvent): boolean {
  if (ui.focusedField() >= 0) return false;
  if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { setSelectedIndex(Math.min(clips().items.length - 1, selectedIndex() + 1)); return true; }
  if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { setSelectedIndex(Math.max(0, selectedIndex() - 1)); return true; }
  if (e.key === ' ' || e.key === 'Space' || e.key === 'Enter') {
    if (selectedIndex() >= 0 && selectedIndex() < clips().items.length) clipAction('clipboard_copy', JSON.stringify({id: clips().items[selectedIndex()].id}));
    return true;
  }
  return false;
}
function Preview(props: { data: string }): i32 {
  const img = imageFromBytes(base64Decode(props.data.slice(props.data.indexOf(',') + 1)));
  return <Image image={img} className="w-full h-[64] object-contain" />;
}
function Card(props: { clip: Clip; index: i32 }): i32 {
  const clip = props.clip;
  return <View className={`w-[164] h-[95] shrink-0 overflow-hidden flex-col gap-1 p-1 rounded border ${bd(props.index === selectedIndex() ? theme().accent : theme().border)} ${bg(theme().surface)}`}>
    <View className="flex-row items-center gap-2">
      <Text className={`grow text-[11px] ${fg(theme().muted)}`}>{clip.appName}</Text>
      <Button icon="copy" size="xs" variant="ghost" color="neutral" disabled={busy()} onClick={() => { clipAction('clipboard_copy', JSON.stringify({id: clip.id})); }} />
      <Button icon="trash-2" size="xs" variant="ghost" color="neutral" disabled={busy()} onClick={() => { clipAction('clipboard_remove', JSON.stringify({id: clip.id})); }} />
    </View>
    <Show when={clip.image !== null}><Preview data={clip.image ?? ''} /></Show>
    <Show when={clip.text !== null}><Text className={`select-text text-[11px] break-words ${fg(theme().text)}`}>{clip.text ?? ''}</Text></Show>
  </View>;
}
export function Clipboard(): i32 {
  const ref = createNodeRef();
  createEffect(() => { if (showClipboard()) ui.focusNode(ref.node); });
  let searchTimer: i32 = -1;
  onCleanup(() => { if (searchTimer >= 0) clearTimeout(searchTimer); });
  function search(value: string): void {
    setClipQuery(value);
    if (searchTimer >= 0) clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { refreshClips().catch((e: Error) => setError(e.message)); }, 150);
  }
  return <View ref={ref} tabIndex={0} className="grow flex-col min-h-0 p-2 gap-2">
    <View className="flex-row gap-2 items-center">
      <Text className={`grow text-[11px] font-semibold ${fg(theme().text)}`}>Presse-papiers · {clips().total}</Text>
      <Button label={clips().paused ? 'Reprendre' : 'Pause'} size="xs" variant="ghost" color="neutral" onClick={() => { clipAction('clipboard_pause', JSON.stringify({paused: !clips().paused})); }} />
      <Button label="Effacer" size="xs" variant="ghost" color="neutral" onClick={() => { clipAction('clipboard_clear'); }} />
    </View>
    <Show when={clips().total > 0}><Field placeholder="Rechercher une copie…" modelValue={clipQuery} onUpdate={search} /></Show>
    <View className="grow min-h-0 flex-row gap-2 overflow-x-auto">
      <For each={clips().items}>{(clip: Clip, i: i32) => <Card clip={clip} index={i} />}</For>
      <Show when={clips().items.length === 0}><Text className={`p-2 text-[11px] ${fg(theme().muted)}`}>Aucune copie pour l’instant.</Text></Show>
    </View>
    <Show when={clips().matched > 20}><View className="flex-row justify-between items-center">
      <Button icon="arrow-left" label="Précédent" size="xs" variant="ghost" color="neutral" disabled={clips().offset === 0} onClick={() => { refreshClips(Math.max(0, clips().offset - 20)).catch((e: Error) => setError(e.message)); }} />
      <Text className={`text-[11px] ${fg(theme().muted)}`}>{clips().matched} résultats</Text>
      <Button icon="arrow-right" label="Suivant" size="xs" variant="ghost" color="neutral" disabled={clips().offset + 20 >= clips().matched} onClick={() => { refreshClips(clips().offset + 20).catch((e: Error) => setError(e.message)); }} />
    </View></Show>
  </View>;
}
