import { createNodeRef, onMount } from 'zinc:ui/solid';
import * as ui from 'zinc:ui';
import { theme, fg, bg, bd } from 'zinc:editor';
import { Icon } from 'zinc:icons';
import { Button } from 'zinc:ui/nuxt';
import { blocks, navigate, Cell, Block, Link } from './state';

function Rich(props: { cell: Cell; heading?: i32 }): i32 {
  const at = createNodeRef();
  onMount(() => ui.setTextRuns(at.node, props.cell.runs));
  const size = props.heading === 1 ? 'text-[28px]' : props.heading === 2 ? 'text-[23px]' : props.heading ? 'text-[19px]' : 'text-[15px]';
  return <View className="flex-col gap-1 min-w-0">
    <Text ref={at} className={`select-text break-words leading-[24] ${size} ${props.heading ? 'font-semibold' : ''} ${fg(theme().text)}`}>{props.cell.text}</Text>
    <Show when={props.cell.links.length > 0}>
      <View className="flex-row flex-wrap gap-1">
        <For each={props.cell.links}>{(link: Link) => <Button label={link.label || link.target} icon="link" size="xs" variant="link" onClick={() => { navigate(link.target); }} />}</For>
      </View>
    </Show>
  </View>;
}
function MarkdownBlock(props: { block: Block }): i32 {
  const b = props.block;
  if (b.kind === 'rule') return <View className={`h-[1] my-3 ${bg(theme().border)}`} />;
  if (b.kind === 'table') return <View className={`flex-col rounded border ${bd(theme().border)}`}>
    <For each={b.rows}>{(row: Cell[], i: i32) => <View className={`flex-row ${i === 0 ? bg(theme().surface) : ''}`}>
      <For each={row}>{(cell: Cell) => <View className={`grow basis-0 min-w-0 p-3 border ${bd(theme().border)}`}><Rich cell={cell} /></View>}</For>
    </View>}</For>
  </View>;
  if (b.kind === 'code') return <View className={`p-4 rounded-lg ${bg(theme().surface)}`}>
    <Text className={`select-text font-mono text-[13px] whitespace-pre-wrap break-words ${fg(theme().text)}`}>{b.cell.text}</Text>
  </View>;
  return <View className={`${b.kind === 'quote' ? 'border-0 border-l-2 pl-4 ' + bd(theme().accent) : ''}`} style={{paddingLeft: b.kind === 'item' ? Math.max(0, b.level - 1) * 18 : b.kind === 'quote' ? 16 : 0}}>
    <Show when={b.task !== ''}><View className="flex-row gap-2 items-center">
      <View className={`w-[16] h-[16] rounded border ${bd(theme().muted)}`}><Show when={b.task === 'checked'}><Icon name="check" size={14} color={() => theme().accent} /></Show></View>
      <View className="grow"><Rich cell={b.cell} /></View>
    </View></Show>
    <Show when={b.task === ''}><Rich cell={b.cell} heading={b.kind === 'heading' ? b.level : 0} /></Show>
  </View>;
}
export function Markdown(): i32 {
  return <ScrollView className="grow min-h-0"><View className="flex-col gap-4 p-6">
    <For each={blocks()}>{(block: Block) => <MarkdownBlock block={block} />}</For>
  </View></ScrollView>;
}
